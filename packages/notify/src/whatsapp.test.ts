import { Client } from "@novu/framework";
import { serve } from "@novu/framework/hono";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { e164Phone } from "./addresses";
import { APP_DEFAULTS } from "./apps";
import { CATALOGUE, CHANNELS, entryFor, kindInfo, PAYLOADS } from "./catalogue";
import { createNotifier, type Notifier, type Recipient } from "./notify";
import { createMemoryOutbox } from "./outbox";
import { applyPrefs } from "./prefs";
import { type FakeNovu, startFakeNovu } from "./testing/fake-novu";
import { SAMPLES } from "./testing/samples";
import { WHATSAPP_TEMPLATES, whatsappTemplateBody } from "./whatsapp";
import { workflowsOf } from "./workflows";

const NOON = Date.parse("2026-11-20T10:00:00Z"); // 12:00 in Bucharest
const NIGHT = Date.parse("2026-11-20T22:00:00Z"); // 00:00 in Bucharest
const QUIET = { start: "21:00", end: "08:00", timeZone: "Europe/Bucharest" };

function entry(event: Parameters<typeof entryFor>[0]) {
	const e = entryFor(event, "client");
	if (e === undefined) throw new Error(`no client entry for ${event}`);
	return e;
}

describe("e164Phone: the number WhatsApp is sent to", () => {
	it.each([
		["0722 123 456", "+40722123456"],
		["0722-123-456", "+40722123456"],
		["(0722) 123.456", "+40722123456"],
		["+40 722 123 456", "+40722123456"],
		["0040722123456", "+40722123456"],
		["+44 20 7946 0958", "+442079460958"],
		["  0722123456  ", "+40722123456"],
	])("%j is %j", (raw, want) => {
		expect(e164Phone(raw)).toBe(want);
	});

	it.each([
		["", "empty"],
		["   ", "blank"],
		["722123456", "no prefix: which country is a guess"],
		["0123", "too short"],
		["+1234567", "seven digits"],
		["+1234567890123456", "sixteen digits"],
		["+0722123456", "an international number cannot start with 0"],
		["07two123456", "letters"],
		["0722 123 456 ext 2", "an extension"],
		["٠٧٢٢١٢٣٤٥٦", "non-ASCII digits"],
	])("%j is not a number to send to (%s)", (raw) => {
		expect(e164Phone(raw)).toBeUndefined();
	});
});

describe("the WhatsApp channel in a delivery's channels", () => {
	const dayBefore = entry("reminder.day_before");
	const base = { prefs: undefined, appQuiet: null, now: NOON, hasEmail: true };

	it("is not offered where no sender is configured: off, and not reported as suppressed", () => {
		const a = applyPrefs({ ...base, entry: dayBefore, hasPhone: true });
		expect(a.channels).toEqual({ in_app: false, push: true, email: true, whatsapp: false });
		expect(a.suppressed).toEqual({});
	});

	it("goes, with e-mail and push, where a sender is configured and the client has a number", () => {
		const a = applyPrefs({ ...base, entry: dayBefore, hasPhone: true, configured: ["whatsapp"] });
		expect(a.channels).toEqual({ in_app: false, push: true, email: true, whatsapp: true });
		expect(a.suppressed).toEqual({});
	});

	it("cannot go without a number, and says so", () => {
		for (const hasPhone of [false, undefined]) {
			const a = applyPrefs({ ...base, entry: dayBefore, hasPhone, configured: ["whatsapp"] });
			expect(a.channels.whatsapp).toBe(false);
			expect(a.suppressed).toEqual({ whatsapp: "no-address" });
			expect(a.channels.email).toBe(true);
		}
	});

	it("follows the person's switch for reminders, and leaves their other channels as they are", () => {
		const a = applyPrefs({
			...base,
			entry: dayBefore,
			hasPhone: true,
			configured: ["whatsapp"],
			prefs: { channels: { reminders: { whatsapp: false } }, quietHours: null },
		});
		expect(a.channels).toEqual({ in_app: false, push: true, email: true, whatsapp: false });
		expect(a.suppressed).toEqual({ whatsapp: "preference" });
	});

	it("rests in quiet hours like push; the e-mail does not", () => {
		const a = applyPrefs({
			...base,
			entry: dayBefore,
			now: NIGHT,
			appQuiet: QUIET,
			hasPhone: true,
			configured: ["whatsapp"],
		});
		expect(a.channels).toEqual({ in_app: false, push: false, email: true, whatsapp: false });
		expect(a.suppressed).toEqual({ push: "quiet-hours", whatsapp: "quiet-hours" });
	});

	it("is never added to a notification whose entry does not offer it", () => {
		for (const event of [
			"reminder.two_hours",
			"appointment.confirmed",
			"account.invite",
		] as const) {
			const a = applyPrefs({
				...base,
				entry: entry(event),
				hasPhone: true,
				configured: ["whatsapp"],
				prefs: { channels: { reminders: { whatsapp: true } }, quietHours: null },
			});
			expect(a.channels.whatsapp, event).toBe(false);
			expect(a.suppressed.whatsapp, event).toBeUndefined();
		}
	});
});

