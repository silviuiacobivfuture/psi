import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The old-app sync writes rows straight into the store (packages/scheduling/convex/import*.ts) and no OpenFGA tuple, and
 * a row without its tuples is refused as not found (a synced person could be neither saved nor removed, 2026-12-04).
 * So every sync pass, dev's and production's, is followed in the same Job by the ADDITIVE reconcile of the synced app
 * (tools/scheduling/reconcile-authz): the sync is an initContainer, the reconcile the Job's container, so it runs only
 * after a sync that succeeded, and a failed reconcile fails the Job.
 */
const rootUrl = new URL("../../../", import.meta.url);
const read = (p: string): string => readFileSync(new URL(p, rootUrl), "utf8");

const SYNC = "gitops/services/scheduling-sync";
const jobs = {
	dev: read(`${SYNC}/overlays/dev/cronjob.yaml`),
	prod: read(`${SYNC}/overlays/prod/cronjob.yaml`),
} as const;
const secrets = {
	dev: read(`${SYNC}/overlays/dev/externalsecret.yaml`),
	prod: read(`${SYNC}/overlays/prod/externalsecret.yaml`),
} as const;
const RECONCILE_KEYS = [
	"PSI_SCHEDULING_KEY",
	"OPENFGA_TOKEN",
	"OPENFGA_STORE_ID",
	"OPENFGA_MODEL_ID",
];
/** The app the sync writes into: the clinic's own mapping, baked into the image as /app/mapping.json. */
const syncedApp = (
	JSON.parse(read("packages/scheduling/scripts/import-old/mapping.example.json")) as { app: string }
).app;

/** The pod spec's initContainers block and its containers block, split where `containers:` starts. */
const split = (job: string): { init: string; main: string } => {
	const init = job.indexOf("\n          initContainers:\n");
	const main = job.indexOf("\n          containers:\n");
	expect(init, "initContainers").toBeGreaterThan(0);
	expect(main, "containers").toBeGreaterThan(init);
	const volumes = job.indexOf("\n          volumes:\n");
	expect(volumes, "volumes").toBeGreaterThan(main);
	return { init: job.slice(init, main), main: job.slice(main, volumes) };
};

