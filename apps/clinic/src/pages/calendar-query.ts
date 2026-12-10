import { z } from "zod";
import { addDays, monthStart, weekStart } from "../lib/dates";
import type { ColumnSet } from "../port/port";
import { type Appointment, type Column, IsoDateSchema } from "../port/schema";

export const ViewSchema = z.enum(["day", "week", "month"]);
export type View = z.infer<typeof ViewSchema>;

/** The two tables of the day: the team (a column per person) and the rooms (a column per room, therapy and neuro alike). */
export const CATEGORY_FILTERS = ["team", "rooms"] as const;
export type CategoryFilter = (typeof CATEGORY_FILTERS)[number];
/**
 * The filter an address asks for. The rooms were once two tabs (`therapy`, `neuro`) and the team and the rooms a third
 * (`all`): a bookmark of those still opens a table — the rooms, or the team — never the team by accident of a typo.
 */
const CategoryFilterSchema = z.preprocess(
	(v) => (v === "therapy" || v === "neuro" ? "rooms" : v === "all" ? "team" : v),
	z.enum(CATEGORY_FILTERS).catch("team"),
);

export const CalendarQuerySchema = z.object({
	view: ViewSchema.catch("day"),
	date: IsoDateSchema.catch(""),
	col: z.string().optional(),
	new: z.string().optional(),
	time: z
		.string()
		.regex(/^\d{2}:\d{2}$/)
		.optional(),
	appt: z.string().max(40).optional(),
	/** A client to start the new appointment with. */
	client: z.string().max(40).optional(),
	/** Which columns: the team (people, devices, groups) or the rooms. */
	cat: CategoryFilterSchema,
});
export type CalendarQuery = z.infer<typeof CalendarQuerySchema>;

/** The columns a filter shows: the rooms table shows rooms, the team everything else. */
export function columnsFor(cat: CategoryFilter, c: Column): boolean {
	return cat === "rooms" ? c.kind === "room" : c.kind !== "room";
}

/** Which of the service's column sets a filter reads. */
export const columnSetOf = (cat: CategoryFilter): ColumnSet => (cat === "rooms" ? "rooms" : "team");

/**
 * The column a visit is drawn in, among the columns shown: on the team, its calendar; on the rooms table, the room it is
 * held in (a visit booked on a room's own column is in that room). Undefined: on none of them (a visit with no room).
 */
export function placeOf(
	cat: CategoryFilter,
	shown: ReadonlySet<string>,
): (a: Appointment) => string | undefined {
	if (cat === "team") return (a) => (shown.has(a.columnId) ? a.columnId : undefined);
	return (a) => (shown.has(a.columnId) ? a.columnId : a.resourceIds.find((id) => shown.has(id)));
}

export function rangeFor(view: View, date: string): { from: string; to: string } {
	if (view === "day") return { from: date, to: date };
	if (view === "week") return { from: weekStart(date), to: addDays(weekStart(date), 6) };
	const start = weekStart(monthStart(date));
	return { from: start, to: addDays(start, 41) };
}
