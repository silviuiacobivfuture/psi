#!/usr/bin/env node
// What a job on the in-cluster runner may ask its docker daemon for, judged against how that runner is built.
//
// The runner pod (gitops/apps/overlays/dev/seb-bundle/seb-arc-runners.yaml, from the SEB bundle) can put its dind
// sidecar in the pod's own USER NAMESPACE (`hostUsers: false`, since bundle 0.1.223). Its /sys is then a read-only
// sysfs the namespace cannot make writable, and the kernel refuses a fresh read-write sysfs under it. Every
// PRIVILEGED container that daemon starts mounts exactly that, so none can start:
//
//   runc create failed: … error mounting "sysfs" to rootfs at "/sys": … operation not permitted
//
// docker/setup-buildx-action's default builder (driver docker-container) is such a container: every `apps` run
// failed on it from 2026-11-27 22:52Z (the first after that bundle) to 2026-12-01. Ordinary containers mount /sys
// read-only and start; so does a build on the daemon's own BuildKit (driver docker). Measured on the sidecar.
//
// So, when the runner is user-namespaced, this refuses in every workflow job that runs on it, and in every local
// composite action:
//   - docker/setup-buildx-action without `driver: docker`;
//   - `docker buildx create` without `--driver docker` (its default is docker-container);
//   - `docker run` / `docker create` with `--privileged`.
// A step or job with `continue-on-error: true` is a measurement whose failure fails nothing (runner-probe.yml
// tries exactly these things to find out what the runner can do); it is not judged.
//
//   node tools/ci/runner-guard.mjs [repository root, default .]
//
// Exit 0 clean, 1 refused (each offence named), 2 the runner manifest is missing or unreadable.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const MANIFEST = "gitops/apps/overlays/dev/seb-bundle/seb-arc-runners.yaml";
const WHY =
	"the k8s runner's dind is user-namespaced (hostUsers: false in " +
	MANIFEST +
	"), its /sys read-only, so a privileged nested container cannot mount sysfs";

const root = process.argv[2] ?? ".";

/** @returns {{ userns: boolean, label: string }} */
function runner() {
	const path = join(root, MANIFEST);
	if (!existsSync(path)) {
		console.error(`runner-guard: no runner manifest at ${MANIFEST}`);
		process.exit(2);
	}
	const values = parse(parse(readFileSync(path, "utf8"))?.spec?.source?.helm?.values ?? "");
	const label = values?.runnerScaleSetName;
	if (typeof label !== "string" || label === "") {
		console.error(`runner-guard: ${MANIFEST} names no runnerScaleSetName`);
		process.exit(2);
	}
	return { userns: values?.template?.spec?.hostUsers === false, label };
}

/** A run script with its line continuations joined, so a flag on the next line counts. */
const joined = (/** @type {string} */ run) => run.replace(/\\\r?\n/g, " ");

/** @returns {string[]} the offences of one step */
function judge(/** @type {{ uses?: unknown, run?: unknown, with?: { driver?: unknown } }} */ step) {
	const out = [];
	const uses = typeof step.uses === "string" ? step.uses : "";
	if (uses.startsWith("docker/setup-buildx-action@")) {
		const driver = step.with?.driver ?? "docker-container";
		if (driver !== "docker")
			out.push(`docker/setup-buildx-action with driver ${driver} (needs driver: docker)`);
	}
	const run = typeof step.run === "string" ? joined(step.run) : "";
	for (const line of run.split("\n")) {
		if (/\bbuildx\s+create\b/.test(line) && !/--driver[=\s]+docker(?![-\w])/.test(line))
			out.push(`docker buildx create without --driver docker: ${line.trim()}`);
		if (/\bdocker\s+(?:container\s+)?(?:run|create)\b.*\s--privileged\b/.test(line))
			out.push(`a privileged docker container: ${line.trim()}`);
	}
	return out;
}

const runsOn = (/** @type {unknown} */ r) =>
	typeof r === "string" ? [r] : Array.isArray(r) ? r.filter((x) => typeof x === "string") : [];

const { userns, label } = runner();
if (!userns) {
	console.log("runner-guard: the k8s runner's dind is not user-namespaced; nothing to judge");
	process.exit(0);
}

const offences = [];
const wfDir = join(root, ".github/workflows");
for (const file of existsSync(wfDir) ? readdirSync(wfDir).sort() : []) {
	if (!/\.ya?ml$/.test(file)) continue;
	const wf = parse(readFileSync(join(wfDir, file), "utf8")) ?? {};
	for (const [id, job] of Object.entries(wf.jobs ?? {})) {
		if (!runsOn(job?.["runs-on"]).includes(label) || job["continue-on-error"] === true) continue;
		(job.steps ?? []).forEach((step, i) => {
			if (step?.["continue-on-error"] === true) return;
			for (const o of judge(step ?? {}))
				offences.push(`.github/workflows/${file} job ${id} step ${i + 1}: ${o}`);
		});
	}
}
const actDir = join(root, ".github/actions");
for (const name of existsSync(actDir) ? readdirSync(actDir).sort() : []) {
	const file = ["action.yml", "action.yaml"].map((f) => join(actDir, name, f)).find(existsSync);
	if (!file) continue;
	const action = parse(readFileSync(file, "utf8")) ?? {};
	(action.runs?.steps ?? []).forEach((step, i) => {
		if (step?.["continue-on-error"] === true) return;
		for (const o of judge(step ?? {})) offences.push(`.github/actions/${name} step ${i + 1}: ${o}`);
	});
}

for (const o of offences) console.error(`runner-guard: REFUSED: ${o} — ${WHY}`);
if (offences.length > 0) process.exit(1);
console.log(`runner-guard: every job on ${label} builds without a privileged container`);
