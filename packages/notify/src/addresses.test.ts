import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { deliverableEmail } from "./addresses";
import { APP_DEFAULTS } from "./apps";
import type { DeliveryEvent } from "./delivery";
import { createNotifier, type Recipient } from "./notify";
import { createMemoryOutbox } from "./outbox";
import { type FakeNovu, startFakeNovu } from "./testing/fake-novu";
import { SAMPLES } from "./testing/samples";

describe("deliverableEmail: an address mail can reach at all", () => {
	it.each([
		"parinte@psizone.ro",
		"a.b+c@gmail.com",
		"someone@mail.example.co.uk",
		"x@testing.ro",
		"x@invalid.ro",
		"x@example.com.ro",
	])("%s is deliverable", (address) => {
		expect(deliverableEmail(address)).toBe(true);
	});

	it.each([
		["client1@exemplu.invalid", "the anonymized data's own domain"],
		["CLIENT1@EXEMPLU.INVALID", "in capitals"],
		["a@b.invalid.", "with the root dot"],
		["ana@example.test", ".test"],
		["ana@x.example", ".example"],
		["ana@localhost", "localhost"],
		["ana@box.localhost", ".localhost"],
		["ana@example.com", "example.com"],
		["ana@mail.example.org", "a subdomain of example.org"],
		["ana@example.net", "example.net"],
		["no-at-sign", "no @"],
		["@psizone.ro", "no local part"],
		["ana@", "no domain"],
	])("%s is not (%s)", (address) => {
		expect(deliverableEmail(address)).toBe(false);
	});
});

describe("the notifier's deliverability policy", () => {
	let novu: FakeNovu;
	let steps: DeliveryEvent[];
	beforeEach(async () => {
		novu = await startFakeNovu();
		steps = [];
	});
	afterEach(async () => {
		await novu.close();
	});
	const build = (deliverable?: (email: string) => boolean) =>
		createNotifier({
			novu: { apiUrl: novu.url, secretKey: "sk_test_secret" },
			apps: {
				psizone: {
					settings: { ...APP_DEFAULTS.psizone, quietHours: null },
					siteUrl: "https://psizone.example",
					consoleUrl: "https://clinic.example",
				},
			},
			outbox: createMemoryOutbox(),
			deliveries: {
				record: (e) => {
					steps.push(e);
					return Promise.resolve();
				},
			},
			log: () => undefined,
			...(deliverable === undefined ? {} : { deliverable }),
		});
	const client = (email: string): Extract<Recipient, { audience: "client" }> => ({
		audience: "client",
		clientId: "cli_1",
		email,
		name: "Synthetic",
		locale: "ro",
	});
	const triggered = () =>
		novu.requests
			.filter((r) => r.path === "/v1/events/trigger")
			.map(
				(r) =>
					r.body as {
						to: { email?: string };
						payload: { meta: { channels: Record<string, boolean> } };
					},
			);

	it("an address it refuses is no address: Novu never sees it, and the e-mail is suppressed as such", async () => {
		const n = build(deliverableEmail);
		await n.notify("psizone", "reminder.day_before", SAMPLES["reminder.day_before"], [
			client("client1@exemplu.invalid"),
		]);
		await n.drain();
		const [t] = triggered();
		expect(t?.to.email).toBeUndefined();
		expect(t?.payload.meta.channels.email).toBe(false);
		expect(JSON.stringify(novu.requests)).not.toContain("exemplu.invalid");
		expect(steps.find((s) => s.status === "queued")?.suppressed).toEqual({ email: "no-address" });
	});

	it("a deliverable address goes as before", async () => {
		const n = build(deliverableEmail);
		await n.notify("psizone", "reminder.day_before", SAMPLES["reminder.day_before"], [
			client("parinte@psizone.ro"),
		]);
		await n.drain();
		expect(triggered()[0]?.to.email).toBe("parinte@psizone.ro");
		expect(triggered()[0]?.payload.meta.channels.email).toBe(true);
	});

	it("without a policy every address is used", async () => {
		const n = build();
		await n.notify("psizone", "reminder.day_before", SAMPLES["reminder.day_before"], [
			client("client1@exemplu.invalid"),
		]);
		await n.drain();
		expect(triggered()[0]?.to.email).toBe("client1@exemplu.invalid");
	});

	it("keeps an undeliverable address out of the subscriber it upserts", async () => {
		const n = build(deliverableEmail);
		await n.upsertSubscriber("psizone", client("client1@exemplu.invalid"));
		expect(JSON.stringify(novu.requests)).not.toContain("exemplu.invalid");
	});
});
