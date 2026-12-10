import type { CalendarOrderType } from "@psi/scheduling-sdk/contract";
import type { AppSlug } from "./schema";

/**
 * The order the clinic arranged its calendar's columns in, the scheduling service's contract as is: the team's and the
 * rooms', by id, the same for everybody who sees the calendar.
 */
export {
	CalendarOrder as CalendarOrderSchema,
	EMPTY_CALENDAR_ORDER,
} from "@psi/scheduling-sdk/contract";
export type CalendarOrder = CalendarOrderType;

/** The order as read: an empty one at revision 0 while nobody arranged it. */
export interface CalendarOrderView {
	revision: number;
	order: CalendarOrder;
}

/** A save from a revision the service has moved past is `stale`; one it refuses is `invalid`; nothing is written either way. */
export type CalendarOrderSave =
	| { ok: true; view: CalendarOrderView }
	| { ok: false; reason: "stale" | "invalid" };

export interface CalendarOrderPort {
	calendarOrder(app: AppSlug): Promise<CalendarOrderView>;
	/** Saves the whole order arranged from `revision`. */
	saveCalendarOrder(
		app: AppSlug,
		revision: number,
		order: CalendarOrder,
	): Promise<CalendarOrderSave>;
}
