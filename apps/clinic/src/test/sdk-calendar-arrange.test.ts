import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { type SdkConsole, type Session, startSdkConsole } from "./sdk-harness";

/**
 * "Aranjează" over the real service (INBUNATATI-5, INBUNATATI-7): the clinic arranges its calendar's columns itself,
 * one order for everybody. Named cases:
 *
 * - presence: the button is offered to the owner and reception, never to a therapist or a coordinator;
 * - nobody arranged yet: the columns in name order;
 * - the sheet lists the table's columns in the clinic's order; a move changes the draft only, nothing is saved;
 * - a save: everybody (the owner, a therapist) sees the new order, the week starts on the clinic's first;
 * - someone new: last, until moved; someone made inactive: no column, the order keeps their place;
 * - a name in the order that is no column any more: passed over;
 * - the rooms have their own order, saved without touching the team's;
 * - refusals, each writing nothing: a therapist opening or saving, a save from an old revision (stale).
 */
const A = "/v1/apps/psizone";
const DAY = "2026-12-11";
let k: SdkConsole;

const headsOf = (html: string): string[] =>
	[...html.matchAll(/class="cal__colname"><span>([^<]+)<\/span>/g)].map((m) => m[1] ?? "");
const team = async (s: Session): Promise<string[]> =>
	headsOf(await (await s.get(`/calendar?view=day&date=${DAY}`)).text());
const StoredOrder = z.object({
	revision: z.number(),
	order: z
		.object({ team: z.array(z.string()), rooms: z.array(z.string()) })
		.default({ team: [], rooms: [] }),
	updatedBy: z.string().optional(),
});
const stored = async () =>
	StoredOrder.parse((await k.api.world.call("olga", "GET", `${A}/calendar-order`)).json);
const json = { "content-type": "application/json", "datastar-request": "true" };

/** The draft the sheet carries, as the page would send it back. */
const Draft = z.object({
	arr: z.object({ cat: z.string(), rev: z.number(), ids: z.array(z.string()), back: z.string() }),
});
function draftOf(sse: string): z.infer<typeof Draft>["arr"] {
	const line = sse.split("\n").find((l) => l.startsWith("data: signals ")) ?? "";
	return Draft.parse(JSON.parse(line.slice("data: signals ".length))).arr;
}
const namesIn = (sse: string): string[] =>
	[...sse.matchAll(/class="cal-arrange__name">([^<]+)</g)].map((m) => m[1] ?? "");

beforeAll(async () => {
	k = await startSdkConsole();
	// A visit on the day, so the day draws its table.
	const w = k.api.world;
	const made = await w.call("olga", "POST", `${A}/appointments`, {
		practitionerId: w.ids.dora,
		clientId: w.ids.c1,
		start: Date.UTC(2026, 11, 11, 8),
		end: Date.UTC(2026, 11, 11, 9),
		roomId: w.ids.room,
	});
	expect(made.status, JSON.stringify(made.json)).toBe(200);
});
afterAll(() => k.close());

