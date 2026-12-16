import { CALENDAR_ORDER_MAX } from "@psi/scheduling-sdk/contract";
import { z } from "zod";
import {
	type CalendarOrderPort,
	type CalendarOrderView,
	EMPTY_CALENDAR_ORDER,
} from "./calendar-order-port";
import type { OrgDeps } from "./fake-org";
import type { AppSlug } from "./schema";

/**
 * The service's rules for an order, but for the fake's own ids ("p1"), shorter than the service's: unique, at most
 * CALENDAR_ORDER_MAX.
 */
const Ordered = z
	.array(z.string().min(1).max(64))
	.max(CALENDAR_ORDER_MAX)
	.refine((ids) => new Set(ids).size === ids.length);
const FakeOrderSchema = z.object({ team: Ordered, rooms: Ordered });

/** The column order in the fake: like the service, a whole order saved from the revision it was arranged from. */
export function createFakeCalendarOrder(deps: OrgDeps): CalendarOrderPort {
	const { data, guard, log } = deps;
	const held = new Map<AppSlug, CalendarOrderView>();
	const viewOf = (app: AppSlug): CalendarOrderView =>
		held.get(app) ?? { revision: 0, order: EMPTY_CALENDAR_ORDER };
	return {
		async calendarOrder(app) {
			guard("calendarOrder");
			return viewOf(app);
		},
		async saveCalendarOrder(app, revision, raw) {
			guard("saveCalendarOrder");
			const parsed = FakeOrderSchema.safeParse(raw);
			if (!parsed.success) return { ok: false, reason: "invalid" };
			if (revision !== viewOf(app).revision) return { ok: false, reason: "stale" };
			const view = { revision: revision + 1, order: parsed.data };
			held.set(app, view);
			log(data(app), "console", "calendar.order", `revision ${view.revision}`);
			return { ok: true, view };
		},
	};
}
