import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type SdkConsole, startSdkConsole } from "./sdk-harness";

/**
 * The rooms table over the real service (INBUNATATI-10): every active room, therapy and neuro, in ONE header, each
 * visit in the column of the room it is held in — whoever's calendar it is on. Named cases:
 *
 * - the clinic's shape (four visits on two people's calendars, all in one room): all four under that room;
 * - a room with no visit that day: its column is there, empty;
 * - a visit with no room: on no room's column, and the day still draws the table;
 * - an empty day: the empty state, as on the team's table;
 * - a therapist who sees only their own calendar: only their own visits, in their rooms' columns;
 * - the old addresses (therapy, neuro, all): the same table, never an empty screen;
 * - the week of one room: that room's visits, its chips keeping the rooms table;
 * - a free slot of a room's column: the editor opens with that room.
 */
const A = "/v1/apps/psizone";
const HOUR = 3_600_000;
/** 2026-12-11, 08:20 in Bucharest. */
const FRIDAY = Date.UTC(2026, 11, 11, 6, 20);
const DAY = "2026-12-11";
let k: SdkConsole;
const rooms: Record<string, string> = {};
const visits: Record<string, string> = {};

/** The visit ids drawn under each column of the page, by the column's id. */
function columnsOf(html: string): Map<string, string[]> {
	const out = new Map<string, string[]>();
	const parts = html.split('class="cal__col" data-col="').slice(1);
	for (const part of parts) {
		const id = part.slice(0, part.indexOf('"'));
		const ids = [...part.matchAll(/&amp;appt=([^"&]+)"/g)].map((m) => m[1] ?? "");
		out.set(id, ids);
	}
	return out;
}

/** The column heads in the order the page draws them. */
const headsOf = (html: string): string[] =>
	[...html.matchAll(/class="cal__colname"><span>([^<]+)<\/span>/g)].map((m) => m[1] ?? "");

beforeAll(async () => {
	k = await startSdkConsole();
	const w = k.api.world;
	const room = async (name: string, kind: string): Promise<string> => {
		const made = await w.call("olga", "POST", `${A}/rooms`, { name, kind });
		expect(made.status, JSON.stringify(made.json)).toBe(200);
		return String(made.json.id);
	};
	rooms.c1 = await room("Cabinet 1", "therapy");
	rooms.c2 = await room("Cabinet 2", "therapy");
	rooms.neuro = await room("Cabinet neuro", "neuro");
	const visit = async (
		key: string,
		practitionerId: string,
		start: number,
		roomId?: string,
	): Promise<void> => {
		const made = await w.call("olga", "POST", `${A}/appointments`, {
			practitionerId,
			clientId: w.ids.c1,
			start,
			end: start + (40 * HOUR) / 60,
			...(roomId === undefined ? {} : { roomId }),
		});
		expect(made.status, JSON.stringify(made.json)).toBe(200);
		visits[key] = String(made.json.id);
	};
	// The clinic's Friday: Cabinet 1 holds four visits, on two people's calendars.
	await visit("c1a", w.ids.dora, FRIDAY, rooms.c1);
	await visit("c1b", w.ids.elena, FRIDAY + 2 * HOUR, rooms.c1);
	await visit("c1c", w.ids.elena, FRIDAY + 3 * HOUR, rooms.c1);
	await visit("c1d", w.ids.dora, FRIDAY + 4 * HOUR, rooms.c1);
	await visit("neuro", w.ids.dora, FRIDAY + HOUR, rooms.neuro);
	await visit("roomless", w.ids.elena, FRIDAY + 5 * HOUR);
});
afterAll(() => k.close());

describe("the rooms table", () => {
	it("the clinic's Friday: the four visits of Cabinet 1 under Cabinet 1, never 'Nicio programare'", async () => {
		const html = await (
			await (await k.as("olga")).get(`/calendar?view=day&date=${DAY}&cat=rooms`)
		).text();
		expect(html).not.toContain("Nicio programare");
		const cols = columnsOf(html);
		expect(cols.get(rooms.c1 ?? "")?.sort()).toEqual(
			[visits.c1a, visits.c1b, visits.c1c, visits.c1d].sort(),
		);
	});

	it("therapy and neuro rooms share one header; a room with no visit is an empty column", async () => {
		const html = await (
			await (await k.as("olga")).get(`/calendar?view=day&date=${DAY}&cat=rooms`)
		).text();
		const cols = columnsOf(html);
		expect(cols.get(rooms.neuro ?? "")).toEqual([visits.neuro]);
		expect(cols.get(rooms.c2 ?? "")).toEqual([]);
		expect(headsOf(html)).toEqual(
			expect.arrayContaining(["Cabinet 1", "Cabinet 2", "Cabinet neuro"]),
		);
		// No person is a column of the rooms table.
		expect(headsOf(html)).not.toContain("Dora Test");
	});

	it("a visit with no room is on no room's column", async () => {
		const html = await (
			await (await k.as("olga")).get(`/calendar?view=day&date=${DAY}&cat=rooms`)
		).text();
		const drawn = [...columnsOf(html).values()].flat();
		expect(drawn).not.toContain(visits.roomless);
		expect(drawn).toHaveLength(5);
	});

	it("an empty day: says so, like the team's, and draws no visit", async () => {
		const html = await (
			await (await k.as("olga")).get("/calendar?view=day&date=2026-12-14&cat=rooms")
		).text();
		expect(html).toContain("Nicio programare");
		expect([...columnsOf(html).values()].flat()).toEqual([]);
	});

	it("a therapist sees only their own visits, in their rooms' columns", async () => {
		const html = await (
			await (await k.as("dora")).get(`/calendar?view=day&date=${DAY}&cat=rooms`)
		).text();
		const cols = columnsOf(html);
		expect(cols.get(rooms.c1 ?? "")?.sort()).toEqual([visits.c1a, visits.c1d].sort());
		expect(cols.get(rooms.neuro ?? "")).toEqual([visits.neuro]);
	});

	it.each([
		"therapy",
		"neuro",
		"all",
	])("the old address cat=%s opens the same table", async (cat) => {
		const html = await (
			await (await k.as("olga")).get(`/calendar?view=day&date=${DAY}&cat=${cat}`)
		).text();
		if (cat === "all") {
			// "All" was the team and the rooms together: it is the team now, the rooms having their own table.
			expect(headsOf(html)).toContain("Dora Test");
			return;
		}
		// The defect as the clinic saw it: "Cabinete terapie" answered "Nicio programare" over a room holding four.
		expect(html).not.toContain("Nicio programare");
		expect(columnsOf(html).get(rooms.c1 ?? "")?.length).toBe(4);
	});

	it("the week of one room: its visits only, and every chip stays on the rooms table", async () => {
		const html = await (
			await (await k.as("olga")).get(`/calendar?view=week&date=${DAY}&cat=rooms&col=${rooms.c1}`)
		).text();
		const tiles = [...html.matchAll(/cal__appt--lite[^>]*href="[^"]*&amp;appt=([^"&]+)"/g)].map(
			(m) => m[1],
		);
		expect(tiles.sort()).toEqual([visits.c1a, visits.c1b, visits.c1c, visits.c1d].sort());
		const chips = [...html.matchAll(/class="cal-chip" href="([^"]+)"/g)].map((m) => m[1] ?? "");
		expect(chips.length).toBeGreaterThanOrEqual(3);
		for (const href of chips) expect(href).toContain("cat=rooms");
	});

	it("a free slot of a room's column opens the editor in that room", async () => {
		const res = await (await k.as("olga")).get(
			`/calendar/editor?date=${DAY}&time=16:00&col=${rooms.c2}`,
		);
		const text = await res.text();
		expect(res.status).toBe(200);
		expect(text).toContain(`"room":"${rooms.c2}"`);
	});
});
