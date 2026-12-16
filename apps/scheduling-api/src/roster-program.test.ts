import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Populated } from "./testing/populate";
import type { Reply } from "./testing/world";
import { worldFactories } from "./testing/worlds";

/**
 * Pontaj shows the hours Program gives a day nobody set in the roster (handlers/roster-program.ts).
 *
 *   RP1  weekly rules, nothing set by hand    → a work day per ruled weekday, first start to last end; no weekend
 *   RP2  a day set by hand (CO, free, hours)  → the hand-set day, never Program's
 *   RP3  a period schedule                    → on its dates its hours replace the weekly ones
 *   RP4  one-off days                         → a closed day is absent; an extra open day appears
 *   RP5  a person who is not a practitioner   → nothing derived
 *   RP6  nothing is written                   → a change of Program shows at once; the stored roster is unchanged
 *   RP7  own reach                            → a therapist with own reach sees only their own derived days
 */
const A = "/v1/apps/psizone";
const factories = await worldFactories();
let w: Populated;

type Day = {
	personId: string;
	date: string;
	kind: string;
	start?: number;
	end?: number;
};
const as = (
	who: string,
	method: string,
	path: string,
	body?: unknown,
): Promise<Reply> => w.call(who, method, `${A}${path}`, body);
const rule = (
	weekday: number,
	start: number,
	end: number,
	extra: Record<string, unknown> = {},
) => ({
	weekday,
	start,
	end,
	modes: ["onsite", "online"],
	...extra,
});
const setRules = async (person: string, rules: unknown[]) => {
	const r = await as("olga", "PUT", `/people/${person}/availability/rules`, {
		rules,
	});
	expect(r.status, JSON.stringify(r.json)).toBe(200);
};
const roster = async (
	who: string,
	from: string,
	to: string,
): Promise<Day[]> => {
	const r = await as(who, "GET", `/roster?from=${from}&to=${to}`);
	expect(r.status, JSON.stringify(r.json)).toBe(200);
	return r.json.items as Day[];
};
const of = (days: Day[], person: string) =>
	days
		.filter((d) => d.personId === person)
		.map((d) => [d.date, d.kind, d.start, d.end] as const);

// 2027-02-01 is a Monday.
const MON = "2027-02-01";
const SUN = "2027-02-07";
// Mon/Wed 11:00-19:00, Tue/Thu/Fri 08:30-16:00 split by a break: the day is 08:30-16:00.
const WEEK = [
	rule(1, 660, 1140),
	rule(2, 510, 720),
	rule(2, 780, 960),
	rule(3, 660, 1140),
	rule(4, 510, 960),
	rule(5, 510, 960),
];

describe.each(
	factories,
)("Pontaj from Program, on the $name store", (factory) => {
	beforeAll(async () => {
		w = await factory.create();
		await setRules(w.ids.dora, WEEK);
		await setRules(w.ids.elena, [rule(1, 540, 1020)]);
	});
	afterAll(() => factory.cleanup());

	it("RP1 shows the weekly hours as work days, and nothing on the weekend", async () => {
		expect(of(await roster("olga", MON, SUN), w.ids.dora)).toEqual([
			["2027-02-01", "work", 660, 1140],
			["2027-02-02", "work", 510, 960],
			["2027-02-03", "work", 660, 1140],
			["2027-02-04", "work", 510, 960],
			["2027-02-05", "work", 510, 960],
		]);
	});

	it("RP2 keeps every day set by hand: CO, free and other hours", async () => {
		await as("olga", "PUT", `/roster/${w.ids.dora}/2027-02-08`, {
			kind: "leave_co",
		});
		await as("olga", "PUT", `/roster/${w.ids.dora}/2027-02-09`, {
			kind: "free",
		});
		await as("olga", "PUT", `/roster/${w.ids.dora}/2027-02-10`, {
			kind: "work",
			start: 600,
			end: 700,
		});
		expect(
			of(await roster("olga", "2027-02-08", "2027-02-11"), w.ids.dora),
		).toEqual([
			["2027-02-08", "leave_co", undefined, undefined],
			["2027-02-09", "free", undefined, undefined],
			["2027-02-10", "work", 600, 700],
			["2027-02-11", "work", 510, 960],
		]);
	});

	it("RP3 lets a period schedule replace the weekly hours on its dates only", async () => {
		await setRules(w.ids.dora, [
			...WEEK,
			rule(1, 480, 600, {
				override: true,
				validFrom: "2027-02-15",
				validUntil: "2027-02-21",
			}),
		]);
		const days = of(
			await roster("olga", "2027-02-15", "2027-02-23"),
			w.ids.dora,
		);
		expect(days.filter(([d]) => d <= "2027-02-21")).toEqual([
			["2027-02-15", "work", 480, 600],
		]);
		expect(days.filter(([d]) => d === "2027-02-22")).toEqual([
			["2027-02-22", "work", 660, 1140],
		]);
		await setRules(w.ids.dora, WEEK);
	});

	it("RP4 leaves out a closed one-off day and adds an open one", async () => {
		const add = (entry: unknown) =>
			as("olga", "POST", "/availability/one-offs", {
				personIds: [w.ids.dora],
				entry,
			});
		expect((await add({ from: "2027-03-01", kind: "closed" })).status).toBe(
			200,
		);
		expect(
			(await add({ from: "2027-03-06", kind: "open", start: 600, end: 720 }))
				.status,
		).toBe(200);
		const days = of(
			await roster("olga", "2027-03-01", "2027-03-07"),
			w.ids.dora,
		);
		expect(days.map(([d]) => d)).not.toContain("2027-03-01");
		expect(days.find(([d]) => d === "2027-03-06")).toEqual([
			"2027-03-06",
			"work",
			600,
			720,
		]);
	});

	it("RP5 derives nothing for a person who is not a practitioner", async () => {
		expect(of(await roster("olga", MON, SUN), w.ids.mara)).toEqual([]);
	});

	it("RP6 writes nothing: a new Program shows at once and the stored roster is unchanged", async () => {
		const stored = await w.store.c.roster.list("psizone");
		await setRules(w.ids.elena, [rule(2, 600, 660)]);
		expect(of(await roster("olga", MON, SUN), w.ids.elena)).toEqual([
			["2027-02-02", "work", 600, 660],
		]);
		expect(await w.store.c.roster.list("psizone")).toEqual(stored);
	});

	it("RP7 shows a therapist with own reach only their own derived days", async () => {
		const days = await roster("dora", MON, SUN);
		expect(of(days, w.ids.dora).length).toBeGreaterThan(0);
		expect(new Set(days.map((d) => d.personId))).toEqual(new Set([w.ids.dora]));
	});
});
