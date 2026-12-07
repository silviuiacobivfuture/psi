import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const rootUrl = new URL("../../../", import.meta.url);
const root = rootUrl.pathname;
const read = (p: string): string => readFileSync(new URL(p, rootUrl), "utf8");

/** service -> the service whose dev overlay names its tag */
const SERVICES: Record<string, string> = {
	"scheduling-backend": "scheduling-backend",
	"scheduling-deploy": "scheduling-deploy",
	"scheduling-sync": "scheduling-deploy",
	"scheduling-api": "scheduling-api",
	clinic: "clinic",
};

describe("tools/scheduling/promote.sh", () => {
	const dirs: string[] = [];
	afterAll(() => {
		for (const d of dirs) rmSync(d, { recursive: true, force: true });
	});

	const overlay = (dir: string, service: string, env: string): string =>
		join(dir, `gitops/services/${service}/overlays/${env}/kustomization.yaml`);

	/** A throwaway repository holding only the overlays the script touches; dev runs `devTags[service]` (default: all one tag). */
	function sandbox(devTag: string, devTags: Record<string, string> = {}): string {
		const dir = mkdtempSync(join(tmpdir(), "promote-"));
		dirs.push(dir);
		mkdirSync(join(dir, "tools/scheduling"), { recursive: true });
		cpSync(join(root, "tools/scheduling/promote.sh"), join(dir, "tools/scheduling/promote.sh"));
		for (const [service, source] of Object.entries(SERVICES)) {
			for (const [env, owner] of [
				["prod", service],
				["dev", source],
			] as const) {
				mkdirSync(join(dir, `gitops/services/${owner}/overlays/${env}`), { recursive: true });
				cpSync(
					join(root, `gitops/services/${owner}/overlays/${env}/kustomization.yaml`),
					overlay(dir, owner, env),
				);
			}
		}
		// Production starts unpromoted in the sandbox, whatever the repository's overlays hold today (a real promotion
		// moves them), so every case starts from the same state.
		for (const service of Object.keys(SERVICES))
			execFileSync("sed", [
				"-i",
				's/newTag: ".*"/newTag: "unpromoted"/',
				overlay(dir, service, "prod"),
			]);
		for (const source of new Set(Object.values(SERVICES)))
			execFileSync("sed", [
				"-i",
				`s/newTag: ".*"/newTag: "${devTags[source] ?? devTag}"/`,
				overlay(dir, source, "dev"),
			]);
		const git = (...a: string[]): string => execFileSync("git", a, { cwd: dir, encoding: "utf8" });
		git("init", "-q");
		git("add", ".");
		git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "base");
		return dir;
	}
	const run = (dir: string, args: string[], env: Record<string, string> = {}) =>
		spawnSync("bash", [join(dir, "tools/scheduling/promote.sh"), ...args], {
			cwd: dir,
			encoding: "utf8",
			env: {
				...process.env,
				GIT_AUTHOR_NAME: "t",
				GIT_AUTHOR_EMAIL: "t@t",
				GIT_COMMITTER_NAME: "t",
				GIT_COMMITTER_EMAIL: "t@t",
				...env,
			},
		});
	const tagsOf = (dir: string): Record<string, string> =>
		Object.fromEntries(
			Object.keys(SERVICES).map((s) => [
				s,
				/newTag: "([^"]*)"/.exec(readFileSync(overlay(dir, s, "prod"), "utf8"))?.[1] ?? "",
			]),
		);
	const all = (tag: string): Record<string, string> =>
		Object.fromEntries(Object.keys(SERVICES).map((s) => [s, tag]));
	const head = (dir: string): string =>
		execFileSync("git", ["rev-parse", "HEAD"], { cwd: dir, encoding: "utf8" });

	it("sets every service dev runs at that sha, from the sha's first seven characters, and commits them", () => {
		const dir = sandbox("abc1234");
		const r = run(dir, ["abc1234def5678abc1234def5678abc1234def56"]);
		expect(r.status).toBe(0);
		expect(tagsOf(dir)).toEqual(all("abc1234"));
		const log = execFileSync("git", ["log", "-1", "--format=%s", "--name-only"], {
			cwd: dir,
			encoding: "utf8",
		});
		expect(log).toContain("promote");
		expect(log.match(/overlays\/prod\/kustomization\.yaml/g)).toHaveLength(5);
	});

	it("promotes only the services whose dev tag is that sha, and says which it left alone", () => {
		// CI builds only the apps a push changed: dev's services run different tags.
		const dir = sandbox("abc1234", { clinic: "1111111", "scheduling-backend": "2222222" });
		const r = run(dir, ["abc1234"]);
		expect(r.status).toBe(0);
		expect(tagsOf(dir)).toEqual({
			...all("abc1234"),
			clinic: "unpromoted",
			"scheduling-backend": "unpromoted",
		});
		expect(r.stderr).toContain("left alone: clinic (dev runs 1111111)");
		expect(r.stderr).toContain("left alone: scheduling-backend (dev runs 2222222)");
	});

	it("scheduling-sync follows scheduling-deploy's tag: it runs that image", () => {
		const dir = sandbox("abc1234", { "scheduling-deploy": "3333333" });
		expect(run(dir, ["3333333", "--no-commit"]).status).toBe(0);
		expect(tagsOf(dir)).toMatchObject({
			"scheduling-deploy": "3333333",
			"scheduling-sync": "3333333",
			"scheduling-api": "unpromoted",
		});
	});

	it("`dev` copies each service's current dev tag", () => {
		const dir = sandbox("abc1234", { clinic: "1111111" });
		expect(run(dir, ["dev"]).status).toBe(0);
		expect(tagsOf(dir)).toEqual({ ...all("abc1234"), clinic: "1111111" });
	});

	it("`dev` skips a service dev has not built yet (CI's placeholders), and refuses when none is built", () => {
		const half = sandbox("abc1234", { clinic: "bootstrap", "scheduling-api": "unbuilt" });
		const r = run(half, ["dev", "--no-commit"]);
		expect(r.status).toBe(0);
		expect(tagsOf(half)).toMatchObject({
			clinic: "unpromoted",
			"scheduling-api": "unpromoted",
			"scheduling-backend": "abc1234",
		});
		expect(r.stderr).toContain("dev has no built image");
		const none = sandbox("unbuilt");
		expect(run(none, ["dev"]).status).toBe(1);
		expect(tagsOf(none)).toEqual(all("unpromoted"));
	});

	it("does not touch dev's overlays", () => {
		const dir = sandbox("abc1234");
		const dev = readFileSync(overlay(dir, "clinic", "dev"), "utf8");
		run(dir, ["abc1234", "--no-commit"]);
		expect(readFileSync(overlay(dir, "clinic", "dev"), "utf8")).toBe(dev);
	});

	it("--no-commit edits and stops: the working tree is dirty, nothing is committed", () => {
		const dir = sandbox("abc1234");
		const before = head(dir);
		expect(run(dir, ["abc1234", "--no-commit"]).status).toBe(0);
		expect(head(dir)).toBe(before);
		expect(execFileSync("git", ["status", "--porcelain"], { cwd: dir, encoding: "utf8" })).not.toBe(
			"",
		);
	});

	it("is a no-op the second time", () => {
		const dir = sandbox("abc1234");
		run(dir, ["abc1234"]);
		const after = head(dir);
		const again = run(dir, ["abc1234"]);
		expect(again.status).toBe(0);
		expect(again.stdout).toContain("already runs");
		expect(head(dir)).toBe(after);
	});

	it.each([
		["not hex", "zzzzzzz"],
		["too short", "abc12"],
		["upper case", "ABC1234"],
		["too long", "a".repeat(41)],
	])("refuses a sha that is %s, changing nothing", (_why, sha) => {
		const dir = sandbox("abc1234");
		expect(run(dir, [sha]).status).toBe(2);
		expect(tagsOf(dir)).toEqual(all("unpromoted"));
	});

	it("refuses a build dev does not run, unless the override is given", () => {
		const dir = sandbox("abc1234");
		const r = run(dir, ["fffffff"]);
		expect(r.status).toBe(1);
		expect(r.stderr).toContain("no production service has a dev tag to promote");
		expect(tagsOf(dir)).toEqual(all("unpromoted"));
		expect(run(dir, ["fffffff", "--no-commit"], { PROMOTE_ALLOW_UNTESTED: "1" }).status).toBe(0);
		expect(tagsOf(dir)).toEqual(all("fffffff"));
	});

	it("refuses missing or extra arguments", () => {
		const dir = sandbox("abc1234");
		expect(run(dir, []).status).toBe(2);
		expect(run(dir, ["abc1234", "--push"]).status).toBe(2);
		expect(run(dir, ["abc1234", "--only"]).status).toBe(2);
		expect(run(dir, ["abc1234", "--only", ""]).status).toBe(2);
		expect(tagsOf(dir)).toEqual(all("unpromoted"));
	});

	it("--only promotes just the services named, one or several, and leaves the rest as they were", () => {
		const one = sandbox("abc1234");
		expect(run(one, ["dev", "--only", "clinic"]).status).toBe(0);
		expect(tagsOf(one)).toEqual({ ...all("unpromoted"), clinic: "abc1234" });
		const two = sandbox("abc1234");
		expect(
			run(two, ["abc1234", "--no-commit", "--only", "scheduling-api,scheduling-deploy"]).status,
		).toBe(0);
		expect(tagsOf(two)).toEqual({
			...all("unpromoted"),
			"scheduling-api": "abc1234",
			"scheduling-deploy": "abc1234",
		});
	});

	it("--only refuses a name that is no production service, and changes nothing", () => {
		const dir = sandbox("abc1234");
		const before = head(dir);
		const r = run(dir, ["dev", "--only", "clinic,cms"]);
		expect(r.status).toBe(2);
		expect(r.stderr).toContain("--only names no production service: 'cms'");
		expect(tagsOf(dir)).toEqual(all("unpromoted"));
		expect(head(dir)).toBe(before);
	});

	it("PROMOTE_TRAILERS are written into the commit (who promoted, which run); without it the message has none", () => {
		const dir = sandbox("abc1234");
		const trailers = "Promoted-by: someone\nPromote-run: https://example.invalid/runs/1";
		expect(run(dir, ["dev", "--only", "clinic"], { PROMOTE_TRAILERS: trailers }).status).toBe(0);
		const body = execFileSync("git", ["log", "-1", "--format=%B"], { cwd: dir, encoding: "utf8" });
		expect(body).toContain("Promoted-by: someone");
		expect(body).toContain("Promote-run: https://example.invalid/runs/1");
		expect(run(dir, ["dev", "--only", "scheduling-api"]).status).toBe(0);
		expect(
			execFileSync("git", ["log", "-1", "--format=%B"], { cwd: dir, encoding: "utf8" }),
		).not.toContain("Promote-run:");
	});
});

