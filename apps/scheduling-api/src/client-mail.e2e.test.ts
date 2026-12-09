import { entryFor, MetaSchema, render } from "@psi/notify";
import { beforeEach, describe, expect, it } from "vitest";
import { createScheduler } from "./engagement/scheduler";
import { wireNotify } from "./notify-wiring";
import { addresseeName } from "./ports/novu-env";
import { createWorld, type Populated } from "./testing/populate";
import { LINK_SECRET, testConfig } from "./testing/world";

/**
 * INBUNATATI-2, through the whole path (handler or scheduler, the real adapter, the outbox, the notifier, Novu's HTTP API
 * faked at the socket): the therapists get no reminder; a child's mail that reaches the guardian greets the guardian and
 * never names the therapist; and Novu's 409 tells nobody that a delivery failed.
 */
const A = "/v1/apps/psizone";
const HOUR = 3_600_000;

type Sent = { name: string; to: Record<string, unknown>; payload: Record<string, unknown> };
let w: Populated;
let sent: Sent[];
let answer: (name: string) => number;
let wiring: ReturnType<typeof wireNotify>;

beforeEach(async () => {
	w = await createWorld();
	sent = [];
	answer = () => 201;
	const fetch: typeof globalThis.fetch = (_input, init) => {
		const body = JSON.parse(String(init?.body ?? "{}")) as Sent;
		sent.push(body);
		return Promise.resolve(
			new Response(JSON.stringify({ data: { acknowledged: true, status: "processed" } }), {
				status: answer(body.name),
			}),
		);
	};
	wiring = wireNotify({
		config: {
			...testConfig(w.issuer),
			notify: {
				novuApiUrl: "http://novu.test:3000",
				novuSecretKey: "secret-novu-key",
				reminderLinkSecret: LINK_SECRET,
				consoleUrl: "https://programari.test",
			},
		},
		store: w.store,
		access: w.deps.access,
		sso: undefined,
		rpc: undefined,
		clock: () => w.clock.now,
		log: (e) => w.logs.push(e),
		fetch,
	});
	w.deps.notifier = wiring.notifier;
});

const as = (who: string, method: string, path: string, body?: unknown) =>
	w.call(who, method, `${A}${path}`, body);
const named = (suffix: string) => sent.filter((s) => s.name.endsWith(suffix));
const at = (iso: string): number => Date.parse(iso);

/** A child whose only e-mail is the guardian's: every mail about the child goes to the guardian. */
async function childWithGuardian(guardianName: string): Promise<string> {
	const made = await as("olga", "POST", "/clients", {
		name: "Copil Test",
		birthYear: 2018,
		treating: [w.ids.dora],
		contact: { phone: "0712 000 111" },
		guardian: { name: guardianName, email: "parinte@exemplu.ro", relationship: "parent" },
	});
	if (made.status !== 200) throw new Error(`client ${made.status} ${JSON.stringify(made.json)}`);
	return String(made.json.id);
}
async function book(clientId: string, start: number): Promise<string> {
	const made = await as("olga", "POST", "/appointments", {
		practitionerId: w.ids.dora,
		clientId,
		start,
		end: start + HOUR,
	});
	if (made.status !== 200) throw new Error(`book ${made.status} ${JSON.stringify(made.json)}`);
	return String(made.json.id);
}
function greetingOf(s: Sent, event: "appointment.confirmed" | "reminder.day_before"): string {
	const entry = entryFor(event, "client");
	if (entry === undefined) throw new Error("no entry");
	const { meta, ...facts } = s.payload;
	return render(entry, facts, "ro", MetaSchema.parse(meta)).text.split("\n")[0] ?? "";
}

describe("therapists get no reminders", () => {
	it("at 19:00 and through the evening, no therapist is sent a list of their tomorrow", async () => {
		// Tomorrow holds a session of hers: an empty list would send nothing anyway, so this one is what is held back.
		await book(await childWithGuardian("Test Părinte"), at("2026-12-02T08:00:00Z"));
		const s = createScheduler({
			store: w.store,
			port: w.deps.notifier,
			clock: () => w.clock.now,
			log: () => undefined,
		});
		for (const t of ["2026-12-01T17:00:00Z", "2026-12-01T18:30:00Z", "2026-12-01T19:59:00Z"]) {
			w.clock.now = at(t);
			await s.tick();
		}
		await wiring.drain();
		expect(named("-digest-practitioner-evening-practitioner")).toEqual([]);
		expect(sent.some((x) => x.name.includes("practitioner-evening"))).toBe(false);
		// Not even queued and suppressed: the scheduler never asks, so the delivery log holds no trace of it either.
		const day = new Date(w.clock.now).toISOString().slice(0, 10);
		const log = (await as("olga", "GET", `/notifications/deliveries?day=${day}`)).json.items as {
			event: string;
		}[];
		expect(log.map((i) => i.event)).not.toContain("digest.practitioner_evening");
	});

	it("a session reminded a day ahead: the client is told once, nothing in the hours before, no therapist is sent any reminder", async () => {
		const child = await childWithGuardian("Test Părinte");
		const start = w.clock.now + 3 * 24 * HOUR;
		await book(child, start);
		await wiring.drain();
		sent = [];
		const s = createScheduler({
			store: w.store,
			port: w.deps.notifier,
			clock: () => w.clock.now,
			log: () => undefined,
		});
		for (let t = start - 25 * HOUR; t < start; t += HOUR / 2) {
			w.clock.now = t;
			await s.tick();
			await wiring.drain();
		}
		expect(named("-reminder-day-before-client").length).toBe(1);
		// No two-hour notice: none sent to Novu, and none even queued (the delivery log holds no trace of one).
		expect(sent.filter((x) => /reminder/.test(x.name)).map((x) => x.name)).toEqual(
			named("-reminder-day-before-client").map((x) => x.name),
		);
		expect(sent.some((x) => /two-hours/.test(x.name))).toBe(false);
		const logged: string[] = [];
		for (const at of [start - 24 * HOUR, start]) {
			const day = new Date(at).toISOString().slice(0, 10);
			const items = (await as("olga", "GET", `/notifications/deliveries?day=${day}`)).json
				.items as { event: string }[];
			logged.push(...items.map((i) => i.event).filter((e) => e.startsWith("reminder.")));
		}
		expect(logged).toContain("reminder.day_before");
		expect(logged).not.toContain("reminder.two_hours");
		const toTherapists = sent.filter(
			(x) => x.name.endsWith("-practitioner") && /reminder|digest/.test(x.name),
		);
		expect(toTherapists).toEqual([]);
		expect(sent.some((x) => x.to.subscriberId === "dora" && /reminder|digest/.test(x.name))).toBe(
			false,
		);
	});
});

