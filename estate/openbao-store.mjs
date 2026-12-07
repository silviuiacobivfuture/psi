#!/usr/bin/env node
// The secret store's layer as the locked bundle renders it for this estate — what its readers of OpenBao's
// auth declaration, policies and engine read since the store layer left git (2026-11-13: SEB's piece
// openbao-store, rendered with the estate's identity and estate/seb-components/openbao-store).
//
//   node estate/openbao-store.mjs <repo root> [--out <dir>]    prints the directory it wrote:
//     <dir>/rendered.yaml          the piece's render, as Argo applies it
//     <dir>/auth/declaration.json  the merged declaration (the platform's entries and the estate's)
//     <dir>/auth/policies/*.hcl    every declared policy (the platform's and the estate's, one directory)
//     <dir>/auth/<engine>.py       the reconcile engine (openbao_auth.py, auth_model.py, auth_bao.py)
//   import { openbaoStore } from "…/estate/openbao-store.mjs"
//
// The render is read from the SEB root (estate/seb-root.mjs: $SEB_ROOT, else <repo>/.seb-bundle), so it
// is the locked release's and nothing is copied into this repository. Without --out the directory is
// a temporary one named by the render's digest, rewritten whole each time. REFUSED, by name, writing
// nothing: no SEB root, no openbao-store render in it, a render without the declaration or the engine
// ConfigMap, a declaration whose policies have no file, and an --out that exists and is not empty.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseAllDocuments } from "yaml";
import { sebRoot } from "./seb-root.mjs";

const RENDER = "pieces/openbao-store/rendered.yaml";

/** @param {string} msg @returns {never} */
function refuse(msg) {
	throw new Error(`openbao-store: ${msg}`);
}

/**
 * @param {string} repo
 * @param {{ out?: string, env?: NodeJS.ProcessEnv }} [opts]
 * @returns {string} the directory written
 */
export function openbaoStore(repo, opts = {}) {
	const root = sebRoot(repo, opts.env ?? process.env);
	const renderPath = join(root, RENDER);
	if (!existsSync(renderPath))
		refuse(`${root} holds no ${RENDER}: the locked bundle carries no openbao-store piece`);
	const text = readFileSync(renderPath, "utf8");
	/** @type {Record<string, string> | undefined} */ let decl;
	/** @type {Record<string, string> | undefined} */ let engine;
	for (const doc of parseAllDocuments(text)) {
		const d = doc.toJS();
		if (d?.kind !== "ConfigMap" || typeof d.metadata?.name !== "string") continue;
		if (d.metadata.name.startsWith("openbao-auth-declaration")) decl = d.data;
		if (d.metadata.name.startsWith("openbao-auth-engine")) engine = d.data;
	}
	if (!decl?.["declaration.json"])
		refuse(`${renderPath} has no openbao-auth-declaration ConfigMap with declaration.json`);
	if (!engine?.["openbao_auth.py"])
		refuse(`${renderPath} has no openbao-auth-engine ConfigMap with openbao_auth.py`);
	/** @type {{ policies?: unknown }} */
	const parsed = JSON.parse(decl["declaration.json"]);
	const declared = Array.isArray(parsed.policies) ? parsed.policies.map(String) : [];
	const missing = declared.filter((p) => decl?.[`${p}.hcl`] === undefined);
	if (missing.length > 0)
		refuse(`the declaration names policies with no file in the render: ${missing.join(", ")}`);

	const out =
		opts.out ??
		join(
			tmpdir(),
			`estate-openbao-store-${createHash("sha256").update(text).digest("hex").slice(0, 16)}`,
		);
	if (opts.out !== undefined && existsSync(out) && readdirSync(out).length > 0)
		refuse(`${out} exists and is not empty`);
	if (opts.out === undefined) rmSync(out, { recursive: true, force: true });
	mkdirSync(join(out, "auth", "policies"), { recursive: true });
	writeFileSync(join(out, "rendered.yaml"), text);
	writeFileSync(join(out, "auth", "declaration.json"), decl["declaration.json"]);
	for (const [k, v] of Object.entries(decl))
		if (k.endsWith(".hcl")) writeFileSync(join(out, "auth", "policies", k), v);
	for (const [k, v] of Object.entries(engine)) writeFileSync(join(out, "auth", k), v);
	return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const [repo, flag, value] = process.argv.slice(2);
	if (!repo || (flag !== undefined && (flag !== "--out" || !value))) {
		process.stderr.write("usage: openbao-store.mjs <repo root> [--out <dir>]\n");
		process.exit(2);
	}
	try {
		process.stdout.write(`${openbaoStore(repo, flag ? { out: value } : {})}\n`);
	} catch (e) {
		process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`);
		process.exit(1);
	}
}
