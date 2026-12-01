import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const root = new URL("../../../", import.meta.url).pathname;
const script = join(root, "tools/ci/runner-guard.mjs");
const MANIFEST = "gitops/apps/overlays/dev/seb-bundle/seb-arc-runners.yaml";

/** The runner Application as the bundle writes it: helm values as a string, the pod template inside. */
const manifest = (opts: { hostUsers?: boolean; label?: string } = {}): string => {
	const { hostUsers = false, label = "k8s" } = opts;
	return [
		"apiVersion: argoproj.io/v1alpha1",
		"kind: Application",
		"spec:",
		"  source:",
		"    helm:",
		"      values: |",
		`        runnerScaleSetName: ${label}`,
		"        template:",
		"          spec:",
		`            hostUsers: ${hostUsers}`,
		"",
	].join("\n");
};

const workflow = (steps: string, runsOn = "k8s"): string =>
	`name: w\non: push\njobs:\n  build:\n    runs-on: ${runsOn}\n    steps:\n${steps}`;
const buildx = (withBlock = ""): string =>
	`      - uses: docker/setup-buildx-action@8d2750c68a42422c14e847fe6c8ac0403b4cbd6f\n${withBlock}`;
const run = (body: string): string =>
	`      - run: |\n${body
		.split("\n")
		.map((l) => `          ${l}`)
		.join("\n")}\n`;

describe("tools/ci/runner-guard.mjs (no privileged container on a user-namespaced runner)", () => {
	const dirs: string[] = [];
	afterAll(() => {
		for (const d of dirs) rmSync(d, { recursive: true, force: true });
	});

	function sandbox(files: Record<string, string>): string {
		const dir = mkdtempSync(join(tmpdir(), "runner-guard-"));
		dirs.push(dir);
		for (const [p, body] of Object.entries(files)) {
			mkdirSync(join(dir, p, ".."), { recursive: true });
			writeFileSync(join(dir, p), body);
		}
		return dir;
	}
	const guard = (dir: string) => {
		const r = spawnSync("node", [script, dir]);
		return { status: r.status, out: r.stdout.toString(), err: r.stderr.toString() };
	};
	const judged = (wf: string, runner = manifest()) =>
		guard(sandbox({ [MANIFEST]: runner, ".github/workflows/w.yml": wf }));

	it("passes this repository as it stands", () => {
		const r = guard(root);
		expect(r.status, r.err).toBe(0);
		expect(r.err).toBe("");
	});

	it("passes a build on the daemon's own BuildKit and an ordinary container", () => {
		const r = judged(
			workflow(
				buildx("        with:\n          driver: docker\n") +
					run(
						"docker buildx create --name b --driver docker\ndocker run --rm --network host img true",
					),
			),
		);
		expect(r.status, r.err).toBe(0);
		expect(r.err).toBe("");
	});

	it.each([
		[
			"setup-buildx with its default driver (the change that broke apps.yml)",
			buildx(),
			"driver docker-container",
		],
		[
			"setup-buildx with driver docker-container written out",
			buildx("        with:\n          driver: docker-container\n"),
			"driver docker-container",
		],
		[
			"setup-buildx with driver remote",
			buildx("        with:\n          driver: remote\n"),
			"driver remote",
		],
		["buildx create with no driver", run("docker buildx create --use"), "without --driver docker"],
		[
			"buildx create with driver docker-container",
			run("docker buildx create --driver docker-container --use"),
			"without --driver docker",
		],
		["docker run --privileged", run("docker run --rm --privileged img true"), "privileged"],
		["docker create --privileged", run("docker create --name x --privileged img"), "privileged"],
		[
			"docker container run --privileged",
			run("docker container run --privileged img"),
			"privileged",
		],
		[
			"--privileged on a continuation line",
			run("docker run --rm \\\n  --privileged img true"),
			"privileged",
		],
	])("refuses %s, naming the file, job and step", (_name, steps, reason) => {
		const r = judged(workflow(`      - run: echo first\n${steps}`));
		expect(r.status).toBe(1);
		expect(r.err).toContain("runner-guard: REFUSED: .github/workflows/w.yml job build step 2:");
		expect(r.err).toContain(reason);
		expect(r.err).toContain("hostUsers: false");
	});

	it("names every offence, not only the first", () => {
		const r = judged(workflow(buildx() + run("docker run --privileged img")));
		expect(r.status).toBe(1);
		expect(r.err.match(/REFUSED/g)).toHaveLength(2);
	});

	it("refuses inside a local composite action", () => {
		const dir = sandbox({
			[MANIFEST]: manifest(),
			".github/workflows/w.yml": workflow(run("echo ok")),
			".github/actions/build/action.yml": `name: b\nruns:\n  using: composite\n  steps:\n${buildx()}`,
		});
		const r = guard(dir);
		expect(r.status).toBe(1);
		expect(r.err).toContain(".github/actions/build step 1:");
	});

	it("leaves alone a step that may fail without failing the job (a measurement)", () => {
		const probe = `      - continue-on-error: true\n        run: docker run --rm --privileged img true\n`;
		expect(judged(workflow(probe)).status).toBe(0);
		const r = judged(workflow(probe + run("docker run --privileged img")));
		expect(r.status).toBe(1);
		expect(r.err.match(/REFUSED/g)).toHaveLength(1);
		expect(r.err).toContain("job build step 2:");
	});

	it("leaves alone a job that may fail without failing the run, and judges it again without that", () => {
		const wf = workflow(buildx()).replace(
			"    runs-on:",
			"    continue-on-error: true\n    runs-on:",
		);
		expect(judged(wf).status).toBe(0);
		expect(judged(wf.replace("continue-on-error: true", "continue-on-error: false")).status).toBe(
			1,
		);
	});

	it("judges a job whose runs-on is a list holding the runner's label", () => {
		expect(judged(workflow(buildx(), "[self-hosted, k8s]")).status).toBe(1);
	});

	it("leaves alone a job on another runner", () => {
		const r = judged(workflow(buildx() + run("docker run --privileged img"), "ubuntu-latest"));
		expect(r.status, r.err).toBe(0);
	});

	it("reads the runner's label from the manifest, not a fixed name", () => {
		const r = judged(workflow(buildx(), "k8s"), manifest({ label: "other" }));
		expect(r.status, r.err).toBe(0);
		expect(judged(workflow(buildx(), "other"), manifest({ label: "other" })).status).toBe(1);
	});

	it("judges nothing when the runner's dind is not user-namespaced", () => {
		const r = judged(
			workflow(buildx() + run("docker run --privileged img")),
			manifest({ hostUsers: true }),
		);
		expect(r.status, r.err).toBe(0);
		expect(r.out).toContain("not user-namespaced");
	});

	it("refuses to judge without the runner manifest (exit 2), rather than pass", () => {
		const r = guard(sandbox({ ".github/workflows/w.yml": workflow(buildx()) }));
		expect(r.status).toBe(2);
		expect(r.err).toContain("no runner manifest");
	});

	it("refuses to judge a manifest that names no runner (exit 2)", () => {
		const bare =
			"spec:\n  source:\n    helm:\n      values: |\n        template:\n          spec:\n            hostUsers: false\n";
		const r = judged(workflow(buildx()), bare);
		expect(r.status).toBe(2);
		expect(r.err).toContain("runnerScaleSetName");
	});
});