describe("tools/ci/prod-guard.sh: production changes only through the promote workflow", () => {
	const dirs: string[] = [];
	afterAll(() => {
		for (const d of dirs) rmSync(d, { recursive: true, force: true });
	});
	const ZERO = "0".repeat(40);
	const pin = "gitops/services/clinic/overlays/prod/kustomization.yaml";

	/** A repository with `dev` holding one production overlay, and helpers to commit on top of it. */
	function repo() {
		const dir = mkdtempSync(join(tmpdir(), "prod-guard-"));
		dirs.push(dir);
		const git = (...a: string[]): string =>
			execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], {
				cwd: dir,
				encoding: "utf8",
			}).trim();
		mkdirSync(join(dir, "tools/ci"), { recursive: true });
		cpSync(join(root, "tools/ci/prod-guard.sh"), join(dir, "tools/ci/prod-guard.sh"));
		mkdirSync(join(dir, "gitops/services/clinic/overlays/prod"), { recursive: true });
		const write = (body: string) =>
			execFileSync("bash", ["-c", `printf '%s\\n' "$1" > "$2"`, "_", body, join(dir, pin)]);
		write('images:\n  - name: r/clinic\n    newTag: "aaaaaaa"\npatches: []');
		git("init", "-q", "-b", "dev");
		git("add", ".");
		git("commit", "-q", "-m", "base");
		const commit = (message: string, body?: string): string => {
			if (body !== undefined) write(body);
			git("commit", "-q", "--allow-empty", "-am", message);
			return git("rev-parse", "HEAD");
		};
		const guard = (branch: string, before: string, after: string) =>
			spawnSync("bash", [join(dir, "tools/ci/prod-guard.sh"), branch, before, after], {
				cwd: dir,
				encoding: "utf8",
				env: { ...process.env, DEV_REF: "dev" },
			});
		return { dir, git, commit, guard };
	}

	it("dev: a push that changes a production image pin is refused, naming the file", () => {
		const { git, commit, guard } = repo();
		const before = git("rev-parse", "HEAD");
		const after = commit("pin", 'images:\n  - name: r/clinic\n    newTag: "bbbbbbb"\npatches: []');
		const r = guard("dev", before, after);
		expect(r.status).toBe(1);
		expect(r.stderr).toContain(`${pin} changes a production image pin on dev`);
	});

	it("dev: other edits to a production overlay, and pushes that leave it alone, pass", () => {
		const { git, commit, guard } = repo();
		const before = git("rev-parse", "HEAD");
		const setting = commit(
			"setting",
			'images:\n  - name: r/clinic\n    newTag: "aaaaaaa"\npatches: [{ path: x.yaml }]',
		);
		expect(guard("dev", before, setting).status).toBe(0);
		const other = commit("nothing");
		expect(guard("dev", setting, other).status).toBe(0);
	});

	it("dev: a push with no previous head is refused as unjudgeable", () => {
		const { git, guard } = repo();
		expect(guard("dev", ZERO, git("rev-parse", "HEAD")).status).toBe(2);
	});

	it("prod: commits the workflow made (Promote-run trailer) pass, also when prod is new; any other commit is refused", () => {
		const { git, commit, guard } = repo();
		git("checkout", "-q", "-b", "prod");
		const promoted = commit(
			"promote\n\nPromoted-by: someone\nPromote-run: https://example.invalid/runs/1",
		);
		expect(guard("prod", ZERO, promoted).status).toBe(0);
		const hand = commit(
			"a hand edit",
			'images:\n  - name: r/clinic\n    newTag: "ccccccc"\npatches: []',
		);
		const r = guard("prod", promoted, hand);
		expect(r.status).toBe(1);
		expect(r.stderr).toContain(`${hand} reached prod without the promote workflow (a hand edit)`);
	});

	it("prod: dev's own commits merged in by the workflow are not judged, only the merge (which carries the trailer)", () => {
		const { git, commit, guard } = repo();
		git("checkout", "-q", "-b", "prod");
		const start = commit("promote\n\nPromote-run: https://example.invalid/runs/1");
		git("checkout", "-q", "dev");
		commit("dev work");
		git("checkout", "-q", "prod");
		git(
			"merge",
			"-q",
			"--no-ff",
			"-m",
			"bring dev\n\nPromote-run: https://example.invalid/runs/2",
			"dev",
		);
		expect(guard("prod", start, git("rev-parse", "HEAD")).status).toBe(0);
	});

	it("other branches are not judged; wrong arguments are a usage error", () => {
		const { git, guard } = repo();
		const h = git("rev-parse", "HEAD");
		expect(guard("feature", ZERO, h).status).toBe(0);
		expect(
			spawnSync("bash", [join(root, "tools/ci/prod-guard.sh"), "dev"], { encoding: "utf8" }).status,
		).toBe(2);
	});
});

