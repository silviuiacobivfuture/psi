import { CLIENT_SOURCES, ClientSourcesAnswer } from "@psi/scheduling-sdk/contract";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ok, type Populated } from "./testing/populate";
import type { Reply } from "./testing/world";
import { worldFactories } from "./testing/worlds";

const A = "/v1/apps/psizone";
const DAY = 86_400_000;
const factories = await worldFactories();
type Shown = {
	heardFrom?: { channel: string; detail?: string };
	promoCode?: string;
};
type Sources = ReturnType<typeof ClientSourcesAnswer.parse>;
const code = (r: Reply): string => (r.json.error as { code: string }).code;

/**
 * Where a client heard of the clinic and the promotional code they said (INBUNATATI-9), end to end on each store:
 *   1. written on creation and read back on the card; a client without them reads without them (no key at all);
 *   2. changed, replaced and emptied by whoever may change the client; emptying what is empty writes nothing;
 *   3. every malformed value refused, each its own case, nothing written;
 *   4. the sources table: the new client counts under its channel and code (the item's "done when"), deleted ones do
 *      not, codes are grouped without case, every channel listed;
 *   5. the table is the desk's and the management's: reception, administrator and owner read it, every other role is
 *      refused; a window that is empty, backwards or longer than a year and a day is refused.
 */
