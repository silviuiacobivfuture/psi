import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { staffMemoryFrom } from "./assistant/memory";
import { readEnv } from "./env";

const root = new URL("../../../", import.meta.url);
const read = (p: string): string => readFileSync(new URL(p, root), "utf8");

/** The account database: the URL's host, the CNPG Cluster, its credentials and the console's egress rule agree. */
describe("the console's account database is declared in its own namespace and reachable", () => {
	const secret = read("gitops/services/clinic/base/externalsecret.yaml");
	const db = read("gitops/services/clinic/base/account-db.yaml");
	const policy = read("gitops/services/clinic/base/networkpolicy.yaml");
	const kustomization = read("gitops/services/clinic/base/kustomization.yaml");
	const host = /ACCOUNT_DATABASE_URL: "postgresql:\/\/[^@]+@([^:]+):5432\/(\w+)\?/.exec(secret);

	it("the URL host is the read-write Service of the Cluster rendered beside it, in the same namespace", () => {
		expect(host?.[1]).toBe("account-db-rw");
		expect(db).toMatch(/kind: Cluster\nmetadata:\n {2}name: account-db\n/);
		expect(kustomization).toContain("account-db.yaml");
		expect(kustomization).toMatch(/^namespace: clinic$/m);
	});
	it("the URL names the database CNPG creates, and the owner credentials come from the same OpenBao path", () => {
		expect(host?.[2]).toBe("account");
		expect(db).toContain("database: account");
		expect(db.match(/key: apps\/account\/db, property: (username|password)/g)).toHaveLength(2);
		expect(secret.match(/key: apps\/account\/db, property: (username|password)/g)).toHaveLength(2);
	});
	it("the console may reach the Cluster's pods on 5432", () => {
		expect(policy).toMatch(
			/kubernetes\.io\/metadata\.name: clinic \} \}\n\s+podSelector: \{ matchLabels: \{ cnpg\.io\/cluster: account-db \} \}\n\s+ports: \[\{ port: 5432 \}\]/,
		);
	});
});

/** The console reaches the scheduling service in-cluster: the URL, the Service, and both NetworkPolicies must agree. */
describe("the console's deployment points at scheduling-api, and the two policies agree", () => {
	const deployment = read("gitops/services/clinic/base/deployment.yaml");
	const service = read("gitops/services/scheduling-api/base/service.yaml");
	const apiPolicy = read("gitops/services/scheduling-api/base/networkpolicy.yaml");
	const policy = read("gitops/services/clinic/base/networkpolicy.yaml");
	const apiNamespace = /^namespace: (\S+)/m.exec(
		read("gitops/services/scheduling-api/base/kustomization.yaml"),
	)?.[1];
	const serviceName = /kind: Service\nmetadata:\n {2}name: (\S+)/.exec(service)?.[1];
	const targetPort = /targetPort: (\d+)/.exec(service)?.[1];
	const url = /name: SCHEDULING_API_URL, value: "([^"]+)"/.exec(deployment)?.[1];

	it("SCHEDULING_API_URL is the in-cluster Service of scheduling-api", () => {
		expect(apiNamespace).toBe("scheduling-api");
		expect(url).toBe(`http://${serviceName}.${apiNamespace}.svc`);
	});
	it("the URL is one the console accepts at boot", () => {
		expect(
			readEnv({ NODE_ENV: "production", SCHEDULING_API_URL: url, SESSION_SECRET: "s".repeat(40) })
				.schedulingApi,
		).toBe(url);
	});
	it("the console may call that namespace and pod on the pod port; the service admits the console's namespace and pod on it", () => {
		expect(policy).toMatch(
			new RegExp(
				`kubernetes.io/metadata.name: ${apiNamespace} \\} \\}\\n\\s+podSelector: \\{ matchLabels: \\{ app: ${serviceName} \\} \\}\\n\\s+ports: \\[\\{ port: ${targetPort} \\}\\]`,
			),
		);
		expect(apiPolicy).toMatch(
			/kubernetes\.io\/metadata\.name: clinic \}\n\s+podSelector:\n\s+matchLabels: \{ app: clinic \}/,
		);
		expect(apiPolicy).toContain(`port: ${targetPort}`);
	});
	it("the console's origin, its ingress host and the service's CORS origin are the same dev host", () => {
		const ingress = read("gitops/services/clinic/base/ingress.yaml");
		expect(deployment).toContain('name: CLINIC_ORIGIN, value: "https://programari-dev.psizone.ro"');
		expect(ingress.match(/programari-dev\.psizone\.ro/g)).toHaveLength(2);
		expect(read("gitops/services/scheduling-api/base/deployment.yaml")).toContain(
			'name: CORS_ORIGINS, value: "https://programari-dev.psizone.ro"',
		);
		expect(
			read("estate/seb-components/authentik-platform/clients/blueprints-clinic.yaml"),
		).toContain("url: https://programari-dev.psizone.ro/auth/callback");
	});
	it("production refuses the fake clinic and the development sign-in, and a missing service URL or session secret, by name", () => {
		expect(deployment).toContain("NODE_ENV");
		expect(() => readEnv({ NODE_ENV: "production", CLINIC_FAKE_PORT: "1" })).toThrow(
			/CLINIC_FAKE_PORT/,
		);
		expect(() => readEnv({ NODE_ENV: "production", SESSION_SECRET: "s".repeat(40) })).toThrow(
			/SCHEDULING_API_URL/,
		);
		expect(() => readEnv({ NODE_ENV: "production", SCHEDULING_API_URL: url })).toThrow(
			/SESSION_SECRET/,
		);
	});
});