describe.each(["dev", "prod"] as const)("%s: the reconcile follows every sync pass", (env) => {
	const job = jobs[env];

	it("the sync is an initContainer after the secrets check, the reconcile the Job's one container", () => {
		const { init, main } = split(job);
		expect(init.indexOf("- name: assert-secrets")).toBeGreaterThan(0);
		expect(init.indexOf("- name: sync\n")).toBeGreaterThan(init.indexOf("- name: assert-secrets"));
		expect(init).toContain('"/app/sync-old.mjs"');
		expect(main).not.toContain("sync-old.mjs");
		expect([...main.matchAll(/^ {12}- name: (\S+)$/gm)].map((m) => m[1])).toEqual([
			"reconcile-authz",
		]);
	});

	it("reconciles the app the sync writes, additively: never --prune, never a member or a role", () => {
		const { main } = split(job);
		const command = /command: (\[.*\])/.exec(main)?.[1];
		expect(JSON.parse(command ?? "null")).toEqual([
			"node",
			"/app/reconcile-authz.mjs",
			"--app",
			syncedApp,
		]);
		const code = job
			.split("\n")
			.filter((l) => !/^\s*#/.test(l))
			.join("\n");
		for (const flag of ["--prune", "--member", "--exact", "--seed-roles", "--dry-run"])
			expect(code).not.toContain(flag);
	});

	it("writes through OpenFGA's write port, into its own environment's store and app objects", () => {
		const { main } = split(job);
		expect(main).toContain(
			'{ name: OPENFGA_API_URL, value: "http://openfga-admin.openfga.svc:8080" }',
		);
		const store =
			env === "prod"
				? "http://scheduling-backend.scheduling-backend-prod.svc:3210"
				: "http://scheduling-backend.scheduling.svc:3210";
		expect(main).toContain(`{ name: CONVEX_SELF_HOSTED_URL, value: "${store}" }`);
		if (env === "prod") expect(main).toContain('{ name: OPENFGA_APP_PREFIX, value: "prod-" }');
		else expect(main).not.toContain("OPENFGA_APP_PREFIX");
	});

	it("takes only the keys it needs from the Secret, each declared per key and checked loud", () => {
		const { main } = split(job);
		expect(main).not.toContain("envFrom");
		const taken = [
			...main.matchAll(/secretKeyRef: \{ name: scheduling-sync-env, key: (\w+) \}/g),
		].map((m) => m[1]);
		expect(taken.sort()).toEqual([...RECONCILE_KEYS].sort());
		const declared = [...secrets[env].matchAll(/secretKey: (\w+)/g)].map((m) => m[1]);
		for (const k of RECONCILE_KEYS) {
			expect(declared, k).toContain(k);
			expect(job, k).toContain(`MISSING REQUIRED SECRET: ${k}`);
		}
	});

	it("reads its own environment's server key and model pin; the OpenFGA store and token are the estate's one", () => {
		const s = secrets[env];
		const ref = (k: string): string | undefined =>
			new RegExp(`secretKey: ${k}\\n\\s+remoteRef: \\{ key: (\\S+), property: (\\w+) \\}`)
				.exec(s)
				?.slice(1)
				.join("#");
		const sfx = env === "prod" ? "-prod" : "";
		expect(ref("PSI_SCHEDULING_KEY")).toBe(`apps/scheduling${sfx}/env#PSI_SCHEDULING_KEY`);
		expect(ref("OPENFGA_MODEL_ID")).toBe(`apps/scheduling-api${sfx}/env#OPENFGA_MODEL_ID`);
		expect(ref("OPENFGA_TOKEN")).toBe("apps/openfga/env#OPENFGA_AUTHN_PRESHARED_KEYS");
		expect(ref("OPENFGA_STORE_ID")).toBe("apps/autorizare/env#OPENFGA_STORE_ID");
	});
});

describe("what the reconcile step needs is there", () => {
	it("the scheduling-deploy image carries the bundled reconcile", () => {
		const docker = read("apps/scheduling-deploy/Dockerfile");
		expect(docker).toContain('--filter "@psi/scheduling-tools..."');
		expect(docker).toContain('pnpm --filter "@psi/scheduling-tools" build:reconcile');
		expect(docker).toContain(
			"/repo/tools/scheduling/dist/reconcile-authz.mjs /app/reconcile-authz.mjs",
		);
		const scripts = (
			JSON.parse(read("tools/scheduling/package.json")) as { scripts: Record<string, string> }
		).scripts;
		expect(scripts["build:reconcile"]).toMatch(
			/^esbuild reconcile-authz\/main\.ts --bundle .*--outfile=dist\/reconcile-authz\.mjs$/,
		);
	});

	it("the sync's pods may reach OpenFGA's write port, and OpenFGA admits them, dev's and production's only", () => {
		const egress = read(`${SYNC}/base/networkpolicy.yaml`);
		expect(egress).toMatch(
			/metadata\.name: openfga \}\n\s+podSelector:\n\s+matchLabels: \{ app: openfga \}\n\s+ports:\n\s+- \{ protocol: TCP, port: 8080 \}\n/,
		);
		const admit = read("gitops/services/openfga-access/base/networkpolicy.yaml");
		const write =
			admit
				.split("    - from:")
				.slice(1)
				.find((r) => r.includes("port: 8080 }")) ?? "";
		for (const ns of ["scheduling", "scheduling-backend-prod"])
			expect(write).toMatch(
				new RegExp(
					`metadata\\.name: ${ns} \\}\\n\\s+podSelector:\\n\\s+matchLabels: \\{ app: scheduling-sync \\}`,
				),
			);
	});

	it("a change to the tools rebuilds the image: CI triggers on tools/ and plans the apps whose Dockerfile names them", () => {
		expect(read(".github/workflows/apps.yml")).toMatch(/^ {6}- "tools\/\*\*"$/m);
		expect(read("scripts/affected-apps.mjs")).toContain("(packages|tools)\\/");
	});
});
