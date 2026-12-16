import { z } from "zod/v4";
import { Id, Ms, Subject } from "./primitives";

/** The most columns one order names (far beyond a clinic's team or rooms). */
export const CALENDAR_ORDER_MAX = 200;

const Ordered = z
	.array(Id)
	.max(CALENDAR_ORDER_MAX)
	.refine((ids) => new Set(ids).size === ids.length, "a column named twice");

/**
 * The order the clinic arranged its calendar's columns in, the same for everybody: the team's (people, by id) and the
 * rooms' (by id). A column it does not name comes after those it does, in name order (someone new is last until they
 * are moved); a name that is no longer a column (someone left, a room closed) is passed over, never an error.
 */
export const CalendarOrder = z.object({ team: Ordered, rooms: Ordered });
export type CalendarOrderType = z.output<typeof CalendarOrder>;

/** An order nobody arranged: every column in name order. */
export const EMPTY_CALENDAR_ORDER: CalendarOrderType = { team: [], rooms: [] };

/** What an app has stored: nothing yet (revision 0), or the order with who saved it last and when. */
export const CalendarOrderDoc = z.object({
	revision: z.number().int().min(0),
	order: CalendarOrder.optional(),
	updatedAt: Ms.optional(),
	updatedBy: Subject.optional(),
});

/**
 * A save carries the whole order and the revision it was arranged from. The stored one moving on is a 409 (`conflict`,
 * detail `reason: "stale"` and the stored `revision`), never an overwrite; a save stores revision + 1.
 */
export const CalendarOrderPut = z.object({
	revision: z.number().int().min(0),
	order: CalendarOrder,
});
