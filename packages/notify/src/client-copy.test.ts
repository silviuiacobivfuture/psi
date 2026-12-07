import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { APP_DEFAULTS, type EventId } from "./apps";
import { CATALOGUE, entryFor, workflowId } from "./catalogue";
import { createNotifier, type Notifier, type Recipient } from "./notify";
import { createMemoryOutbox } from "./outbox";
import { MetaSchema, render, UNNAMED } from "./render";
import { type FakeNovu, startFakeNovu } from "./testing/fake-novu";
import { SAMPLES } from "./testing/samples";

/**
 * A client's copy of a message is for the person it reaches (INBUNATATI-2): mail to a guardian greets the guardian by
 * their own name (neutrally when it is unknown), never the child; and no client's copy names the therapist. The team's
 * and the therapist's copies keep the client's name: it is whom the session is about.
 */
const NOON = Date.parse("2026-11-20T10:00:00Z");
const CHILD = SAMPLES["appointment.confirmed"].clientName; // "Ana Popescu", the child the session is for
const THERAPIST = SAMPLES["appointment.confirmed"].practitionerName; // "Dr. Ionescu"

const guardian = (name?: string): Recipient => ({
	audience: "client",
	clientId: "cli_child",
	email: "parinte@example.test",
	...(name === undefined ? {} : { name }),
	locale: "ro",
});

let novu: FakeNovu;
let n: Notifier;

beforeEach(async () => {
	novu = await startFakeNovu();
	n = createNotifier({
		novu: { apiUrl: novu.url, secretKey: "sk_test_secret" },
		apps: {
			psizone: {
				// Nothing switched off here: every client event of the catalogue is exercised.
				settings: { ...APP_DEFAULTS.psizone, off: [], receipts: true },
				siteUrl: "https://psizone.example",
				consoleUrl: "https://clinic.example",
			},
		},
		outbox: createMemoryOutbox(),
		now: () => NOON,
		log: () => undefined,
	});
});
afterEach(async () => {
	await novu.close();
});

interface Sent {
	name: string;
	to: Record<string, unknown>;
	payload: Record<string, unknown>;
}
const sent = (): Sent[] =>
	novu.requests.filter((r) => r.path === "/v1/events/trigger").map((r) => r.body as Sent);

/** What the bridge renders from a trigger, as the e-mail step does. */
function mail(s: Sent, event: EventId, audience: "client" | "practitioner") {
	const entry = entryFor(event, audience);
	if (entry === undefined) throw new Error(`no ${event} for ${audience}`);
	const { meta, ...facts } = s.payload;
	return render(entry, facts, "ro", MetaSchema.parse(meta));
}

async function tell(event: EventId, to: Recipient[]): Promise<Sent[]> {
	await n.notify("psizone", event, SAMPLES[event], to);
	await n.drain();
	return sent();
}

describe("mail to a guardian greets the guardian", () => {
	it("by the guardian's own name, and the child's name appears nowhere in the greeting", async () => {
		const [s] = await tell("appointment.confirmed", [guardian("Test Părinte")]);
		if (s === undefined) throw new Error("nothing sent");
		const r = mail(s, "appointment.confirmed", "client");
		const greeting = r.text.split("\n")[0] ?? "";
		expect(greeting).toBe("Bună, Test Părinte,");
		expect(greeting).not.toContain(CHILD);
		expect(r.html).toContain("Bună, Test Părinte,");
		expect(r.html).not.toContain(`Bună, ${CHILD}`);
		expect(s.payload.clientName).toBe("Test Părinte");
		// Novu's subscriber is the person the mail reaches too.
		expect(s.to.firstName).toBe("Test Părinte");
	});

	it.each([
		["no name at all", undefined],
		["an empty name", ""],
		["a name of spaces", "   "],
	])("neutrally (Bună ziua,) when the guardian's name is unknown: %s", async (_what, name) => {
		const [s] = await tell("reminder.day_before", [guardian(name)]);
		if (s === undefined) throw new Error("nothing sent");
		expect(s.payload.clientName).toBe(UNNAMED);
		const r = mail(s, "reminder.day_before", "client");
		expect(r.text.split("\n")[0]).toBe("Bună ziua,");
		expect(`${r.text}${r.html}`).not.toContain(CHILD);
		expect(r.html).not.toContain(`Bună, ${UNNAMED}`);
	});

	it("every client event that carries a name greets the addressee, for every one of them", async () => {
		const named = CATALOGUE.filter(
			(e) => e.audience === "client" && "clientName" in SAMPLES[e.event],
		);
		expect(named.length).toBeGreaterThanOrEqual(6);
		for (const e of named)
			await n.notify("psizone", e.event, SAMPLES[e.event], [guardian("Test Părinte")]);
		await n.drain();
		const all = sent();
		expect(all).toHaveLength(named.length);
		for (const s of all) {
			expect(s.payload.clientName).toBe("Test Părinte");
			const event = named.find((e) => workflowId("psizone", e.event, "client") === s.name);
			if (event === undefined) throw new Error(`unknown workflow ${s.name}`);
			expect(mail(s, event.event, "client").text.split("\n")[0]).toBe("Bună, Test Părinte,");
		}
	});
});

describe("no client's copy names the therapist", () => {
	it("a confirmation to the client and the therapist: the client's has no therapist, the therapist's keeps the child", async () => {
		const all = await tell("appointment.confirmed", [
			guardian("Test Părinte"),
			{ audience: "practitioner", subject: "dora", name: "Dora" },
		]);
		const forClient = all.find((s) => s.name === "psizone-appointment-confirmed-client");
		const forTherapist = all.find((s) => s.name === "psizone-appointment-confirmed-practitioner");
		expect(forClient?.payload).not.toHaveProperty("practitionerName");
		expect(JSON.stringify(forClient)).not.toContain(THERAPIST);
		expect(forTherapist?.payload.clientName).toBe(CHILD);
		if (forClient === undefined) throw new Error("no client copy");
		const r = mail(forClient, "appointment.confirmed", "client");
		expect(`${r.subject}${r.text}${r.html}`).not.toContain(THERAPIST);
	});

	it.each([
		"appointment.requested",
		"appointment.moved",
		"appointment.cancelled",
		"feedback.requested",
	] as const)("%s: no therapist in the client's copy", async (event) => {
		const [s] = await tell(event, [guardian("Test Părinte")]);
		expect(s?.payload).not.toHaveProperty("practitionerName");
		expect(JSON.stringify(s)).not.toContain(THERAPIST);
	});

	it("a staff copy is left whole: the desk still sees the therapist and the client", async () => {
		const [s] = await tell("reminder.failed", [{ audience: "reception", subject: "rita" }]);
		expect(s?.payload).toMatchObject({ clientName: CHILD, practitionerName: THERAPIST });
	});
});
