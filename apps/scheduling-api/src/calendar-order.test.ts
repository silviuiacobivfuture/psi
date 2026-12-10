import { CALENDAR_ORDER_MAX } from "@psi/scheduling-sdk/contract";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Populated } from "./testing/populate";
import type { Reply } from "./testing/world";
import { worldFactories } from "./testing/worlds";

const factories = await worldFactories();
const err = (r: Reply): { code: string; detail?: Record<string, unknown> } =>
	r.json.error as { code: string; detail?: Record<string, unknown> };

/**
 * The calendar's column order (INBUNATATI-5, INBUNATATI-7): one document per app, the same for everybody who sees the
 * calendar. Read by whoever sees a calendar; saved only by who may edit the calendars app-wide (owner, administrator,
 * reception), whole, from the revision it was arranged from. Every refusal is its own case and writes nothing.
 */
describe.each(factories)("the calendar's column order, on the $name store", (factory) => {
	let w: Populated;
	const as = (who: string | null, method: string, body?: unknown, app = "psizone") =>
		w.call(who, method, `/v1/apps/${app}/calendar-order`, body);
	beforeAll(async () => {
		w = await factory.create();
	});
	afterAll(async () => {
		await factory.cleanup();
	});
	async function refused(run: () => Promise<Reply>, status: number, code?: string): Promise<Reply> {
		const before = await w.fingerprint();
		const reply = await run();
		expect(reply.status, JSON.stringify(reply.json)).toBe(status);
		if (code !== undefined) expect(err(reply).code).toBe(code);
		expect(await w.fingerprint(), "a refusal wrote something").toBe(before);
		return reply;
	}
	const current = async (): Promise<number> => (await as("olga", "GET")).json.revision as number;

	it("an app nobody arranged answers revision 0 and no order", async () => {
		expect((await as("olga", "GET")).json).toEqual({ revision: 0 });
	});

	it("reception saves an order from revision 0; it reads back exactly, with who saved it", async () => {
		const order = { team: [w.ids.elena, w.ids.dora, w.ids.mara], rooms: [w.ids.room] };
		const saved = await as("rita", "PUT", { revision: 0, order });
		expect(saved.status, JSON.stringify(saved.json)).toBe(200);
		expect(saved.json).toMatchObject({ revision: 1, updatedBy: "rita", order });
		expect((await as("olga", "GET")).json).toMatchObject({ revision: 1, updatedBy: "rita", order });
	});

	it("everybody who sees a calendar reads the same order: a therapist, a coordinator", async () => {
		const owner = (await as("olga", "GET")).json;
		for (const who of ["dora", "cora"]) {
			const read = await as(who, "GET");
			expect(read.status, who).toBe(200);
			expect(read.json).toEqual(owner);
		}
	});

	it("an empty order and a removed column are accepted: both are just names the calendar passes over", async () => {
		const empty = await as("olga", "PUT", {
			revision: await current(),
			order: { team: [], rooms: [] },
		});
		expect(empty.status, JSON.stringify(empty.json)).toBe(200);
		const gone = await as("olga", "PUT", {
			revision: await current(),
			order: { team: ["someonewholeft01", w.ids.dora], rooms: [] },
		});
		expect(gone.status, JSON.stringify(gone.json)).toBe(200);
		expect(gone.json.order).toEqual({ team: ["someonewholeft01", w.ids.dora], rooms: [] });
	});

	it("a long order (the most it takes) is saved; one more is refused", async () => {
		const many = Array.from(
			{ length: CALENDAR_ORDER_MAX },
			(_, i) => `col${String(i).padStart(4, "0")}`,
		);
		const ok = await as("olga", "PUT", {
			revision: await current(),
			order: { team: many, rooms: [] },
		});
		expect(ok.status, JSON.stringify(ok.json)).toBe(200);
		await refused(
			async () =>
				as("olga", "PUT", {
					revision: await current(),
					order: { team: [...many, "onetoomany"], rooms: [] },
				}),
			400,
			"invalid",
		);
	});

	it("a therapist may not save it (they see the order, never change it)", async () => {
		await refused(
			async () =>
				as("dora", "PUT", { revision: await current(), order: { team: [w.ids.dora], rooms: [] } }),
			403,
		);
	});

	it("a coordinator, an accountant and a volunteer may not save it either", async () => {
		for (const who of ["cora", "ana", "vera"])
			await refused(
				async () => as(who, "PUT", { revision: await current(), order: { team: [], rooms: [] } }),
				403,
			);
	});

	it("no sign-in: refused, nothing written", async () => {
		await refused(() => as(null, "GET"), 401);
		await refused(
			async () => as(null, "PUT", { revision: 0, order: { team: [], rooms: [] } }),
			401,
		);
	});

	it("an arrangement from an old revision is refused as stale, naming the stored one", async () => {
		const stored = await current();
		const reply = await refused(
			() => as("rita", "PUT", { revision: stored - 1, order: { team: [], rooms: [] } }),
			409,
			"conflict",
		);
		expect(err(reply).detail).toMatchObject({ reason: "stale", revision: stored });
	});

	it("a column named twice is refused", async () => {
		await refused(
			async () =>
				as("olga", "PUT", {
					revision: await current(),
					order: { team: [w.ids.dora, w.ids.dora], rooms: [] },
				}),
			400,
			"invalid",
		);
	});

	it("a malformed id, a missing list, a negative revision are each refused", async () => {
		for (const body of [
			{ revision: 1, order: { team: ["no spaces allowed"], rooms: [] } },
			{ revision: 1, order: { team: [] } },
			{ revision: -1, order: { team: [], rooms: [] } },
			{ order: { team: [], rooms: [] } },
		])
			await refused(() => as("olga", "PUT", body), 400, "invalid");
	});
});
