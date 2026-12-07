#!/usr/bin/env node
// An estate that runs its OWN GitHub Actions runners keeps them through a take.
//
// The runner pieces (arc-controller, arc-runners) belong to the platform app `arc`: an estate
// deploys them only when its identity's PLATFORM_APPS lists arc. Before SEB made them an app every
// estate got them, so an estate whose identity predates `arc` loses its runners at the take that
// brings the change, silently, unless it adds arc in the same take. This refuses that take, naming
// what shows the estate runs them:
//   - its own components for them (estate/seb-components/arc-controller or arc-runners)
//   - its declared pieces (estate/seb-pieces.<env> listing either)
//   - its current Applications for them (--apps <dir>: <dir>/(seb-)arc-controller.yaml, …), the
//     ones the current lock deployed
//   - the live cluster (--live: the Argo CD Applications in namespace argocd, read with kubectl;
//     a cluster that cannot be read is said, and judged on the rest)
//
//   node estate/seb-arc-guard.mjs --root <estate repository> [--apps <dir>] [--live]
//
// Exit 0: arc is listed, or nothing shows the estate runs its own runners. Exit 1: REFUSED, naming
// each piece of evidence and the fix. Exit 2: usage, or no identity. Dependency-free (node: only).
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const RUNNER_PIECES = ["arc-controller", "arc-runners"];

/** @param {string} msg @returns {never} */
function usage(msg) {
	process.stderr.write(`seb-arc-guard: ${msg}\n`);
	process.exit(2);
}

const argv = process.argv.slice(2);
/** @param {string} flag */
const value = (flag) => {
	const i = argv.indexOf(flag);
	if (i < 0) return undefined;
	const v = argv[i + 1];
	if (!v || v.startsWith("--")) usage(`${flag} needs a value`);
	return v;
};
const root = value("--root") ?? usage("--root <estate repository> is required");
const apps = value("--apps");
const live = argv.includes("--live");

const identityFile = join(root, "estate/identity.yaml");
if (!existsSync(identityFile)) usage(`no estate identity at ${identityFile}`);
const m = /^PLATFORM_APPS:\s*"?([^"\n#]*)"?/m.exec(readFileSync(identityFile, "utf8"));
const listed = (m?.[1] ?? "")
	.split(",")
	.map((s) => s.trim())
	.filter(Boolean);
if (listed.includes("arc")) process.exit(0);

/** @type {string[]} */
const evidence = [];
for (const p of RUNNER_PIECES)
	if (existsSync(join(root, "estate/seb-components", p)))
		evidence.push(`its component estate/seb-components/${p}`);
const estateDir = join(root, "estate");
for (const f of readdirSync(estateDir).filter((n) => n.startsWith("seb-pieces."))) {
	const lines = readFileSync(join(estateDir, f), "utf8")
		.split("\n")
		.map((l) => l.replace(/#.*/, "").trim());
	for (const p of RUNNER_PIECES) if (lines.includes(p)) evidence.push(`estate/${f} lists ${p}`);
}
if (apps !== undefined && existsSync(apps))
	for (const p of RUNNER_PIECES)
		for (const name of [`${p}.yaml`, `seb-${p}.yaml`])
			if (existsSync(join(apps, name)))
				evidence.push(`its current Application ${join(apps, name)}`);
if (live) {
	const r = spawnSync(
		"kubectl",
		["-n", "argocd", "get", "applications.argoproj.io", "-o", "name"],
		{
			encoding: "utf8",
			timeout: 30000,
		},
	);
	if (r.status === 0) {
		const names = r.stdout.split("\n").map((l) => l.replace(/^.*\//, "").trim());
		for (const p of RUNNER_PIECES)
			for (const n of [p, `seb-${p}`])
				if (names.includes(n)) evidence.push(`the live cluster runs Application ${n}`);
	} else
		process.stderr.write(
			"seb-arc-guard: note: the live cluster's Applications could not be read; judged on the repository alone\n",
		);
}
if (evidence.length === 0) process.exit(0);
process.stderr.write(
	`REFUSED: this estate runs its own GitHub Actions runners (${evidence.join("; ")}) and its PLATFORM_APPS does not list arc: the runner pieces now belong to the platform app arc, and this take would leave them out. Add arc to PLATFORM_APPS in estate/identity.yaml in this take.\n`,
);
process.exit(1);