describe("mail to a guardian greets the guardian", () => {
	it("the confirmation of a booking greets the parent by name, never the child, and names no therapist", async () => {
		const child = await childWithGuardian("Test Părinte");
		await book(child, w.clock.now + 3 * 24 * HOUR);
		await wiring.drain();
		const [forClient] = named("-appointment-confirmed-client");
		if (forClient === undefined) throw new Error("no confirmation to the client");
		expect(forClient.to).toMatchObject({ email: "parinte@exemplu.ro", firstName: "Test Părinte" });
		expect(greetingOf(forClient, "appointment.confirmed")).toBe("Bună, Test Părinte,");
		expect(JSON.stringify(forClient)).not.toContain("Copil Test");
		expect(forClient.payload).not.toHaveProperty("practitionerName");
		// The therapist's own copy is about the child.
		const [forTherapist] = named("-appointment-confirmed-practitioner");
		expect(forTherapist?.payload.clientName).toBe("Copil Test");
	});

	it("the day-before reminder greets the parent too", async () => {
		const child = await childWithGuardian("Test Părinte");
		const start = w.clock.now + 3 * 24 * HOUR;
		await book(child, start);
		await wiring.drain();
		sent = [];
		w.clock.now = start - 24 * HOUR + 60_000;
		await createScheduler({
			store: w.store,
			port: w.deps.notifier,
			clock: () => w.clock.now,
			log: () => undefined,
		}).tick();
		await wiring.drain();
		const [reminder] = named("-reminder-day-before-client");
		if (reminder === undefined) throw new Error("no reminder");
		expect(greetingOf(reminder, "reminder.day_before")).toBe("Bună, Test Părinte,");
		expect(JSON.stringify(reminder)).not.toContain("Copil Test");
	});

	it("whose name is the addressee's: the client's own address greets the client, the guardian's the guardian", () => {
		const g = { name: "Părinte", phone: "0722", email: "p@x.ro", relationship: "parent" };
		const cases: Array<[string, Parameters<typeof addresseeName>[0], string | undefined]> = [
			["own e-mail", { name: "Copil", contact: { email: "c@x.ro" }, guardian: g }, "Copil"],
			[
				"only the guardian's e-mail",
				{ name: "Copil", contact: { phone: "0712" }, guardian: g },
				"Părinte",
			],
			[
				"no e-mail, own phone",
				{ name: "Copil", contact: { phone: "0712" }, guardian: { ...g, email: undefined } },
				"Copil",
			],
			[
				"no e-mail, only the guardian's phone",
				{ name: "Copil", guardian: { ...g, email: undefined } },
				"Părinte",
			],
			["no guardian", { name: "Adult" }, "Adult"],
			["the guardian's name blank", { name: "Copil", guardian: { ...g, name: "  " } }, undefined],
		];
		for (const [, row, expected] of cases) expect(addresseeName(row)).toBe(expected);
	});
});

describe("Novu's 409 is not a failure", () => {
	it("a confirmation Novu answers 409 (the same request in progress): nobody is told a delivery failed", async () => {
		answer = (name) => (name.endsWith("-appointment-confirmed-client") ? 409 : 201);
		const child = await childWithGuardian("Test Părinte");
		await book(child, w.clock.now + 3 * 24 * HOUR);
		for (let i = 0; i < 4; i++) {
			await wiring.drain();
			w.clock.now += 10 * 60_000;
		}
		expect(named("-appointment-confirmed-client")).toHaveLength(1);
		expect(named("-delivery-failed-owners")).toEqual([]);
		expect(named("-reminder-failed-reception")).toEqual([]);
		const day = new Date(w.clock.now).toISOString().slice(0, 10);
		const log = (await as("olga", "GET", `/notifications/deliveries?day=${day}&status=given_up`))
			.json.items as unknown[];
		expect(log).toEqual([]);
	});

	it("a refusal for good still tells the owners (the 409 rule is that answer only)", async () => {
		answer = (name) => (name.endsWith("-appointment-confirmed-client") ? 422 : 201);
		const child = await childWithGuardian("Test Părinte");
		await book(child, w.clock.now + 3 * 24 * HOUR);
		await wiring.drain();
		await wiring.drain();
		expect(named("-delivery-failed-owners").length).toBeGreaterThan(0);
	});
});
