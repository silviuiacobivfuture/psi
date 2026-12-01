import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const root = new URL("../../../", import.meta.url).pathname;
const script = join(root, "tools/ci/bump-tag.sh");
const read = (p: string): string => readFileSync(join(root, p), "utf8");

const overlay = (service: string, env = "dev"): string =>
	`gitops/services/${service}/overlays/${env}/kustomization.yaml`;
const pinned = (tag: string, follows?: string): string =>
	`${follows ? `# image-follows: ${follows}\n` : ""}images:\n  - name: registry.example/psi/x\n    newTag: "${tag}"\n`;

describe("tools/ci/bump-tag.sh (the one tag bump apps.yml and local-release.sh both make)", () => {
	const dirs: string[] = [];
	afterAll(() => {
		for (const d of dirs) rmSync(d, { recursive: true, force: true });
	});

	/** A throwaway repository with an app, a follower of it, a follower of another app, and a prod overlay. */
	function sandbox(): string {
		const dir = mkdtempSync(join(tmpdir(), "bump-tag-"));
		dirs.push(dir);
		const files: Record<string, string> = {
			[overlay("app")]: pinned("aaaaaaa"),
			[overlay("follower")]: pinned("aaaaaaa", "app"),
			[overlay("other-follower")]: pinned("bbbbbbb", "other"),
			[overlay("follower", "prod")]: pinned("ppppppp", "app"),
			[overlay("bare")]: "resources: []\n",
		};
		for (const [p, body] of Object.entries(files)) {
			mkdirSync(join(dir, p, ".."), { recursive: true });
			writeFileSync(join(dir, p), body);
		}
		execFileSync("git", ["init", "-q", dir]);
		return dir;
	}
	const run = (dir: string, ...args: string[]) => spawnSync("bash", [script, dir, ...args]);
	const staged = (dir: string): string[] =>
		execFileSync("git", ["-C", dir, "diff", "--cached", "--name-only"])
			.toString()
			.trim()
			.split("\n")
			.filter(Boolean);

	it("is valid bash", () => {
		expect(spawnSync("bash", ["-n", script]).status).toBe(0);
	});

	it("moves the app's pin and every overlay of the same environment that follows it, and stages exactly those", () => {
		const dir = sandbox();
		const r = run(dir, "dev", "app", "1234abc");
		expect(r.status, r.stderr.toString()).toBe(0);
		expect(readFileSync(join(dir, overlay("app")), "utf8")).toContain('newTag: "1234abc"');
		expect(readFileSync(join(dir, overlay("follower")), "utf8")).toContain('newTag: "1234abc"');
		expect(readFileSync(join(dir, overlay("follower")), "utf8")).toContain("# image-follows: app");
		expect(staged(dir).sort()).toEqual([overlay("app"), overlay("follower")].sort());
	});

	it("leaves alone a follower of another app, and the follower's overlay of another environment", () => {
		const dir = sandbox();
		expect(run(dir, "dev", "app", "1234abc").status).toBe(0);
		expect(readFileSync(join(dir, overlay("other-follower")), "utf8")).toContain(
			'newTag: "bbbbbbb"',
		);
		expect(readFileSync(join(dir, overlay("follower", "prod")), "utf8")).toContain(
			'newTag: "ppppppp"',
		);
	});

	it("an app nothing follows moves only its own pin", () => {
		const dir = sandbox();
		expect(run(dir, "dev", "other-follower", "1234abc").status).toBe(0);
		expect(staged(dir)).toEqual([overlay("other-follower")]);
	});

	it.each([
		[
			"an app with no overlay for the environment",
			["dev", "missing", "1234abc"],
			/missing has no overlay for dev/,
		],
		["an overlay with no newTag line", ["dev", "bare", "1234abc"], /bare: no newTag line/],
		["a tag that is not a commit's 7 hex characters", ["dev", "app", "latest"], /tag must be/],
		["missing arguments", ["dev", "app"], /usage/],
	])("refuses %s, and stages nothing", (_why, args, message) => {
		const dir = sandbox();
		const r = run(dir, ...args);
		expect(r.status).not.toBe(0);
		expect(r.stderr.toString()).toMatch(message);
		expect(staged(dir)).toEqual([]);
	});

	it("is the bump both deploy paths make (CI and the workstation release)", () => {
		expect(read(".github/workflows/apps.yml")).toMatch(
			/tools\/ci\/bump-tag\.sh "\$bump_dir" "\$ENV_BRANCH" "\$app" "\$TAG"/,
		);
		expect(read("tools/ci/local-release.sh")).toMatch(
			/tools\/ci\/bump-tag\.sh"? "\$PRIV\/bump" "\$ENV_BRANCH" "\$app" "\$TAG"/,
		);
		for (const f of [".github/workflows/apps.yml", "tools/ci/local-release.sh"])
			expect(read(f), f).not.toMatch(/sed -i "s\/\^\\\(\\s\*newTag/);
	});
});
