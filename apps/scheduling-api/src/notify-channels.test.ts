import { NO_PREFS } from "@psi/notify";
import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "./config";
import { checkPrefs, prefsView } from "./engagement/prefs";
import { configuredChannels, emailIntegration } from "./notify-channels";

const ENV: Record<string, string> = {
	OIDC_ISSUERS: JSON.stringify([
		{ issuer: "https://auth.test/application/o/clinic/", audiences: ["c"] },
	]),
	CLINIC_MASTER_KEY: "ab".repeat(32),
};

describe("NOTIFY_EMAIL_SENDERS and NOTIFY_WHATSAPP: the senders this environment's Novu has", () => {
	it("unset: each app's mail leaves through its own sender, and no app offers WhatsApp", () => {
		const c = loadConfig(ENV);
		expect(c.channels).toEqual({ emailSenders: {}, whatsapp: [] });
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