describe("the deploy workflows: production only by hand", () => {
	const promote = read(".github/workflows/promote.yml");
	const apps = read(".github/workflows/apps.yml");
	const guard = read(".github/workflows/prod-guard.yml");

	it("promote is dispatch-only, from dev, with the sha and the services as inputs, and builds nothing", () => {
		expect(promote).toMatch(/^on:\n {2}workflow_dispatch:\n/m);
		expect(promote).not.toMatch(/^ {2}(push|pull_request|schedule):/m);
		expect(promote).toContain("if: github.ref == 'refs/heads/dev'");
		expect(promote).toMatch(/inputs:\n\s+sha:[\s\S]+apps:/);
		expect(promote).not.toMatch(/docker (buildx )?build/);
		expect(promote).toContain("tools/scheduling/promote.sh");
		expect(promote).toContain("docker manifest inspect");
		expect(promote).toContain("git push -q origin HEAD:refs/heads/prod");
		expect(promote).toContain("Promoted-by: $ACTOR");
	});

	it("apps never runs outside dev, and writes only the dev overlays", () => {
		expect(apps).toContain("if: github.ref == 'refs/heads/dev'");
		expect(apps).toMatch(/branches: \[dev\]/);
	});

	it("the guard runs on every push to dev and prod", () => {
		expect(guard).toMatch(/branches: \[dev, prod\]/);
		expect(guard).toContain("tools/ci/prod-guard.sh");
	});
});

