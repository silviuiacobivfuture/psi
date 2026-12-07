import type { AppKey } from "@psi/notify";
import { beforeEach, describe, expect, it } from "vitest";
import { createScheduler } from "./engagement/scheduler";
import type { Notification, NotifyPort } from "./ports/notify";
import { createWorld, type Populated } from "./testing/populate";
import { HOUR, NOW } from "./testing/world";

/**
 * The day-before reminder as the clinic asked for it (INBUNATATI-2): every live session that existed at its moment is
 * reminded once, a day before, and the desk's own switch is honoured. Named cases:
 *
 *  1. booked a day and a few minutes ahead → reminded at the mark (the clinic's acceptance test)
 *  2. booked just inside the day → not reminded (its confirmation was the notice)
 *  3. switched off by the desk → neither reminded nor reported as failed; switched on again → reminded
 *  4. a second replica, or the service after a restart → the reminder already sent is not sent again
 *  5. a client with only a phone → reminded where the app has a WhatsApp sender, the desk told where it has none
 *  6. a number WhatsApp cannot reach → the desk is told, as with no contact at all
 */
const A = "/v1/apps/psizone";
const DAY = 24 * HOUR;
const MINUTE = 60_000;
let w: Populated;
let calls: Notification[];

const port: NotifyPort = {
	notify(n) {
		calls.push(n);
		return Promise.resolve();
	},
	syncPerson: () => Promise.resolve(),
};
const scheduler = (whatsapp: ReadonlyArray<AppKey> = []) =>
	createScheduler({
		store: w.store,
		port,
		clock: () => w.clock.now,
		log: (e) => w.logs.push(e),
		whatsapp,
	});
const events = (event: string, appointmentId: string) =>
	calls.filter(
		(c) => c.app === "psizone" && c.event === event && c.payload.appointmentId === appointmentId,
	);

beforeEach(async () => {
	w = await createWorld();
	calls = [];
});

/** Books a session at the clock's current time (so `createdAt` is "now"). */
async function book(start: number, clientId: string = w.ids.c1): Promise<string> {
	const made = await w.call("olga", "POST", `${A}/appointments`, {
		practitionerId: w.ids.elena,
		clientId,
		start,
		end: start + HOUR,
	});
	if (made.status !== 200) throw new Error(`book ${made.status} ${JSON.stringify(made.json)}`);
	return String(made.json.id);
}

async function clientWith(contact: Record<string, string>): Promise<string> {
	const made = await w.call("olga", "POST", `${A}/clients`, { name: "Synthetic Parent", contact });
	if (made.status !== 200) throw new Error(`client ${made.status}`);
	return String(made.json.id);
}

/** Ticks at each instant, in order. */
async function tickAt(s: ReturnType<typeof scheduler>, ...instants: number[]): Promise<void> {
	for (const t of instants) {
		w.clock.now = t;
		await s.tick();
	}
}

describe("the day-before reminder", () => {
	it("1. a session booked a day and a few minutes ahead is reminded at the mark, once", async () => {
		const start = NOW + DAY + 5 * MINUTE;
		const id = await book(start);
		const s = scheduler();
		await tickAt(s, NOW, start - DAY - MINUTE);
		expect(events("reminder.day_before", id)).toHaveLength(0);
		await tickAt(s, start - DAY + 1000, start - DAY + MINUTE, start - 3 * HOUR);
		expect(events("reminder.day_before", id)).toEqual([
			expect.objectContaining({
				payload: { appointmentId: id, start },
				to: { kind: "client", clientId: w.ids.c1 },
			}),
		]);
	});

	it("2. a session booked inside the day is not reminded: its confirmation was the notice", async () => {
		const start = NOW + DAY - MINUTE;
		const id = await book(start);
		await tickAt(scheduler(), NOW, NOW + HOUR, start - 3 * HOUR);
		expect(events("reminder.day_before", id)).toHaveLength(0);
		expect(events("reminder.failed", id)).toHaveLength(0);
	});

	it("3. switched off by the desk, nobody is reminded or told it failed; switched on again, it is reminded", async () => {
		const start = NOW + 3 * DAY;
		const id = await book(start);
		expect(
			(await w.call("olga", "PATCH", `${A}/appointments/${id}`, { remind: false })).status,
		).toBe(200);
		const s = scheduler();
		await tickAt(s, start - DAY + 1000, start - 20 * HOUR);
		expect(events("reminder.day_before", id)).toHaveLength(0);
		expect(events("reminder.failed", id)).toHaveLength(0);
		expect(
			(await w.call("olga", "PATCH", `${A}/appointments/${id}`, { remind: true })).status,
		).toBe(200);
		await tickAt(s, start - 19 * HOUR);
		expect(events("reminder.day_before", id)).toHaveLength(1);
	});

	it("4. a second replica, or the service after a restart, does not send it again", async () => {
		const start = NOW + 3 * DAY;
		const id = await book(start);
		await tickAt(scheduler(), start - DAY + 1000);
		await tickAt(scheduler(), start - DAY + 2000, start - 12 * HOUR);
		await tickAt(scheduler(), start - 6 * HOUR);
		expect(events("reminder.day_before", id)).toHaveLength(1);
	});

	it("5. a client with only a phone is reminded where the app has a WhatsApp sender, and the desk told where it has none", async () => {
		const phoneOnly = await clientWith({ phone: "0722 123 456" });
		const start = NOW + 3 * DAY;
		const id = await book(start, phoneOnly);
		await tickAt(scheduler(["psizone"]), start - DAY + 1000);
		expect(events("reminder.day_before", id)).toHaveLength(1);
		expect(events("reminder.failed", id)).toHaveLength(0);

		const other = await clientWith({ phone: "0733 222 111" });
		const later = start + 2 * HOUR;
		w.clock.now = NOW;
		const id2 = await book(later, other);
		await tickAt(scheduler(["hemisync"]), later - DAY + 1000);
		expect(events("reminder.day_before", id2)).toHaveLength(0);
		expect(events("reminder.failed", id2)).toEqual([
			expect.objectContaining({ payload: { appointmentId: id2, reason: "no_contact" } }),
		]);
	});

	it("6. a number WhatsApp cannot reach counts as no contact", async () => {
		const bad = await clientWith({ phone: "722 123" });
		const start = NOW + 3 * DAY;
		const id = await book(start, bad);
		await tickAt(scheduler(["psizone"]), start - DAY + 1000);
		expect(events("reminder.day_before", id)).toHaveLength(0);
		expect(events("reminder.failed", id)).toHaveLength(1);
	});
});
