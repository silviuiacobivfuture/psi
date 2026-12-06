import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { APP_DEFAULTS } from "./apps";
import type { DeliveryEvent } from "./delivery";
import { CLAIM_LEASE_MS, createNotifier, type Notifier, type Recipient } from "./notify";
import { createMemoryOutbox, type Outbox } from "./outbox";
import { type FakeNovu, startFakeNovu } from "./testing/fake-novu";
import { SAMPLES } from "./testing/samples";

/**
 * Two replicas drain one durable outbox. Before the claim, both read the same due job and both triggered it: Novu
 * answered the second 409 (the same key still in progress), the notifier took that for a refusal for good, and the
 * owners were told "delivery failed" for a message that had gone. Here: a claim hands each job to one drain, and a 409
 * is the delivery already on its way.
 */
const NOON = Date.parse("2026-11-20T10:00:00Z");
const client: Recipient = {
	audience: "client",
	clientId: "cli_1",
	email: "ana.popescu@example.test",
	name: "Ana",
	locale: "ro",
};

let novu: FakeNovu;
let clock: { now: number };
let outbox: Outbox;
let steps: DeliveryEvent[];
let lines: string[];

function replica(): Notifier {
	return createNotifier({
		novu: { apiUrl: novu.url, secretKey: "sk_test_secret" },
		apps: {
			psizone: {
				settings: APP_DEFAULTS.psizone,
				siteUrl: "https://psizone.example",
				consoleUrl: "https://clinic.example",
			},
		},
		outbox,
		deliveries: {
			record: (e) => {
				steps.push(e);
				return Promise.resolve();
			},
		},
		now: () => clock.now,
		log: (l) => lines.push(JSON.stringify(l)),
		backoffMs: 1000,
		maxAttempts: 3,
	});
}

const triggers = () => novu.requests.filter((r) => r.path === "/v1/events/trigger");
const statuses = () => steps.map((s) => s.status);

beforeEach(async () => {
	novu = await startFakeNovu();
	clock = { now: NOON };
	outbox = createMemoryOutbox();
	steps = [];
	lines = [];
});
afterEach(async () => {
	await novu.close();
});

describe("two replicas, one outbox", () => {
	it("draining at the same moment, exactly one sends: Novu is called once, and nothing is given up", async () => {
		novu.delayMs = 50; // the first send is still in flight while the second drain runs
		const [a, b] = [replica(), replica()];
		await a.notify("psizone", "appointment.confirmed", SAMPLES["appointment.confirmed"], [client]);
		const [sentA, sentB] = await Promise.all([a.drain(), b.drain()]);
		expect(sentA + sentB).toBe(1);
		expect(triggers()).toHaveLength(1);
		expect(novu.accepted).toHaveLength(1);
		expect(await a.pending()).toBe(0);
		expect(statuses()).not.toContain("given_up");
		expect(statuses().filter((s) => s === "sent")).toHaveLength(1);
	});

	it("many replicas, many jobs: each job reaches Novu exactly once", async () => {
		novu.delayMs = 10;
		const rs = Array.from({ length: 4 }, () => replica());
		const [first] = rs;
		if (first === undefined) throw new Error("no replica");
		for (let i = 0; i < 6; i++)
			await first.notify(
				"psizone",
				"appointment.confirmed",
				{ ...SAMPLES["appointment.confirmed"], appointmentId: `apt_${i}` },
				[client],
			);
		const sent = await Promise.all(rs.map((r) => r.drain()));
		expect(sent.reduce((x, y) => x + y, 0)).toBe(6);
		const keys = triggers().map((t) => String(t.headers["idempotency-key"]));
		expect(keys).toHaveLength(6);
		expect(new Set(keys).size).toBe(6);
		expect(statuses()).not.toContain("given_up");
	});

	it("a replica that claimed and died hands the job back when the lease runs out, and only then", async () => {
		const [a, b] = [replica(), replica()];
		await a.notify("psizone", "appointment.confirmed", SAMPLES["appointment.confirmed"], [client]);
		// A claim with nothing sent after it: the replica died between its claim and its trigger.
		expect(await outbox.claim(clock.now, 50, CLAIM_LEASE_MS)).toHaveLength(1);
		expect(await b.drain()).toBe(0);
		clock.now += CLAIM_LEASE_MS - 1;
		expect(await b.drain()).toBe(0);
		expect(triggers()).toHaveLength(0);
		clock.now += 1;
		expect(await b.drain()).toBe(1);
		expect(triggers()).toHaveLength(1);
	});

	it("the lease outlasts Novu's own memory of a request in progress (5 minutes) and a whole drain (50 × 8 s)", () => {
		expect(CLAIM_LEASE_MS).toBeGreaterThan(5 * 60_000);
		expect(CLAIM_LEASE_MS).toBeGreaterThan(50 * 8_000);
	});
});

describe("Novu's 409: the same request already in progress", () => {
	it("is the delivery already on its way: recorded as sent, removed from the outbox, never given up or retried", async () => {
		novu.script = () => ({ status: 409, body: { message: "in progress" } });
		const n = replica();
		await n.notify("psizone", "appointment.confirmed", SAMPLES["appointment.confirmed"], [client]);
		expect(await n.drain()).toBe(1);
		expect(await n.pending()).toBe(0);
		expect(statuses()).toEqual(["queued", "sent"]);
		expect(steps.some((s) => s.httpStatus !== undefined)).toBe(false);
		clock.now += 10 * 60_000;
		await n.drain();
		expect(triggers()).toHaveLength(1);
		expect(lines.some((l) => l.includes("given up"))).toBe(false);
		expect(lines.some((l) => l.includes("already in progress"))).toBe(true);
	});

	it("also under a walked key (:r1), after an earlier refusal", async () => {
		novu.script = (_r, attempt) => (attempt === 1 ? { status: 503 } : { status: 409 });
		const n = replica();
		await n.notify("psizone", "appointment.confirmed", SAMPLES["appointment.confirmed"], [client]);
		expect(await n.drain()).toBe(0);
		clock.now += 1000;
		expect(await n.drain()).toBe(0); // same key: the 503 replayed, the key walks on
		clock.now += 2000;
		expect(await n.drain()).toBe(1); // :r1 answers 409: already on its way
		expect(statuses()).not.toContain("given_up");
		expect(await n.pending()).toBe(0);
	});

	it("other refusals keep their meaning: a 422 is still given up, a 429 still retried", async () => {
		novu.script = () => ({ status: 422 });
		const n = replica();
		await n.notify("psizone", "appointment.confirmed", SAMPLES["appointment.confirmed"], [client]);
		await n.drain();
		expect(statuses()).toContain("given_up");
		steps = [];
		novu.script = () => ({ status: 429 });
		await n.notify("psizone", "appointment.moved", SAMPLES["appointment.moved"], [client]);
		await n.drain();
		expect(statuses()).toContain("retrying");
		expect(await n.pending()).toBe(1);
	});
});
