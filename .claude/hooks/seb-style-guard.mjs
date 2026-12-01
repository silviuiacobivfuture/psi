#!/usr/bin/env node
// PreToolUse hook (Write, Edit, MultiEdit): the styling discipline held on what a session is ABOUT
// to write, before it lands. SEB's, the same file in SEB and in every estate repository (the
// estate's copy is refreshed by each release take: tools/estate/scaffold-owned.mjs).
//
// It runs the styling gate's own rules (SEB tools/style/rules.mjs: in SEB from its tree, in an
// estate from $SEB_ROOT or the installed bundle .seb-bundle/) on the file as it would be after the
// edit, and DENIES the edit when that adds a finding the file did not already have: a raw colour,
// a palette class, an inline colour/face/corner/shadow, a face named in an application, a written-out
// corner or shadow, a token redefined, a UI kit imported, a design-system component re-declared.
// Each refusal names its rule and its fix; the discipline is .claude/skills/seb-styling/.
// Files the gate does not judge (outside apps/ and packages/, the estate's theme file, tests,
// SEB's own design system) pass untouched. When no SEB tree can be found (a fresh estate before
// `pnpm install` installs the bundle) it lets the edit through and says so: the CI gate still judges it.
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

/** @typedef {{ components: string[], tokens: string[] }} DesignSystem */
/** @typedef {{ rule: string, line: number, column: number, found: string, fix: string }} Finding */

/** @param {unknown} v @returns {Record<string, unknown>} */
const rec = (v) =>
	typeof v === "object" && v !== null ? /** @type {Record<string, unknown>} */ (v) : {};
/** @param {unknown} v @returns {string} */
const str = (v) => (typeof v === "string" ? v : "");

/** @param {string} message */
function allowSaying(message) {
	process.stdout.write(`${JSON.stringify({ systemMessage: message })}\n`);
	process.exit(0);
}

/** @param {string} root @returns {string | null} the directory holding SEB's tools/style */
function sebTools(root) {
	for (const base of [root, process.env.SEB_ROOT ?? "", join(root, ".seb-bundle")]) {
		if (base !== "" && existsSync(join(base, "tools/style/style-check.mjs")))
			return join(base, "tools/style");
	}
	return null;
}

/**
 * The file's text after the tool runs, or null when the edit would not apply (the tool refuses it).
 * @param {string} tool @param {Record<string, unknown>} input @param {string} before
 * @returns {string | null}
 */
function after(tool, input, before) {
	/** @param {string} text @param {Record<string, unknown>} e */
	const apply = (text, e) => {
		const from = str(e.old_string);
		const to = str(e.new_string);
		if (from === "") return text === "" ? to : null;
		if (!text.includes(from)) return null;
		return e.replace_all === true ? text.split(from).join(to) : text.replace(from, () => to);
	};
	if (tool === "Write") return str(input.content);
	if (tool === "Edit") return apply(before, input);
	if (tool === "MultiEdit") {
		/** @type {string | null} */
		let text = before;
		for (const e of Array.isArray(input.edits) ? input.edits : []) {
			if (text === null) return null;
			text = apply(text, rec(e));
		}
		return text;
	}
	return null;
}

async function main() {
	let raw = "";
	for await (const chunk of process.stdin) raw += chunk;
	/** @type {Record<string, unknown>} */
	let payload;
	try {
		payload = rec(JSON.parse(raw));
	} catch {
		return;
	}
	const tool = str(payload.tool_name);
	if (!["Write", "Edit", "MultiEdit"].includes(tool)) return;
	const input = rec(payload.tool_input);
	const root = resolve(process.env.CLAUDE_PROJECT_DIR || str(payload.cwd) || ".");
	const file = str(input.file_path);
	if (file === "") return;
	const rel = relative(root, isAbsolute(file) ? file : resolve(root, file));
	if (rel.startsWith("..") || isAbsolute(rel)) return;

	const tools = sebTools(root);
	if (tools === null)
		return allowSaying(
			`seb-style-guard: no SEB tree (set SEB_ROOT, or pnpm install to install the bundle): ${rel} was not judged against the styling discipline; CI's styling gate still judges it`,
		);
	/** @type {{ inScope: (root: string, rel: string) => boolean, designSystem: () => DesignSystem }} */
	let gate;
	/** @type {{ judge: (path: string, text: string, ds: DesignSystem) => Finding[] }} */
	let rules;
	try {
		gate = await import(pathToFileURL(join(tools, "style-check.mjs")).href);
		rules = await import(pathToFileURL(join(tools, "rules.mjs")).href);
	} catch (e) {
		return allowSaying(
			`seb-style-guard: SEB's styling rules did not load (${e instanceof Error ? e.message.split("\n")[0] : String(e)}): ${rel} was not judged; CI's styling gate still judges it`,
		);
	}
	if (!gate.inScope(root, rel)) return;
	const target = join(root, rel);
	const before = existsSync(target) ? readFileSync(target, "utf8") : "";
	const next = after(tool, input, before);
	if (next === null) return;
	const ds = gate.designSystem();
	/** @type {Map<string, number>} */
	const had = new Map();
	for (const f of rules.judge(rel, before, ds)) {
		const k = `${f.rule}\u0000${f.found}`;
		had.set(k, (had.get(k) ?? 0) + 1);
	}
	const added = rules.judge(rel, next, ds).filter((f) => {
		const k = `${f.rule}\u0000${f.found}`;
		const n = had.get(k) ?? 0;
		if (n > 0) {
			had.set(k, n - 1);
			return false;
		}
		return true;
	});
	if (added.length === 0) return;
	const lines = added
		.slice(0, 12)
		.map((f) => `[${f.rule}] ${rel}:${f.line}:${f.column} — ${f.found} — fix: ${f.fix}`);
	if (added.length > 12) lines.push(`… and ${added.length - 12} more`);
	process.stdout.write(
		`${JSON.stringify({
			hookSpecificOutput: {
				hookEventName: "PreToolUse",
				permissionDecision: "deny",
				permissionDecisionReason: `REFUSED by the styling discipline (skill: .claude/skills/seb-styling/SKILL.md). An application's look comes only from @seb/ui and the estate's theme:\n${lines.join("\n")}`,
			},
		})}\n`,
	);
}

main().catch((e) =>
	allowSaying(
		`seb-style-guard: ${e instanceof Error ? e.message.split("\n")[0] : String(e)} — the edit was not judged; CI's styling gate still judges it`,
	),
);
