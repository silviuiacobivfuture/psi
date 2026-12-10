import { DEFAULT_SETTINGS } from "@psi/scheduling-sdk/contract";
import { ASSISTANT_HAPPY } from "./happy-assistant";
import { AVAILABILITY_HAPPY } from "./happy-availability";
import { asSite, bookAs, freeSlots, mineOf } from "./testing/booking";
import { suggestionFor } from "./testing/links";
import type { Populated } from "./testing/populate";
import { HOUR, NOW, type Reply } from "./testing/world";

/**
 * The happy paths of the routes added after the first table, one file per area so no file passes its size. The key set is
 * the type: `happy.test.ts` demands a case for every route of the contract that is neither a stream nor here.
 */
export type Case = (w: Populated) => Promise<Reply>;
const A = "/v1/apps/psizone";
export const olga = (w: Populated, method: string, path: string, body?: unknown): Promise<Reply> =>
	w.call("olga", method, `${A}${path}`, body);

/** A plan with one floor, edited from `revision`. */
export const planAt = (revision: number) => ({
	doc: {
		version: 1,
		revision,
		width: 300,
		height: 200,
		northDeg: 0,
		floors: [{ id: "f1", name: "Parter", shapes: [] }],
	},
});

/** A flag on a phone number of its own, so a case never meets another's entry. */
let flagged = 0;
const flag = async (w: Populated, over: Record<string, unknown> = {}): Promise<string> => {
	flagged += 1;
	const made = await olga(w, "POST", "/blacklist", {
		phone: `+4072000${String(1000 + flagged)}`,
		reason: "synthetic reason",
		category: "other",
		severity: "warn",
		...over,
	});
	return String(made.json.id);
};

/** A finished appointment of its own (days in the past), so a feedback link can be issued for it. */
let finished = 0;
const finishedVisit = async (w: Populated): Promise<string> => {
	finished += 1;
	const start = NOW - (10 + finished) * 24 * HOUR;
	const made = await olga(w, "POST", "/appointments", {
		practitionerId: w.ids.elena,
		clientId: w.ids.c2,
		start,
		end: start + HOUR,
	});
	return String(made.json.id);
};
const link = async (w: Populated): Promise<string> =>
	String((await olga(w, "POST", "/feedback/links", { visit: await finishedVisit(w) })).json.token);
const rated = async (w: Populated): Promise<string> => {
	const sent = await w.callKey("psizone-web", "POST", `${A}/feedback/by-link`, {
		token: await link(w),
		rating: 5,
		text: "synthetic praise",
		consentContact: true,
		contact: { name: "Parent Test", email: "parent@example.test" },
	});
	return String(sent.json.id);
};

/** A client with an e-mail of their own, so an invitation has somewhere to go and never meets another case's. */
let reachable = 0;
const inviteable = async (w: Populated): Promise<string> => {
	reachable += 1;
	const made = await olga(w, "POST", "/clients", {
		name: `Invitee ${reachable}`,
		contact: { email: `invitee${reachable}@example.test` },
	});
	return String(made.json.id);
};
const invited = async (w: Populated): Promise<string> => {
	const id = await inviteable(w);
	await olga(w, "POST", `/clients/${id}/invite`, { contact: "client", locale: "ro" });
	return id;
};
const visitorKey = (w: Populated, method: string, path: string, body?: unknown): Promise<Reply> =>
	w.callKey("psizone-web", method, `${A}${path}`, body, { "x-psi-subject": "visitor-prefs" });