describe("what the preferences page offers", () => {
	it("a client's reminders offer WhatsApp only where a sender is configured, on by default and never locked", () => {
		expect(kindInfo("client", "reminders").offered).toEqual(["push", "email"]);
		const configured = kindInfo("client", "reminders", ["whatsapp"]);
		expect(configured.offered).toEqual(["push", "email", "whatsapp"]);
		expect(configured.defaults).toContain("whatsapp");
		expect(configured.locked).not.toContain("whatsapp");
	});

	it("no staff kind offers WhatsApp, configured or not", () => {
		for (const kind of [
			"requests",
			"appointments",
			"digests",
			"alerts",
			"security",
			"leave",
		] as const)
			expect(kindInfo("staff", kind, ["whatsapp"]).offered, kind).not.toContain("whatsapp");
	});
});

describe("the catalogue's WhatsApp entries", () => {
	it("every entry that offers WhatsApp is a client's and has an approved template; only the day-before reminder does", () => {
		const offering = CATALOGUE.filter((e) => e.channels.includes("whatsapp"));
		expect(offering.map((e) => `${e.event}:${e.audience}`)).toEqual(["reminder.day_before:client"]);
		for (const e of offering) expect(WHATSAPP_TEMPLATES[e.event], e.event).toBeDefined();
		expect(CHANNELS).toContain("whatsapp");
	});

	it("the template sends the clinic, the date, the time and the address, in that order, as plain text", () => {
		const meta = {
			event: "reminder.day_before" as const,
			audience: "client" as const,
			channels: { in_app: false, push: false, email: false, whatsapp: true },
			brandName: "Psizone",
			theme: "psizone-light" as const,
			timeZone: "Europe/Bucharest",
			siteUrl: "https://psizone.example",
			consoleUrl: "https://clinic.example",
			place: { ...APP_DEFAULTS.psizone.place, address: "Strada\nCernat 126,\t Galați" },
		};
		const template = WHATSAPP_TEMPLATES["reminder.day_before"];
		if (template === undefined) throw new Error("no template");
		const params = { date: "marți, 1 decembrie", time: "10:00" } as Parameters<
			typeof template.parameters
		>[0];
		expect(whatsappTemplateBody(template, params, meta)).toEqual({
			type: "template",
			template: {
				name: "programare_reminder_24h",
				language: { code: "ro" },
				components: [
					{
						type: "body",
						parameters: [
							{ type: "text", text: "Psizone" },
							{ type: "text", text: "marți, 1 decembrie" },
							{ type: "text", text: "10:00" },
							{ type: "text", text: "Strada Cernat 126, Galați" },
						],
					},
				],
			},
		});
	});
});

describe("a client's reminder never carries the therapist", () => {
	it.each([
		"reminder.day_before",
		"reminder.two_hours",
	] as const)("%s drops the therapist's name from its payload, whatever the caller passed", (event) => {
		const parsed = PAYLOADS[event].parse(SAMPLES[event]);
		expect(SAMPLES[event]).toHaveProperty("practitionerName");
		expect(parsed).not.toHaveProperty("practitionerName");
		expect(JSON.stringify(parsed)).not.toContain("Ionescu");
	});

	it("the staff's own appointment messages keep it (their calendar names the therapist)", () => {
		expect(
			PAYLOADS["appointment.conflict"].parse({ ...SAMPLES["appointment.conflict"] }),
		).toHaveProperty("practitionerName");
	});
});

const client: Recipient = {
	audience: "client",
	clientId: "cli_1",
	email: "ana.popescu@example.test",
	name: "Ana",
	phone: "0722 123 456",
	locale: "ro",
};

