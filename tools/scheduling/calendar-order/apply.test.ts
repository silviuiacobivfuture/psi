import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createWorld, type Populated } from "@psi/scheduling-api/testing-populate";
import { beforeEach, describe, expect, it } from "vitest";
import { applyOrder, ORDER_ACTOR } from "./apply";
import { parseOrderSeed } from "./plan";

/**
 * Applying the clinic's calendar order to the store (the seed the clinic's latest order is put in with, on dev and,
 * after promotion, on live): the Grup calendar made once, the order saved once, journaled as the service journals a
 * save; a dry run writes nothing, a second run writes nothing, an order the clinic arranged is never overwritten.
 */
const CLINIC = parseOrderSeed(
	JSON.parse(
		readFileSync(
			createRequire(import.meta.url).resolve("@psi/scheduling/seed/psizone-calendar-order.json"),
			"utf8",
		),
	),
);
/** The clinic's order with a calendar the store lacks ("Grup"): the case that makes one. */
const SEED = parseOrderSeed({
	...CLINIC,
	team: CLINIC.team.map((t) => (t === "GRUP / HEMY" ? "Grup" : t)),
	calendars: [{ name: "Grup", kind: "practitioner" }],
});
const A = "/v1/apps/psizone";
let w: Populated;
beforeEach(async () => {
	w = await createWorld();
	for (const displayName of ["Neuro 1", "Turcu Daniela", "Hancu Nicoleta"])
		expect(
			(await w.call("olga", "POST", `${A}/people`, { displayName, kind: "practitioner" })).status,
		).toBe(200);
	for (const name of ["Cabinet 2", "Cabinet 1"])
		expect((await w.call("olga", "POST", `${A}/rooms`, { name, kind: "therapy" })).status).toBe(
			200,
		);
});
const run = (dryRun = false) =>
	applyOrder({ store: w.store, seed: SEED, dryRun, now: 1_800_000_000_000 });
const stored = async () => (await w.call("olga", "GET", `${A}/calendar-order`)).json;
const idOf = async (path: string, name: string): Promise<string> => {
	const items = (await w.call("olga", "GET", `${A}/${path}`)).json.items;
	if (!Array.isArray(items)) throw new Error(`no ${path}`);
	for (const x of items)
		if (
			typeof x === "object" &&
			x !== null &&
			"id" in x &&
			(("displayName" in x && x.displayName === name) || ("name" in x && x.name === name))
		)
			return String(x.id);
	throw new Error(`no ${name}`);
};

describe("applyOrder", () => {
	it("a dry run reports what it would do and writes nothing", async () => {
		const before = await w.fingerprint();
		const report = await run(true);
		expect(report.plan.make).toEqual(["Grup"]);
		expect(report.plan.missing).toContain("team: Neuro 2");
		expect(report.saved).toBeNull();
		expect(await w.fingerprint()).toBe(before);
	});

	it("makes Grup a calendar, saves the order by the store's ids, and journals it", async () => {
		const report = await run();
		const grup = await idOf("people", "Grup");
		expect(report.made).toEqual({ Grup: grup });
		expect(report.saved).toBe(1);
		const doc = await stored();
		expect(doc).toMatchObject({ revision: 1, updatedBy: ORDER_ACTOR });
		expect(doc.order).toEqual({
			team: [
				await idOf("people", "Neuro 1"),
				await idOf("people", "Turcu Daniela"),
				await idOf("people", "Hancu Nicoleta"),
				grup,
			],
			rooms: [await idOf("rooms", "Cabinet 1"), await idOf("rooms", "Cabinet 2")],
		});
		const listed = JSON.stringify((await w.call("olga", "GET", `${A}/people`)).json);
		expect(listed).toMatch(
			new RegExp(`"id":"${grup}"[^}]*"displayName":"Grup","kind":"practitioner"[^}]*"active":true`),
		);
		const journal = JSON.stringify((await w.call("olga", "GET", `${A}/audit?limit=200`)).json);
		expect(journal).toContain('"calendar.order"');
	});

	it("a second run writes nothing", async () => {
		await run();
		const before = await w.fingerprint();
		const again = await run();
		expect(again.made).toEqual({});
		expect(again.saved).toBeNull();
		expect(again.plan.order).toEqual({ kind: "keep", revision: 1 });
		expect(await w.fingerprint()).toBe(before);
	});

	it("an order the clinic arranged is kept; only the missing Grup calendar is made", async () => {
		const mine = { team: [await idOf("people", "Turcu Daniela")], rooms: [] };
		expect(
			(await w.call("rita", "PUT", `${A}/calendar-order`, { revision: 0, order: mine })).status,
		).toBe(200);
		const report = await run();
		expect(report.saved).toBeNull();
		expect(Object.keys(report.made)).toEqual(["Grup"]);
		expect((await stored()).order).toEqual(mine);
	});
});