describe.each(factories)("where a client heard of us, on the $name store", (factory) => {
	let w: Populated;
	let n = 0;
	const as = (who: string, method: string, path: string, body?: unknown) =>
		w.call(who, method, `${A}${path}`, body);
	const read = async (id: string): Promise<Shown> =>
		ok(await as("olga", "GET", `/clients/${id}`), "read") as Shown;
	async function client(extra: Record<string, unknown>, who = "olga"): Promise<string> {
		n += 1;
		const made = ok(
			await as(who, "POST", "/clients", {
				name: `Sursa Test ${n}`,
				contact: { phone: `0711 100 ${String(n).padStart(3, "0")}` },
				...extra,
			}),
			"create",
		);
		return String(made.id);
	}
	/** A window that holds every client this file adds, whichever clock the store stamps them with. */
	const window = (): string => {
		const now = Date.now();
		return `?from=${Math.min(now, w.clock.now) - DAY}&to=${Math.max(now, w.clock.now) + DAY}`;
	};
	const sources = async (who = "olga"): Promise<Sources> =>
		ClientSourcesAnswer.parse(ok(await as(who, "GET", `/client-sources${window()}`), "sources"));
	const countOf = (s: Sources, source: string): number =>
		s.sources.find((x) => x.source === source)?.clients ?? -1;
	const codeOf = (s: Sources, c: string): number =>
		s.promoCodes.find((x) => x.code === c)?.clients ?? 0;
	async function refused(run: () => Promise<Reply>, status: number, want: string): Promise<void> {
		const before = await w.fingerprint();
		const reply = await run();
		expect(reply.status, JSON.stringify(reply.json)).toBe(status);
		expect(code(reply)).toBe(want);
		expect(await w.fingerprint(), "a refusal wrote something").toBe(before);
	}

	beforeAll(async () => {
		w = await factory.create();
	});
	afterAll(async () => {
		await factory.cleanup();
	});

	it("is done when a new test client from TikTok with START20 shows in the table as one new client from TikTok", async () => {
		const before = await sources("rita");
		const id = await client({ heardFrom: { channel: "tiktok" }, promoCode: "START20" }, "rita");
		expect(await read(id)).toMatchObject({
			heardFrom: { channel: "tiktok" },
			promoCode: "START20",
		});
		const after = await sources("rita");
		expect(after.total).toBe(before.total + 1);
		expect(countOf(after, "tiktok")).toBe(countOf(before, "tiktok") + 1);
		expect(codeOf(after, "START20")).toBe(codeOf(before, "START20") + 1);
		for (const other of CLIENT_SOURCES.filter((s) => s !== "tiktok"))
			expect(countOf(after, other), other).toBe(countOf(before, other));
		expect(after.withoutCode).toBe(before.withoutCode);
	});

	it("lists every channel in the contract's order, then the unknown, and never a name", async () => {
		const s = await sources();
		expect(s.sources.map((x) => x.source)).toEqual([...CLIENT_SOURCES]);
		expect(JSON.stringify(s)).not.toContain("Sursa Test");
	});

	it("reads a client recorded without them with neither key, and counts it as unknown and without a code", async () => {
		const before = await sources();
		const id = await client({});
		const shown = await read(id);
		expect("heardFrom" in shown).toBe(false);
		expect("promoCode" in shown).toBe(false);
		const after = await sources();
		expect(countOf(after, "unknown")).toBe(countOf(before, "unknown") + 1);
		expect(after.withoutCode).toBe(before.withoutCode + 1);
	});

	it("keeps the free line of `other`, and groups codes without regard to case", async () => {
		const before = await sources();
		const a = await client({ heardFrom: { channel: "other", detail: "un afiș la grădiniță" } });
		await client({ heardFrom: { channel: "referral" }, promoCode: "creier50" });
		await client({ heardFrom: { channel: "google" }, promoCode: "CREIER50" });
		expect((await read(a)).heardFrom).toEqual({
			channel: "other",
			detail: "un afiș la grădiniță",
		});
		const after = await sources();
		expect(codeOf(after, "CREIER50")).toBe(codeOf(before, "CREIER50") + 2);
		expect(after.promoCodes.some((p) => p.code === "creier50")).toBe(false);
		expect(countOf(after, "other")).toBe(countOf(before, "other") + 1);
		expect(countOf(after, "referral")).toBe(countOf(before, "referral") + 1);
		expect(countOf(after, "google")).toBe(countOf(before, "google") + 1);
		const counts = after.promoCodes.map((p) => p.clients);
		expect(counts).toEqual([...counts].sort((x, y) => y - x));
	});

	it("is changed, replaced and emptied on the card, the rest of the client left as it was", async () => {
		const id = await client({ heardFrom: { channel: "facebook" } });
		ok(
			await as("rita", "PATCH", `/clients/${id}`, {
				heardFrom: { channel: "instagram" },
				promoCode: "PILOT",
			}),
			"set",
		);
		expect(await read(id)).toMatchObject({
			heardFrom: { channel: "instagram" },
			promoCode: "PILOT",
		});
		ok(await as("rita", "PATCH", `/clients/${id}`, { name: "Sursa Redenumit" }), "rename");
		expect(await read(id)).toMatchObject({
			heardFrom: { channel: "instagram" },
			promoCode: "PILOT",
		});
		ok(await as("rita", "PATCH", `/clients/${id}`, { clear: ["heardFrom", "promoCode"] }), "clear");
		const cleared = await read(id);
		expect("heardFrom" in cleared).toBe(false);
		expect("promoCode" in cleared).toBe(false);
		expect(cleared).toMatchObject({ name: "Sursa Redenumit" });
	});

	it("writes nothing when emptying what is already empty", async () => {
		const id = await client({});
		const before = await w.fingerprint();
		ok(await as("olga", "PATCH", `/clients/${id}`, { clear: ["promoCode"] }), "noop");
		expect(await w.fingerprint()).toBe(before);
	});

	it("does not count a deleted client", async () => {
		const id = await client({ heardFrom: { channel: "youtube" } });
		const before = await sources();
		ok(await as("olga", "DELETE", `/clients/${id}`), "delete");
		const after = await sources();
		expect(countOf(after, "youtube")).toBe(countOf(before, "youtube") - 1);
		expect(after.total).toBe(before.total - 1);
	});

	it("names at most a hundred codes, the most used first, and still counts every client", async () => {
		const before = await sources();
		for (let i = 0; i < 101; i += 1) await client({ promoCode: `ZZ${String(i).padStart(3, "0")}` });
		await client({ promoCode: "zz000" });
		await client({ promoCode: "ZZ000" });
		const after = await sources();
		expect(after.promoCodes).toHaveLength(100);
		expect(after.promoCodes[0]).toEqual({ code: "ZZ000", clients: 3 });
		expect(after.total).toBe(before.total + 103);
		expect(after.withoutCode).toBe(before.withoutCode);
	});

	describe("refuses a malformed value, writing nothing", () => {
		const cases: ReadonlyArray<[string, Record<string, unknown>]> = [
			["an unknown channel", { heardFrom: { channel: "radio" } }],
			["a channel missing", { heardFrom: {} }],
			[
				"a detail for a channel that is not `other`",
				{ heardFrom: { channel: "google", detail: "x" } },
			],
			["an empty detail", { heardFrom: { channel: "other", detail: "  " } }],
			[
				"a detail over 120 characters",
				{ heardFrom: { channel: "other", detail: "x".repeat(121) } },
			],
			["an empty code", { promoCode: "   " }],
			["a code over 40 characters", { promoCode: "C".repeat(41) }],
			["a code that is not text", { promoCode: 20 }],
		];
		it.each(cases)("on creation: %s", async (_why, body) => {
			await refused(
				() => as("olga", "POST", "/clients", { name: "Refuzat", ...body }),
				400,
				"invalid",
			);
		});
		it.each(cases)("on a change: %s", async (_why, body) => {
			const id = await client({ heardFrom: { channel: "google" }, promoCode: "PILOT" });
			await refused(() => as("olga", "PATCH", `/clients/${id}`, body), 400, "invalid");
			expect(await read(id)).toMatchObject({
				heardFrom: { channel: "google" },
				promoCode: "PILOT",
			});
		});
		it("a field both given and emptied", async () => {
			const id = await client({ promoCode: "PILOT" });
			await refused(
				() => as("olga", "PATCH", `/clients/${id}`, { promoCode: "START20", clear: ["promoCode"] }),
				400,
				"invalid",
			);
		});
		it("takes a code at exactly 40 characters and a detail at exactly 120", async () => {
			const id = await client({
				heardFrom: { channel: "other", detail: "d".repeat(120) },
				promoCode: "C".repeat(40),
			});
			expect(await read(id)).toMatchObject({ promoCode: "C".repeat(40) });
		});
	});

	describe("the sources table", () => {
		it.each([
			"olga",
			"nina",
			"rita",
		])("is read by %s (owner, administrator, reception)", async (who) => {
			expect((await as(who, "GET", `/client-sources${window()}`)).status).toBe(200);
		});
		it.each([
			"dora",
			"cora",
			"ana",
			"vera",
		])("is refused to %s (therapist, coordinator, accountant, volunteer)", async (who) => {
			await refused(() => as(who, "GET", `/client-sources${window()}`), 403, "forbidden");
		});
		it.each([
			["an empty window", "?from=1000&to=1000"],
			["a backwards window", "?from=2000&to=1000"],
			["a window over a year and a day", `?from=0&to=${367 * DAY}`],
			["a window without its end", "?from=1000"],
		])("refuses %s", async (_why, q) => {
			await refused(() => as("olga", "GET", `/client-sources${q}`), 400, "invalid");
		});
		it("takes a window of exactly a year and a day", async () => {
			expect((await as("olga", "GET", `/client-sources?from=0&to=${366 * DAY}`)).status).toBe(200);
		});
	});
});