describe("the notifier with a WhatsApp sender", () => {
	let novu: FakeNovu;
	beforeEach(async () => {
		novu = await startFakeNovu();
	});
	afterEach(async () => {
		await novu.close();
	});

	function build(runtime: { whatsapp?: boolean; emailIntegration?: string }): Notifier {
		return createNotifier({
			novu: { apiUrl: novu.url, secretKey: "sk_test_secret" },
			apps: {
				psizone: {
					settings: { ...APP_DEFAULTS.psizone, quietHours: null },
					siteUrl: "https://psizone.example",
					consoleUrl: "https://clinic.example",
					...runtime,
				},
			},
			outbox: createMemoryOutbox(),
			now: () => NOON,
			log: () => undefined,
		});
	}
	const trigger = () => {
		const t = novu.requests.find((r) => r.path === "/v1/events/trigger");
		if (t === undefined) throw new Error("no trigger");
		return t.body as {
			to: { subscriberId: string; phone?: string };
			payload: Record<string, unknown> & { meta: { channels: Record<string, boolean> } };
			overrides: { email: { integrationIdentifier: string } };
		};
	};

	it("asks for WhatsApp and gives Novu the client's number in E.164, without the therapist", async () => {
		const n = build({ whatsapp: true });
		await n.notify(
			"psizone",
			"reminder.day_before",
			SAMPLES["reminder.day_before"],
			[client],
			"o1",
		);
		expect(await n.drain()).toBe(1);
		const body = trigger();
		expect(body.payload.meta.channels).toEqual({
			in_app: false,
			push: true,
			email: true,
			whatsapp: true,
		});
		expect(body.to.phone).toBe("+40722123456");
		expect(JSON.stringify(body)).not.toContain("Ionescu");
		expect(body.payload).not.toHaveProperty("practitionerName");
	});

	it("without a sender asks for no WhatsApp and still sends the e-mail, through the configured integration", async () => {
		const n = build({ emailIntegration: "plunk-platform" });
		await n.notify(
			"psizone",
			"reminder.day_before",
			SAMPLES["reminder.day_before"],
			[client],
			"o1",
		);
		await n.drain();
		const body = trigger();
		expect(body.payload.meta.channels).not.toHaveProperty("whatsapp");
		expect(body.payload.meta.channels.email).toBe(true);
		expect(body.overrides.email.integrationIdentifier).toBe("plunk-platform");
	});

	it("leaves the integration at the app's own sender when none is configured", async () => {
		const n = build({});
		await n.notify(
			"psizone",
			"reminder.day_before",
			SAMPLES["reminder.day_before"],
			[client],
			"o1",
		);
		await n.drain();
		expect(trigger().overrides.email.integrationIdentifier).toBe("plunk-psizone");
	});

	it("keeps a number it cannot write in E.164 out of Novu, and the WhatsApp off", async () => {
		const n = build({ whatsapp: true });
		await n.notify(
			"psizone",
			"reminder.day_before",
			SAMPLES["reminder.day_before"],
			[{ ...client, phone: "722 123" }],
			"o1",
		);
		await n.drain();
		const body = trigger();
		expect(body.to.phone).toBeUndefined();
		expect(body.payload.meta.channels).not.toHaveProperty("whatsapp");
	});
});

describe("the bridge's day-before workflow", () => {
	function bridge(): Hono {
		const app = new Hono();
		const handler = serve({
			client: new Client({
				secretKey: "sk_test",
				apiUrl: "http://127.0.0.1:1",
				strictAuthentication: false,
			}),
			workflows: workflowsOf("psizone"),
		});
		app.on(["GET", "POST", "OPTIONS"], "/api/novu", (c) => handler(c));
		return app;
	}
	const meta = (whatsapp: boolean) => ({
		event: "reminder.day_before",
		audience: "client",
		channels: { in_app: false, push: true, email: true, whatsapp },
		brandName: "Psizone",
		theme: "psizone-light",
		timeZone: "Europe/Bucharest",
		siteUrl: "https://psizone.example",
		consoleUrl: "https://clinic.example",
		place: APP_DEFAULTS.psizone.place,
	});

	it("has a WhatsApp step after push and e-mail; no other workflow has one", async () => {
		const res = await bridge().request("http://b/api/novu?action=discover");
		const body = (await res.json()) as {
			workflows: Array<{ workflowId: string; steps: Array<{ stepId: string; type: string }> }>;
		};
		const day = body.workflows.find((w) => w.workflowId === "psizone-reminder-day-before-client");
		expect(day?.steps.map((s) => `${s.stepId}:${s.type}`)).toEqual([
			"push:push",
			"email:email",
			"whatsapp:chat",
		]);
		const withChat = body.workflows.filter((w) => w.steps.some((s) => s.type === "chat"));
		expect(withChat.map((w) => w.workflowId)).toEqual(["psizone-reminder-day-before-client"]);
	});

	async function execute(whatsapp: boolean) {
		const res = await bridge().request(
			"http://b/api/novu?action=execute&workflowId=psizone-reminder-day-before-client&stepId=whatsapp",
			{
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					payload: { ...SAMPLES["reminder.day_before"], meta: meta(whatsapp) },
					subscriber: { subscriberId: "s", locale: "ro" },
					controls: {},
					// The steps before it have run (Novu hands the bridge their results).
					state: ["push", "email"].map((stepId) => ({
						stepId,
						outputs: {},
						state: { status: "completed" },
					})),
				}),
			},
		);
		return {
			status: res.status,
			body: (await res.json()) as {
				outputs?: { body?: string };
				providers?: Record<string, unknown>;
				options?: { skip?: boolean };
			},
		};
	}

	it("sends the approved template, naming no therapist", async () => {
		const r = await execute(true);
		expect(r.status).toBe(200);
		expect(r.body.options?.skip).toBe(false);
		const text = JSON.stringify(r.body);
		expect(text).toContain("programare_reminder_24h");
		expect(text).not.toContain("Ionescu");
		expect(r.body.providers?.["whatsapp-business"]).toMatchObject({
			type: "template",
			template: { name: "programare_reminder_24h", language: { code: "ro" } },
		});
	});

	it("is skipped when the delivery did not ask for WhatsApp", async () => {
		const r = await execute(false);
		expect(r.status).toBe(200);
		expect(r.body.options?.skip).toBe(true);
	});
});