export const EXTRA_HAPPY = {
	...AVAILABILITY_HAPPY,
	...ASSISTANT_HAPPY,
	"files.rename": (w) => olga(w, "PATCH", `/files/${w.ids.file}`, { name: "renamed.pdf" }),
	"visitor.mineReschedule": async (w) => {
		await bookAs(w, "visitor-move");
		const [row] = await mineOf(w, "visitor-move");
		const target = (await freeSlots(w, NOW + 4 * 24 * HOUR)).find(
			(s) =>
				s.start !== row?.start &&
				s.modes.includes("onsite") &&
				s.practitioner === row?.practitioner,
		);
		return asSite(
			w,
			"POST",
			`/me/appointments/${row?.id}/reschedule`,
			{ start: target?.start, mode: "onsite" },
			"visitor-move",
		);
	},
	"me.settings": (w) => olga(w, "GET", "/me/settings"),
	"me.saveSettings": (w) => olga(w, "PUT", "/me/settings", { ...DEFAULT_SETTINGS, theme: "dark" }),
	"accountLinks.list": async (w) => {
		await suggestionFor(w, "happy-link-list");
		return olga(w, "GET", "/account-links");
	},
	"accountLinks.confirm": async (w) => {
		const s = await suggestionFor(w, "happy-link-confirm");
		return olga(w, "POST", `/account-links/${s.id}/confirm`, { clientId: s.clientId });
	},
	"accountLinks.dismiss": async (w) => {
		const s = await suggestionFor(w, "happy-link-dismiss");
		return olga(w, "POST", `/account-links/${s.id}/dismiss`);
	},
	"invites.get": async (w) => olga(w, "GET", `/clients/${await invited(w)}/invite`),
	"invites.preview": async (w) =>
		olga(w, "GET", `/clients/${await inviteable(w)}/invite/preview?contact=client`),
	"invites.send": async (w) =>
		olga(w, "POST", `/clients/${await inviteable(w)}/invite`, { contact: "client", locale: "en" }),
	"invites.resend": async (w) => {
		const id = await invited(w);
		w.clock.now += 61_000;
		return olga(w, "POST", `/clients/${id}/invite/resend`, {});
	},
	"invites.revoke": async (w) => olga(w, "DELETE", `/clients/${await invited(w)}/invite`),
	"staff.search": (w) => {
		w.staff.seed("happy.search@example.test", "Happy Search");
		return olga(w, "GET", "/staff-accounts?q=happy");
	},
	// Handed over and handed back: the world's Owner stays its Owner for the cases that follow.
	"ownership.transfer": async (w) => {
		await olga(w, "POST", "/ownership", { to: "nina" });
		return w.call("nina", "POST", `${A}/ownership`, { to: "olga" });
	},
	"staff.link": async (w) => {
		const made = await olga(w, "POST", "/staff-accounts", {
			email: "happy.link@example.test",
			displayName: "Happy Link",
			roles: [],
		});
		const subject = (made.json.member as { subject: string }).subject;
		return olga(w, "POST", `/members/${subject}/sign-in-link`, {});
	},
	"staff.invite": (w) =>
		olga(w, "POST", "/staff-accounts", {
			email: "happy.invite@example.test",
			displayName: "Happy Invite",
			roles: [],
		}),
	"notifications.deliveries": (w) => olga(w, "GET", "/notifications/deliveries"),
	"me.notifications": (w) => olga(w, "GET", "/me/notifications"),
	"me.notificationsSave": (w) =>
		olga(w, "PUT", "/me/notifications", {
			channels: { requests: { push: false } },
			quietHours: { start: "21:00", end: "08:00", timeZone: "Europe/Bucharest" },
		}),
	"visitor.notifications": (w) => visitorKey(w, "GET", "/me/account/notifications"),
	"visitor.notificationsSave": (w) =>
		visitorKey(w, "PUT", "/me/account/notifications", {
			channels: { reminders: { email: false } },
			quietHours: null,
		}),
	"floorPlan.get": (w) => olga(w, "GET", "/floor-plan"),
	"floorPlan.put": (w) => olga(w, "PUT", "/floor-plan", planAt(0)),
	"orgProfile.get": (w) => olga(w, "GET", "/org-profile"),
	"orgProfile.put": (w) =>
		olga(w, "PUT", "/org-profile", { revision: 0, profile: { phones: [], hours: [] } }),
	"calendarOrder.get": (w) => olga(w, "GET", "/calendar-order"),
	"calendarOrder.put": (w) =>
		olga(w, "PUT", "/calendar-order", { revision: 0, order: { team: [], rooms: [] } }),
	"visitor.contact": (w) => w.callKey("psizone-web", "GET", `${A}/book/contact`),
	"blacklist.list": (w) => olga(w, "GET", "/blacklist"),
	"blacklist.create": (w) =>
		olga(w, "POST", "/blacklist", {
			phone: "+40721000001",
			reason: "synthetic reason",
			category: "no_show_repeated",
			severity: "warn",
		}),
	"blacklist.get": async (w) => olga(w, "GET", `/blacklist/${await flag(w)}`),
	"blacklist.update": async (w) =>
		olga(w, "PATCH", `/blacklist/${await flag(w)}`, { severity: "block_online" }),
	"blacklist.remove": async (w) => olga(w, "DELETE", `/blacklist/${await flag(w)}`),
	"blacklist.check": (w) => olga(w, "GET", "/blacklist/check?phone=%2B40721000001"),
	"blacklist.events": (w) => olga(w, "GET", "/blacklist/events"),
	"feedback.issueLink": async (w) =>
		olga(w, "POST", "/feedback/links", { visit: await finishedVisit(w) }),
	"feedback.linkInspect": async (w) =>
		w.callKey(
			"psizone-web",
			"GET",
			`${A}/feedback/by-link?token=${encodeURIComponent(await link(w))}`,
		),
	"feedback.linkSubmit": async (w) =>
		w.callKey("psizone-web", "POST", `${A}/feedback/by-link`, {
			token: await link(w),
			rating: 4,
			text: "synthetic note",
			consentContact: false,
		}),
	"feedback.list": (w) => olga(w, "GET", "/feedback"),
	"feedback.get": async (w) => olga(w, "GET", `/feedback/${await rated(w)}`),
	"feedback.reply": async (w) =>
		olga(w, "POST", `/feedback/${await rated(w)}/replies`, { text: "synthetic answer" }),
	"feedback.setStatus": async (w) =>
		olga(w, "POST", `/feedback/${await rated(w)}/status`, { event: "read" }),
} satisfies Record<string, Case>;
export type ExtraId = keyof typeof EXTRA_HAPPY;