/**
 * The staff assistant answers only with a model key, a memory key and a memory store; without the key it opens and
 * says it is unavailable, which is exactly how it stayed silent while the public guide answered. So the deployment
 * supplies all three, from OpenBao per key, checked by assert-secrets, and on a volume that outlives a pod.
 */
describe("the console's deployment gives the staff assistant its model key and its sealed memory", () => {
	const secret = read("gitops/services/clinic/base/externalsecret.yaml");
	const deployment = read("gitops/services/clinic/base/deployment.yaml");
	const kustomization = read("gitops/services/clinic/base/kustomization.yaml");
	const prod = read("gitops/services/clinic/overlays/prod/kustomization.yaml");
	const declaration = read("apps/clinic/seb.app.yaml");
	const url = /name: STAFF_MEMORY_URL, value: "([^"]+)"/.exec(deployment)?.[1];
	const dataKeys = [
		...secret.matchAll(/- secretKey: (\w+)\n\s+remoteRef: \{ key: ([^,]+), property: (\w+) \}/g),
	];

	it("both keys come from OpenBao per key: the estate's OpenRouter key and the console's own memory key", () => {
		expect(secret).toContain('OPENROUTER_API_KEY: "{{ .openrouter_key }}"');
		expect(secret).toContain('STAFF_MEMORY_KEY: "{{ .staff_memory_key }}"');
		expect(dataKeys.map((m) => [m[1], m[2], m[3]])).toEqual(
			expect.arrayContaining([
				["openrouter_key", "apps/psizone-web/env", "OPENROUTER_API_KEY"],
				["staff_memory_key", "apps/clinic/env", "STAFF_MEMORY_KEY"],
			]),
		);
		expect(secret).not.toMatch(/^\s+dataFrom:/m);
	});
	it("assert-secrets refuses to start without either, by name; the memory key must be 64 hex characters", () => {
		expect(deployment).toContain('echo "MISSING REQUIRED SECRET: OPENROUTER_API_KEY"');
		expect(deployment).toContain(
			'echo "MISSING REQUIRED SECRET: STAFF_MEMORY_KEY (64 hex characters)"',
		);
	});
	it("the memory is a file on a mounted claim declared beside the deployment, never the read-only root", () => {
		const path = /^file:(\/.+)\/[^/]+\.db$/.exec(url ?? "")?.[1];
		expect(path).toBeDefined();
		const mount = new RegExp(`- \\{ name: (\\S+), mountPath: ${path} \\}`).exec(deployment)?.[1];
		expect(mount).toBeDefined();
		const claim = new RegExp(
			`- name: ${mount}\\n\\s+persistentVolumeClaim: \\{ claimName: (\\S+) \\}`,
		).exec(deployment)?.[1];
		expect(claim).toBe("clinic-assistant-memory");
		expect(read("gitops/services/clinic/base/assistant-memory-pvc.yaml")).toMatch(
			/kind: PersistentVolumeClaim\nmetadata:\n {2}name: clinic-assistant-memory\n/,
		);
		expect(kustomization).toContain("assistant-memory-pvc.yaml");
	});
	it("what the deployment supplies is what the assistant accepts in production: memory on, at that file", () => {
		const memory = staffMemoryFrom({
			NODE_ENV: "production",
			OPENROUTER_API_KEY: "k",
			STAFF_MEMORY_KEY: "a".repeat(64),
			STAFF_MEMORY_URL: url,
		});
		expect(memory?.url).toBe(url);
		expect(memory?.root.length).toBe(32);
	});
	it("production seals with its own memory key, never dev's: the overlay repoints that entry and only that one", () => {
		const index = dataKeys.findIndex((m) => m[1] === "staff_memory_key");
		expect(index).toBeGreaterThanOrEqual(0);
		expect(prod).toContain(
			`{ op: replace, path: /spec/data/${index}/remoteRef/key, value: apps/clinic-prod/env }`,
		);
		const openrouter = dataKeys.findIndex((m) => m[1] === "openrouter_key");
		expect(prod).not.toContain(`/spec/data/${openrouter}/remoteRef`);
	});
	it("the declaration lists both keys as required and checked, so the doctor sees a missing one", () => {
		for (const key of ["OPENROUTER_API_KEY", "STAFF_MEMORY_KEY"]) {
			expect(declaration.match(new RegExp(`- ${key}\\n`, "g"))?.length).toBe(3);
		}
	});
});
