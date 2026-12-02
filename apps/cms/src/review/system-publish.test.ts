import type { PayloadRequest } from "payload";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { offeringReview } from "../collections/offerings";
import { REVIEW_ACTION, reviewGate, SYSTEM_PUBLISH } from "./gate";

/**
 * The price-list import publishes with no person behind it (import/offers.ts). The review gate as
 * Payload runs it, over an in-memory Local API: with SYSTEM_PUBLISH it publishes a complete
 * offering; without it, nobody signed in may publish; and the flag never lets an incomplete one
 * through. Nothing is written by the gate in any case.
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
	vi.stubEnv("AUTHZ_ADAPTER", "interim");
	vi.stubEnv("CMS_ROLE_ASSIGNMENTS", "silviu@psi.test=cms:admin");
});

type Doc = Record<string, unknown>;

const offering = (patch: Doc = {}): Doc => ({
	title: "Logopedie",
	priceNote: "pe ședință",
	brand: "psizone",
	slug: "logopedie",
	kind: "service",
	price: { mode: "fixed", amount: 130, currency: "RON" },
	sortOrder: 10,
	demo: false,
	_status: "published",
	...patch,
});

function run(opts: { data: Doc; context: Doc; live?: boolean }) {
	const writes: unknown[] = [];
	const payload = {
		async findByID() {
			// The stored row's latest draft, when there is one.
			return opts.live === true ? { ...offering(), id: 7, title: { ro: "Logopedie" } } : null;
		},
		async count() {
			return { totalDocs: opts.live === true ? 1 : 0 };
		},
		async find() {
			return { docs: [] };
		},
		async create(a: unknown) {
			writes.push(a);
			return {};
		},
		async update(a: unknown) {
			writes.push(a);
			return {};
		},
	};
	const req = {
		payload,
		user: null,
		locale: "ro",
		fallbackLocale: null,
		i18n: { language: "ro" },
		t: (k: string) => k,
		context: opts.context,
		query: {},
	};
	// The gate reads only these parts of the request; the rest of PayloadRequest is never touched.
	const call = reviewGate(offeringReview)({
		collection: {} as never,
		context: {},
		data: opts.data,
		originalDoc: opts.live === true ? { id: 7, _status: "published" } : undefined,
		operation: opts.live === true ? "update" : "create",
		req: req as unknown as PayloadRequest,
	});
	return { call, writes };
}

describe("publishing an offering from the price-list import", () => {
	it("publishes a complete offering with SYSTEM_PUBLISH, starting its workflow; nothing written", async () => {
		const { call, writes } = run({ data: offering(), context: { [SYSTEM_PUBLISH]: true } });
		const out = await call;
		expect(out._status).toBe("published");
		expect(out.workflow).toEqual({ stage: "draft" });
		expect(out.authorUser).toBeUndefined();
		expect(writes).toEqual([]);
	});

	it("without it, nobody signed in may publish", async () => {
		const { call, writes } = run({ data: offering(), context: {} });
		await expect(call).rejects.toMatchObject({ name: "Forbidden" });
		expect(writes).toEqual([]);
	});

	it("a context flag with another value is not the flag", async () => {
		const { call } = run({ data: offering(), context: { [SYSTEM_PUBLISH]: "true" } });
		await expect(call).rejects.toMatchObject({ name: "Forbidden" });
	});

	it.each([
		["no amount", { price: { mode: "fixed", currency: "RON" } }],
		["a range upside down", { price: { mode: "range", from: 300, to: 100, currency: "RON" } }],
	])("never publishes an incomplete offering (%s), even with the flag", async (_why, patch) => {
		const { call, writes } = run({ data: offering(patch), context: { [SYSTEM_PUBLISH]: true } });
		await expect(call).rejects.toMatchObject({ status: 400 });
		expect(writes).toEqual([]);
	});

	it("withdraws a live offering with the flag; without it, an anonymous withdrawal is refused", async () => {
		const ok = run({
			data: offering({ _status: "draft" }),
			context: { [SYSTEM_PUBLISH]: true },
			live: true,
		});
		expect((await ok.call)._status).toBe("draft");
		const refused = run({ data: offering({ _status: "draft" }), context: {}, live: true });
		await expect(refused.call).rejects.toMatchObject({ name: "Forbidden" });
	});

	it("the review endpoints' own flag still works as before", async () => {
		const { call } = run({ data: offering(), context: { [REVIEW_ACTION]: true } });
		expect((await call)._status).toBe("published");
	});
});
