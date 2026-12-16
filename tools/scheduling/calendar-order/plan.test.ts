import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { parseOrderSeed, planOrder } from "./plan";

const SEED = parseOrderSeed(
	JSON.parse(
		readFileSync(
			createRequire(import.meta.url).resolve("@psi/scheduling/seed/psizone-calendar-order.json"),
			"utf8",
		),
	),
);

const person = (id: string, displayName: string, active = true) => ({ id, displayName, active });
const room = (id: string, name: string) => ({ id, name });

/** The clinic's team and rooms as live holds them (names without diacritics where live has them so). */
const LIVE_PEOPLE = [
	person("n1", "Neuro 1"),
	person("n2", "Neuro 2"),
	person("td", "Turcu Daniela"),
	person("ta", "Turcu Adrian"),
	person("pi", "Pavel Irina"),
	person("nn", "Nafureanu Nicoleta"),
	person("hn", "Hancu Nicoleta"),
	person("gg", "Gheorghița Georgiana"),
	person("mi", "Mușat Iuliana"),
	person("dc", "Drăgan Cătălina"),
	person("re", "Recepție"),
	person("ap", "Altă persoană", false),
	person("sm", "Sirbu Marica", false),
];
const LIVE_ROOMS = [
	room("c1", "Cabinet 1"),
	room("c2", "Cabinet 2"),
	room("c3", "Cabinet 3"),
	room("c4", "Cabinet 4"),
	room("c5", "Cabinet 5"),
	room("c6", "Cabinet 6"),
	room("cg", "Cabinet grup"),
];

describe("the Psizone order seed", () => {
	it("is the clinic's latest order (10 December), with the Grup calendar it asks for", () => {
		expect(SEED.team).toEqual([
			"Neuro 1",
			"Neuro 2",
			"Turcu Daniela",
			"Turcu Adrian",
			"Pavel Irina",
			"Năfureanu Nicoleta",
			"Hâncu Nicoleta",
			"Grup",
			"Gheorghița Georgiana",
			"Mușat Iuliana",
			"Drăgan Cătălina",
			"Recepție",
			"Altă persoană",
		]);
		expect(SEED.rooms).toEqual([
			"Cabinet 1",
			"Cabinet 2",
			"Cabinet 3",
			"Cabinet 5",
			"Cabinet 6",
			"Cabinet grup",
		]);
		expect(SEED.calendars).toEqual([{ name: "Grup", kind: "practitioner" }]);
	});

	it.each([
		["a name given twice", { ...SEED, team: ["Grup", "grup"] }],
		["no app", { team: [], rooms: [], calendars: [] }],
		[
			"a calendar the order does not name",
			{ ...SEED, calendars: [{ name: "Nimeni", kind: "practitioner" }] },
		],
		["an empty name", { ...SEED, rooms: [" "] }],
	])("refuses %s", (_case, raw) => {
		expect(() => parseOrderSeed(raw)).toThrow();
	});
});

describe("planOrder: the seed against what the store holds", () => {
	it("live's shape: every name found (accents and case aside), Grup to make, the order whole", () => {
		const plan = planOrder(SEED, LIVE_PEOPLE, LIVE_ROOMS, undefined);
		expect(plan.make).toEqual(["Grup"]);
		expect(plan.missing).toEqual([]);
		expect(plan.order.kind).toBe("save");
		if (plan.order.kind !== "save") return;
		expect(plan.order.team).toEqual([
			"n1",
			"n2",
			"td",
			"ta",
			"pi",
			"nn",
			"hn",
			{ make: "Grup" },
			"gg",
			"mi",
			"dc",
			"re",
			"ap",
		]);
		expect(plan.order.rooms).toEqual(["c1", "c2", "c3", "c5", "c6", "cg"]);
	});

	it("Grup already there: nothing to make, its id in its place", () => {
		const plan = planOrder(SEED, [...LIVE_PEOPLE, person("gr", "Grup")], LIVE_ROOMS, undefined);
		expect(plan.make).toEqual([]);
		if (plan.order.kind !== "save") throw new Error("expected a save");
		expect(plan.order.team[7]).toBe("gr");
	});

	it("a name the store does not hold is reported and left out, the rest in order", () => {
		const plan = planOrder(
			SEED,
			LIVE_PEOPLE.filter((p) => p.id !== "n2"),
			LIVE_ROOMS.filter((r) => r.id !== "c6"),
			undefined,
		);
		expect(plan.missing).toEqual(["team: Neuro 2", "rooms: Cabinet 6"]);
		if (plan.order.kind !== "save") throw new Error("expected a save");
		expect(plan.order.team.slice(0, 2)).toEqual(["n1", "td"]);
		expect(plan.order.rooms).toEqual(["c1", "c2", "c3", "c5", "cg"]);
	});

	it("two people of one name: the active one", () => {
		const plan = planOrder(
			SEED,
			[person("old", "Neuro 1", false), ...LIVE_PEOPLE],
			LIVE_ROOMS,
			undefined,
		);
		if (plan.order.kind !== "save") throw new Error("expected a save");
		expect(plan.order.team[0]).toBe("n1");
	});

	it("an empty store: everything missing but Grup, which is made", () => {
		const plan = planOrder(SEED, [], [], undefined);
		expect(plan.make).toEqual(["Grup"]);
		expect(plan.missing).toHaveLength(SEED.team.length - 1 + SEED.rooms.length);
		if (plan.order.kind !== "save") throw new Error("expected a save");
		expect(plan.order.team).toEqual([{ make: "Grup" }]);
		expect(plan.order.rooms).toEqual([]);
	});

	it("an order the clinic already arranged is kept: the seed never overwrites it", () => {
		const plan = planOrder(SEED, LIVE_PEOPLE, LIVE_ROOMS, { revision: 4 });
		expect(plan.order).toEqual({ kind: "keep", revision: 4 });
		// Grup is still made: the column was asked for whatever the order.
		expect(plan.make).toEqual(["Grup"]);
	});
});
