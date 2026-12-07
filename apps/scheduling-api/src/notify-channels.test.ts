import { NO_PREFS } from "@psi/notify";
import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "./config";
import { checkPrefs, prefsView } from "./engagement/prefs";
import { configuredChannels, emailIntegration, emailPolicy } from "./notify-channels";

const ENV: Record<string, string> = {
	OIDC_ISSUERS: JSON.stringify([
		{ issuer: "https://auth.test/application/o/clinic/", audiences: ["c"] },
	]),
	CLINIC_MASTER_KEY: "ab".repeat(32),
};

describe("NOTIFY_EMAIL_SENDERS and NOTIFY_WHATSAPP: the senders this environment's Novu has", () => {
	it("unset: each app's mail leaves through its own sender, and no app offers WhatsApp", () => {
		const c = loadConfig(ENV);
		expect(c.channels).toEqual({ emailSenders: {}, whatsapp: [], emailOnly: [] });
		expect(emailIntegration(c.channels, "psizone")).toBe("plunk-psizone");
		expect(emailIntegration(c.channels, "hemisync")).toBe("plunk-hemisync");
		expect(configuredChannels(c.channels, "psizone")).toEqual([]);
	});

	it("names a sender per app, and the apps that have a WhatsApp sender", () => {
		const c = loadConfig({
			...ENV,
			NOTIFY_EMAIL_SENDERS: " psizone=platform , hemisync=platform ",
			NOTIFY_WHATSAPP: "psizone",
		});
		expect(emailIntegration(c.channels, "psizone")).toBe("plunk-platform");
		expect(emailIntegration(c.channels, "hemisync")).toBe("plunk-platform");
		expect(configuredChannels(c.channels, "psizone")).toEqual(["whatsapp"]);
		expect(configuredChannels(c.channels, "hemisync")).toEqual([]);
		expect(configuredChannels(c.channels, "not-an-app")).toEqual([]);
	});

	it.each([
		["NOTIFY_EMAIL_SENDERS", "psizone", "no sender"],
		["NOTIFY_EMAIL_SENDERS", "psizone=", "an empty sender"],
		["NOTIFY_EMAIL_SENDERS", "nobody=platform", "an unknown app"],
		["NOTIFY_EMAIL_SENDERS", "psizone=Platform", "a sender key out of shape"],
		["NOTIFY_EMAIL_SENDERS", "psizone=platform=x", "a stray part"],
		["NOTIFY_EMAIL_SENDERS", "psizone=platform,psizone=polaris", "an app named twice"],
		["NOTIFY_WHATSAPP", "psizone,nobody", "an unknown app"],
		["NOTIFY_WHATSAPP", "psizone,psizone", "an app named twice"],
		["NOTIFY_EMAIL_ONLY", "psizone.ro", "a domain without its @"],
		["NOTIFY_EMAIL_ONLY", "@PSIZONE.RO", "capitals"],
		["NOTIFY_EMAIL_ONLY", "a b@psizone.ro", "a space"],
		["NOTIFY_EMAIL_ONLY", "@localhost", "no dot in the domain"],
	])("%s=%j is refused at start, naming the setting (%s)", (name, value) => {
		expect(() => loadConfig({ ...ENV, [name]: value })).toThrow(ConfigError);
		expect(() => loadConfig({ ...ENV, [name]: value })).toThrow(name);
	});
});

describe("a client's WhatsApp switch, on the preferences page", () => {
	const prefs = { channels: { reminders: { whatsapp: false } }, quietHours: null };

	it("is offered, and can be saved, only where the app has a WhatsApp sender", () => {
		expect(
			prefsView("client", NO_PREFS, []).kinds.find((k) => k.kind === "reminders")?.offered,
		).toEqual(["push", "email"]);
		expect(
			prefsView("client", NO_PREFS, ["whatsapp"]).kinds.find((k) => k.kind === "reminders")
				?.offered,
		).toEqual(["push", "email", "whatsapp"]);
		expect(() => checkPrefs("client", prefs, ["whatsapp"])).not.toThrow();
	});

	it("is refused where there is none, naming the kind and the channel", () => {
		try {
			checkPrefs("client", prefs, []);
			expect.unreachable("a switch for a channel that is not offered was accepted");
		} catch (error) {
			expect(error).toMatchObject({
				detail: { reason: "not_offered", kind: "reminders", channel: "whatsapp" },
			});
		}
	});

	it("is never offered to the team", () => {
		for (const k of prefsView("staff", NO_PREFS, ["whatsapp"]).kinds)
			expect(k.offered, k.kind).not.toContain("whatsapp");
		expect(() =>
			checkPrefs("staff", { channels: { appointments: { whatsapp: true } }, quietHours: null }, [
				"whatsapp",
			]),
		).toThrow();
	});
});

describe("NOTIFY_EMAIL_ONLY: which addresses this environment mails", () => {
	it("unset (production): every deliverable address, never a reserved domain", () => {
		const may = emailPolicy(loadConfig(ENV).channels);
		expect(may("parinte@gmail.com")).toBe(true);
		expect(may("Daniela@iCloud.com")).toBe(true);
		expect(may("client1@exemplu.invalid")).toBe(false);
	});

	it("set (dev): only the named addresses and domains, whatever their case; a reserved domain still never", () => {
		const may = emailPolicy(
			loadConfig({ ...ENV, NOTIFY_EMAIL_ONLY: "@psizone.ro, tester@gmail.com" }).channels,
		);
		expect(may("silviu@psizone.ro")).toBe(true);
		expect(may("Silviu@PSIZONE.ro")).toBe(true);
		expect(may("tester@gmail.com")).toBe(true);
		expect(may("someone@icloud.com")).toBe(false);
		expect(may("other@gmail.com")).toBe(false);
		expect(may("x@sub.psizone.ro")).toBe(false);
		expect(may("x@psizone.ro.evil.com")).toBe(false);
		expect(may("client1@exemplu.invalid")).toBe(false);
	});
});