describe("the old-app sync's manifests", () => {
	const cron = read("gitops/services/scheduling-sync/overlays/prod/cronjob.yaml");
	const dev = read("gitops/services/scheduling-sync/overlays/dev/cronjob.yaml");
	const devKust = read("gitops/services/scheduling-sync/overlays/dev/kustomization.yaml");
	const tagOf = (k: string): string | undefined => /^\s*newTag:\s*"([^"]*)"/m.exec(k)?.[1];

	it("production's CronJob runs (the owner switched it on), every 15 minutes, never overlapping, and holds the real-data switch", () => {
		expect(cron).toMatch(/^ {2}suspend: false$/m);
		expect(cron).toMatch(/^ {2}schedule: "\*\/15 \* \* \* \*"$/m);
		expect(cron).toMatch(/^ {2}concurrencyPolicy: Forbid$/m);
		expect(cron).toContain('{ name: SYNC_ALLOW_REAL, value: "1" }');
		expect(cron).not.toContain("--anonymize");
		expect(cron).toContain("scheduling-backend.scheduling-backend-prod.svc");
		expect(cron).toContain("psi-scheduling-prod");
	});

	it("dev's CronJob refreshes itself every hour, never overlapping, killed before the next is due, and is not suspended", () => {
		expect(dev).toMatch(/^kind: CronJob$/m);
		expect(dev).toMatch(/^ {2}schedule: "17 \* \* \* \*"$/m);
		expect(dev).toMatch(/^ {2}suspend: false$/m);
		expect(dev).toMatch(/^ {2}concurrencyPolicy: Forbid$/m);
		const deadline = Number(/^ {6}activeDeadlineSeconds: (\d+)$/m.exec(dev)?.[1]);
		expect(deadline).toBeGreaterThan(0);
		expect(deadline).toBeLessThan(3600);
		// production's own cadence is untouched by dev's
		expect(cron).toMatch(/^ {2}schedule: "\*\/15 \* \* \* \*"$/m);
	});

	it("dev's CronJob is deployed by Argo (overlays/dev), and the hand-made one-shot path is gone", () => {
		expect(devKust).toMatch(/^ {2}- cronjob\.yaml$/m);
		expect(read("gitops/apps/overlays/dev/apps/scheduling-sync.yaml")).toMatch(
			/path: gitops\/services\/scheduling-sync\/overlays\/dev$/m,
		);
		expect(existsSync(new URL("gitops/services/scheduling-sync/overlays/dev-once", rootUrl))).toBe(
			false,
		);
		expect(existsSync(new URL("tools/scheduling/sync-dev-once.sh", rootUrl))).toBe(false);
	});

	it("dev's sync runs the image dev's scheduling-deploy runs: CI moves both pins together", () => {
		expect(devKust).toMatch(/^# image-follows: scheduling-deploy$/m);
		expect(devKust).toMatch(/- name: registry\.psizone\.ro\/psi\/scheduling-deploy\n\s+newTag: "/);
		const deployTag = tagOf(
			read("gitops/services/scheduling-deploy/overlays/dev/kustomization.yaml"),
		);
		expect(deployTag).toMatch(/^[0-9a-f]{7}$/);
		expect(tagOf(devKust)).toBe(deployTag);
	});

	it("the dev CronJob anonymizes, cannot write real data, and targets dev's own store and bucket", () => {
		expect(dev).toContain('"--anonymize"');
		expect(dev).not.toMatch(/name: SYNC_ALLOW_REAL/);
		expect(dev).toContain("scheduling-backend.scheduling.svc");
		expect(dev).toContain("psi-scheduling-dev");
		expect(dev).not.toContain("scheduling-prod");
		expect(read("gitops/services/scheduling-sync/overlays/dev/externalsecret.yaml")).not.toContain(
			"-prod",
		);
	});

	it("every secret key is declared in the ExternalSecret and checked by assert-secrets, in both", () => {
		for (const [secret, job] of [
			[read("gitops/services/scheduling-sync/overlays/prod/externalsecret.yaml"), cron],
			[read("gitops/services/scheduling-sync/overlays/dev/externalsecret.yaml"), dev],
		] as const) {
			const keys = [...secret.matchAll(/secretKey: (\w+)/g)].map((m) => m[1] ?? "");
			expect(keys).toHaveLength(12);
			for (const k of keys) expect(job, k).toContain(`MISSING REQUIRED SECRET: ${k}`);
		}
	});

	it("the Dockerfile carries the bundle and the mapping, and the Applications are registered", () => {
		const docker = read("apps/scheduling-deploy/Dockerfile");
		expect(docker).toContain("build:sync");
		expect(docker).toContain("/app/sync-old.mjs");
		expect(docker).toContain("/app/mapping.json");
		const apps = read("gitops/apps/overlays/dev/apps/kustomization.yaml");
		expect(apps).toContain("- scheduling-sync.yaml");
		expect(apps).toContain("- scheduling-sync-prod.yaml");
		expect(read("gitops/apps/overlays/dev/apps/scheduling-sync-prod.yaml")).toContain(
			"overlays/prod",
		);
	});

	it("both stores admit the sync's pods, from their own namespace only", () => {
		for (const f of ["base", "overlays/prod"]) {
			const p = read(`gitops/services/scheduling-backend/${f}/networkpolicy.yaml`);
			expect(p).toMatch(/- podSelector:\n\s+matchLabels: \{ app: scheduling-sync \}/);
		}
	});
});
