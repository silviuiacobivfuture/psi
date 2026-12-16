import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { type SdkConsole, type Session, startSdkConsole } from "./sdk-harness";

/**
 * No two visits of one therapist overlap, even partly (INBUNATATI-7, point 2), through the console's own editor over the
 * real service, and the refusal says what it overlaps with. Named cases, each refusal asserting nothing was written:
 *
 * - the clinic's own example (8 December): 12:20–14:20 booked, 13:40–15:00 at the same therapist is refused, naming
 *   12:20–14:20;
 * - a visit that starts exactly when the other ends (14:20) is saved;
 * - another therapist at the same time is saved;
 * - the same room at the same time, with another therapist: refused, naming it;
 * - moving a visit onto another: refused, the visit unchanged;
 * - lengthening a visit into the next: refused, the visit unchanged.
 */
const A = "/v1/apps/psizone";
const DAY = "2026-12-08";
/** 12:20 in Bucharest (UTC+2 in December). */
const AT_1220 = Date.UTC(2026, 11, 8, 10, 20);
const MIN = 60_000;
let k: SdkConsole;
let first = "";

const Signals = z.object({ ed: z.record(z.unknown()) });
const json = { "content-type": "application/json", "datastar-request": "true" };

/** The editor as it opens at a time on a calendar (or on an existing visit), as the page would hold it. */
async function editorAt(s: Session, query: string): Promise<Record<string, unknown>> {
	const sse = await (await s.get(`/calendar/editor?${query}`)).text();
	const line = sse.split("\n").find((l) => l.startsWith("data: signals ")) ?? "";
	return Signals.parse(JSON.parse(line.slice("data: signals ".length))).ed;
}
const save = async (s: Session, ed: Record<string, unknown>): Promise<string> =>
	(await s.post("/calendar/editor/save", JSON.stringify({ ed }), json)).text();
const visitsOf = async (who: string) =>
	z
		.object({ items: z.array(z.object({ id: z.string(), start: z.number(), end: z.number() })) })
		.parse(
			(
				await k.api.world.call(
					"olga",
					"GET",
					`${A}/appointments?practitionerId=${who}&from=${AT_1220 - 600 * MIN}&to=${AT_1220 + 600 * MIN}`,
				)
			).json,
		).items;

beforeAll(async () => {
	k = await startSdkConsole();
	const w = k.api.world;
	const made = await w.call("olga", "POST", `${A}/appointments`, {
		practitionerId: w.ids.dora,
		clientId: w.ids.c1,
		start: AT_1220,
		end: AT_1220 + 120 * MIN,
		roomId: w.ids.room,
		serviceId: w.ids.service,
	});
	expect(made.status, JSON.stringify(made.json)).toBe(200);
	first = String(made.json.id);
});
afterAll(() => k.close());

describe("no two visits of one therapist overlap", () => {
	it("the clinic's example: 13:40–15:00 over 12:20–14:20 is refused and names 12:20–14:20", async () => {
		const olga = await k.as("olga");
		const before = await k.api.world.fingerprint();
		const ed = await editorAt(olga, `date=${DAY}&time=13:40&col=${k.api.world.ids.dora}`);
		const res = await save(olga, { ...ed, client: k.api.world.ids.c2, dur: 80, room: "" });
		expect(res).toContain("Ora aleasă e ocupată");
		expect(res).toContain("12:20–14:20");
		expect(await k.api.world.fingerprint()).toBe(before);
	});

	it("a visit starting exactly when the other ends is saved", async () => {
		const olga = await k.as("olga");
		const ed = await editorAt(olga, `date=${DAY}&time=14:20&col=${k.api.world.ids.dora}`);
		const res = await save(olga, { ...ed, client: k.api.world.ids.c2, dur: 40, room: "" });
		expect(res).not.toContain("Ora aleasă e ocupată");
		const starts = (await visitsOf(k.api.world.ids.dora)).map((v) => v.start);
		expect(starts).toContain(AT_1220 + 120 * MIN);
	});

	it("another therapist at the same time is saved", async () => {
		const olga = await k.as("olga");
		const ed = await editorAt(olga, `date=${DAY}&time=13:00&col=${k.api.world.ids.elena}`);
		const res = await save(olga, { ...ed, client: k.api.world.ids.c2, dur: 40, room: "" });
		expect(res).not.toContain("Ora aleasă e ocupată");
		expect((await visitsOf(k.api.world.ids.elena)).map((v) => v.start)).toContain(
			AT_1220 + 40 * MIN,
		);
	});

	it("the same room at the same time, with another therapist, is refused and named", async () => {
		const olga = await k.as("olga");
		const before = await k.api.world.fingerprint();
		const ed = await editorAt(olga, `date=${DAY}&time=12:40&col=${k.api.world.ids.elena}`);
		const res = await save(olga, {
			...ed,
			client: k.api.world.ids.c2,
			dur: 10,
			room: k.api.world.ids.room,
		});
		expect(res).toContain("Ora aleasă e ocupată");
		expect(res).toContain("12:20–14:20");
		expect(await k.api.world.fingerprint()).toBe(before);
	});

	it("moving a visit onto another is refused; the visit stays where it was", async () => {
		const olga = await k.as("olga");
		const later = (await visitsOf(k.api.world.ids.dora)).find(
			(v) => v.start === AT_1220 + 120 * MIN,
		);
		expect(later).toBeDefined();
		// Opening a visit reads its client, and that read is journaled: the refusal is judged from after it.
		const ed = await editorAt(olga, `id=${later?.id ?? ""}`);
		const before = await k.api.world.fingerprint();
		const res = await save(olga, { ...ed, time: "14:00" });
		expect(res).toContain("Ora aleasă e ocupată");
		expect(res).toContain("12:20–14:20");
		expect(await k.api.world.fingerprint()).toBe(before);
	});

	it("lengthening a visit into the next is refused; the visit keeps its length", async () => {
		const olga = await k.as("olga");
		const ed = await editorAt(olga, `id=${first}`);
		const before = await k.api.world.fingerprint();
		const res = await save(olga, { ...ed, dur: 140 });
		expect(res).toContain("Ora aleasă e ocupată");
		expect(res).toContain("14:20–15:00");
		expect(await k.api.world.fingerprint()).toBe(before);
	});
});
