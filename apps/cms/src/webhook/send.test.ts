import { SIGNATURE_HEADER } from "@psi/cms-client";
import type { PayloadRequest } from "payload";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { afterCommit, announce } from "./send";

/**
 * A publication is announced to the sites only once the save has committed (1 Dec 2026: a just
 * published article stayed off the blog for minutes because the blog re-read the CMS inside the
 * save's transaction and saw it unpublished), and the save never waits for the sites.
 */
beforeAll(() => {
	vi.stubEnv("PAYLOAD_SECRET", "x".repeat(32));
	vi.stubEnv("DATABASE_URI", "postgresql://u:p@db:5432/cms");
	vi.stubEnv("SERVER_URL", "https://cms.psi.test");
	vi.stubEnv("OIDC_ISSUER", "https://auth.psi.test/application/o/cms/");
	vi.stubEnv("OIDC_CLIENT_ID", "c");
	vi.stubEnv("OIDC_CLIENT_SECRET", "d");
	vi.stubEnv("BREAKGLASS_EMAIL", "ops@psi.test");
	vi.stubEnv("BREAKGLASS_PASSWORD", "y".repeat(16));
	vi.stubEnv("CMS_REVALIDATE_SECRET", "s".repeat(32));
	vi.stubEnv("SITE_WEBHOOK_URLS", "http://blog.test,http://site.test");
});

afterEach(() => {
	vi.unstubAllGlobals();
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function request(transactionID: string | undefined) {
	const warnings: unknown[] = [];
	const req = {
		transactionID,
		payload: { logger: { warn: (...a: unknown[]) => warnings.push(a) } },
	};
	// The announcement reads only these parts of the request.
	return { req: req as unknown as PayloadRequest, warnings };
}

function sites() {
	const calls: Array<{ url: string; body: string; signed: boolean; at: number }> = [];
	vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
		calls.push({
			url,
			body: String(init.body),
			signed: new Headers(init.headers).get(SIGNATURE_HEADER) !== null,
			at: Date.now(),
		});
		return new Response(null, { status: 204 });
	});
	return calls;
}

describe("afterCommit", () => {
	it("resolves at once for a request outside a transaction", async () => {
		const t = Date.now();
		await afterCommit({ transactionID: undefined }, 1000);
		expect(Date.now() - t).toBeLessThan(50);
	});

	it("waits until Payload ends the transaction (deletes its id)", async () => {
		const req: { transactionID?: string } = { transactionID: "tx" };
		setTimeout(() => {
			delete req.transactionID;
		}, 120);
		const t = Date.now();
		await afterCommit(req, 2000, 10);
		expect(Date.now() - t).toBeGreaterThanOrEqual(110);
		expect(Date.now() - t).toBeLessThan(1000);
	});

	it("gives up after the cap, so a stuck transaction never silences the sites forever", async () => {
		const t = Date.now();
		await afterCommit({ transactionID: "stuck" }, 80, 10);
		expect(Date.now() - t).toBeGreaterThanOrEqual(75);
	});
});

describe("announce", () => {
	const event = {
		kind: "articles" as const,
		event: "publish" as const,
		id: "468",
		slug: "un-articol",
		brand: "psizone",
		sentAt: "2026-12-01T00:00:00.000Z",
	};

	it("returns at once and sends nothing while the save is still open", async () => {
		const calls = sites();
		const { req } = request("tx");
		announce(req, event);
		await wait(60);
		expect(calls).toEqual([]);
	});

	it("sends to every site, signed, once the save has committed, with a fresh sentAt", async () => {
		const calls = sites();
		const { req } = request("tx");
		announce(req, event);
		await wait(40);
		const committedAt = Date.now();
		req.transactionID = undefined;
		await wait(120);
		expect(calls.map((c) => c.url)).toEqual([
			"http://blog.test/__cms/revalidate",
			"http://site.test/__cms/revalidate",
		]);
		for (const c of calls) {
			expect(c.signed).toBe(true);
			expect(c.at).toBeGreaterThanOrEqual(committedAt);
			const body = JSON.parse(c.body);
			expect(body).toMatchObject({ kind: "articles", event: "publish", id: "468" });
			expect(Date.parse(body.sentAt)).toBeGreaterThanOrEqual(committedAt - 5);
		}
	});

	it("a site that does not answer is logged, never thrown into the save", async () => {
		vi.stubGlobal("fetch", async () => {
			throw new Error("down");
		});
		const { req, warnings } = request(undefined);
		expect(() => announce(req, event)).not.toThrow();
		await wait(60);
		expect(warnings).toHaveLength(2);
	});
});