describe("arranging the calendar's columns", () => {
	it("the button is offered to the owner and reception, never to a therapist or a coordinator", async () => {
		for (const [who, offered] of [
			["olga", true],
			["rita", true],
			["dora", false],
			["cora", false],
		] as const) {
			const html = await (await (await k.as(who)).get(`/calendar?view=day&date=${DAY}`)).text();
			expect(html.includes("data-arrange-open"), who).toBe(offered);
		}
	});

	it("nobody arranged yet: the team in name order", async () => {
		expect((await stored()).revision).toBe(0);
		const heads = await team(await k.as("olga"));
		expect(heads).toEqual([...heads].sort((a, b) => a.localeCompare(b)));
		expect(heads.indexOf("Dora Test")).toBeLessThan(heads.indexOf("Elena Test"));
	});

	it("a move changes the draft only; the save is the clinic's order, for everybody", async () => {
		const rita = await k.as("rita");
		const opened = await (await rita.get(`/calendar/arrange?cat=team&view=day&date=${DAY}`)).text();
		const draft = draftOf(opened);
		expect(draft).toMatchObject({ cat: "team", rev: 0 });
		expect(namesIn(opened)).toEqual(await team(rita));
		const elena = k.api.world.ids.elena;
		const movedUp = await (
			await rita.post(
				`/calendar/arrange/move?id=${elena}&dir=up`,
				JSON.stringify({ arr: draft }),
				json,
			)
		).text();
		const after = draftOf(movedUp);
		expect(after.ids.indexOf(elena)).toBe(draft.ids.indexOf(elena) - 1);
		expect(namesIn(movedUp).indexOf("Elena Test")).toBeLessThan(
			namesIn(movedUp).indexOf("Dora Test"),
		);
		// Nothing saved by a move.
		expect((await stored()).revision).toBe(0);

		const saved = await (
			await rita.post("/calendar/arrange/save", JSON.stringify({ arr: after }), json)
		).text();
		expect(saved).toContain("Ordinea coloanelor a fost salvată.");
		expect(saved).toContain('id="cal-live"');
		expect(await stored()).toMatchObject({ revision: 1, updatedBy: "rita" });
		expect((await stored()).order.team).toEqual(after.ids);
		for (const who of ["olga", "dora", "rita"]) {
			const heads = await team(await k.as(who));
			if (heads.length < 2) continue;
			expect(heads.indexOf("Elena Test"), who).toBeLessThan(heads.indexOf("Dora Test"));
		}
	});

	it("the week opens on the clinic's first column", async () => {
		const html = await (await (await k.as("olga")).get(`/calendar?view=week&date=${DAY}`)).text();
		const current =
			/class="cal-chip"[^>]*aria-current="true"[^>]*>(?:<span[^>]*><\/span>)?([^<]+)</.exec(html);
		const first = (await stored()).order.team[0] ?? "";
		const people = z
			.object({ items: z.array(z.object({ id: z.string(), displayName: z.string() })) })
			.parse((await k.api.world.call("olga", "GET", `${A}/people`)).json);
		const names = new Map(people.items.map((p) => [p.id, p.displayName]));
		expect(current?.[1]).toBe(names.get(first));
	});

	it("someone new is last until moved; someone made inactive has no column, the order keeps their place", async () => {
		const w = k.api.world;
		const made = await w.call("olga", "POST", `${A}/people`, {
			displayName: "Aaron Nou",
			kind: "practitioner",
		});
		expect(made.status, JSON.stringify(made.json)).toBe(200);
		let heads = await team(await k.as("olga"));
		expect(heads.at(-1)).toBe("Aaron Nou");

		const off = await w.call("olga", "PATCH", `${A}/people/${w.ids.elena}`, { active: false });
		expect(off.status, JSON.stringify(off.json)).toBe(200);
		heads = await team(await k.as("olga"));
		expect(heads).not.toContain("Elena Test");
		expect((await stored()).order.team).toContain(w.ids.elena);
		const back = await w.call("olga", "PATCH", `${A}/people/${w.ids.elena}`, { active: true });
		expect(back.status).toBe(200);
		heads = await team(await k.as("olga"));
		expect(heads.indexOf("Elena Test")).toBeLessThan(heads.indexOf("Dora Test"));
	});

	it("a name in the order that is no column any more is passed over", async () => {
		const now = await stored();
		const put = await k.api.world.call("olga", "PUT", `${A}/calendar-order`, {
			revision: now.revision,
			order: { ...now.order, team: ["someonewholeft01", ...now.order.team] },
		});
		expect(put.status, JSON.stringify(put.json)).toBe(200);
		const heads = await team(await k.as("olga"));
		expect(heads.indexOf("Elena Test")).toBeLessThan(heads.indexOf("Dora Test"));
		expect(heads.length).toBeGreaterThan(2);
	});

	it("the rooms have their own order, saved without touching the team's", async () => {
		const w = k.api.world;
		const second = await w.call("olga", "POST", `${A}/rooms`, {
			name: "AAA Cabinet",
			kind: "therapy",
		});
		expect(second.status).toBe(200);
		const olga = await k.as("olga");
		const opened = await (
			await olga.get(`/calendar/arrange?cat=rooms&view=day&date=${DAY}`)
		).text();
		const draft = draftOf(opened);
		expect(namesIn(opened)[0]).toBe("AAA Cabinet");
		const down = draftOf(
			await (
				await olga.post(
					`/calendar/arrange/move?id=${String(second.json.id)}&dir=last`,
					JSON.stringify({ arr: draft }),
					json,
				)
			).text(),
		);
		const teamBefore = (await stored()).order.team;
		await olga.post("/calendar/arrange/save", JSON.stringify({ arr: down }), json);
		expect((await stored()).order).toEqual({ team: teamBefore, rooms: down.ids });
		const rooms = headsOf(
			await (await olga.get(`/calendar?view=day&date=${DAY}&cat=rooms`)).text(),
		);
		expect(rooms.at(-1)).toBe("AAA Cabinet");
	});

	it("a therapist may neither open nor save it; nothing is written", async () => {
		const before = await stored();
		const dora = await k.as("dora");
		expect((await dora.raw(`/calendar/arrange?cat=team`)).status).toBe(403);
		const tried = await dora.raw("/calendar/arrange/save", {
			method: "POST",
			body: JSON.stringify({ arr: { cat: "team", rev: before.revision, ids: [], back: "" } }),
			headers: { ...json, origin: "http://clinic.test", "sec-fetch-site": "same-origin" },
		});
		expect(tried.status).toBe(403);
		expect(await stored()).toEqual(before);
	});

	it("a save from an old revision is refused as stale, the newer order shown to arrange again", async () => {
		const before = await stored();
		const rita = await k.as("rita");
		const res = await (
			await rita.post(
				"/calendar/arrange/save",
				JSON.stringify({
					arr: { cat: "team", rev: before.revision - 1, ids: [], back: `date=${DAY}` },
				}),
				json,
			)
		).text();
		expect(res).toContain("altcineva a schimbat ordinea");
		expect(draftOf(res).rev).toBe(before.revision);
		expect(await stored()).toEqual(before);
	});
});
