import type { Ctx } from "../lib/context";
import { todayIso } from "../lib/dates";
import { type CalendarOrder, EMPTY_CALENDAR_ORDER } from "../port/calendar-order-port";
import type { CalendarData } from "../port/port";
import type { Appointment } from "../port/schema";
import type { ClientFlag } from "../port/schema-clinical";
import { arranged } from "./calendar-order";
import { type CalendarQuery, columnSetOf, columnsFor, placeOf, rangeFor } from "./calendar-query";

export interface CalendarView {
	data: CalendarData | null;
	/** The month's visits counted per day (the month grid reads counts, never its visits); null on the day and week. */
	days: ReadonlyMap<string, number> | null;
	failed: boolean;
}

/**
 * The flags of the clients on the tiles: blacklist for who may see it, the newest pinned note for who may read its
 * category. A refusal or a service that keeps no notes yet leaves the tiles plain, never the calendar broken.
 */
async function flagsFor(
	ctx: Ctx,
	appointments: ReadonlyArray<Appointment>,
): Promise<Readonly<Record<string, ClientFlag>>> {
	if (!ctx.can.any("blacklist_view", "clients_view")) return {};
	const ids = [...new Set(appointments.flatMap((a) => (a.clientId === null ? [] : [a.clientId])))];
	if (ids.length === 0) return {};
	try {
		const flags = await ctx.port.clientFlags(ctx.app, ids);
		return Object.fromEntries(
			Object.entries(flags).map(([id, f]) => [
				id,
				{
					blacklist: ctx.can.has("blacklist_view") ? f.blacklist : null,
					pinned:
						f.pinned === null || (f.pinned.category === "clinical" && !ctx.can.group("clinical"))
							? null
							: f.pinned,
				},
			]),
		);
	} catch {
		return {};
	}
}

/**
 * Whose each visit is, by the name of its calendar: what a room's column does not say. A catalogue the person may not
 * read leaves the tiles without it, never the calendar broken.
 */
async function whoseVisits(
	ctx: Ctx,
	appointments: ReadonlyArray<Appointment>,
): Promise<Readonly<Record<string, string>>> {
	if (appointments.length === 0) return {};
	try {
		const names = new Map((await ctx.port.columns(ctx.app)).map((c) => [c.id, c.name]));
		return Object.fromEntries(
			appointments.flatMap((a) => {
				const name = names.get(a.columnId);
				return name === undefined ? [] : [[a.id, name]];
			}),
		);
	} catch {
		return {};
	}
}

/** The clinic's column order; one that cannot be read leaves the columns in name order, never the calendar broken. */
export async function orderOf(ctx: Ctx): Promise<CalendarOrder> {
	try {
		return (await ctx.port.calendarOrder(ctx.app)).order;
	} catch {
		return EMPTY_CALENDAR_ORDER;
	}
}

/** The month: the counts per day and the calendars' names (for the print sheet), no visit read one by one. */
async function loadMonth(ctx: Ctx, from: string, to: string): Promise<CalendarView> {
	const [days, columns] = await Promise.all([
		ctx.port.calendarSummary(ctx.app, from, to),
		ctx.port.columns(ctx.app).catch(() => []),
	]);
	return {
		data: { columns, appointments: [], clients: [], services: [] },
		days: new Map(days.map((d) => [d.date, d.count])),
		failed: false,
	};
}

/** The calendar's data for a query, as the grid shows it (an error is a state of the grid, not a crash). */
export async function loadCalendar(ctx: Ctx, query: CalendarQuery): Promise<CalendarView> {
	const date = query.date === "" ? todayIso() : query.date;
	const { from, to } = rangeFor(query.view, date);
	try {
		if (query.view === "month") return await loadMonth(ctx, from, to);
		// The week draws one calendar (the chosen one, else the clinic's first): only its visits are read, the others named.
		const set = columnSetOf(query.cat);
		const order = await orderOf(ctx);
		const list = set === "rooms" ? order.rooms : order.team;
		const all = await ctx.port.calendar(
			ctx.app,
			from,
			to,
			query.view === "week"
				? { column: query.col ?? list[0] ?? null, show: (c) => columnsFor(query.cat, c) }
				: undefined,
			set,
		);
		const fitting = arranged(
			all.columns.filter((c) => columnsFor(query.cat, c)),
			list,
		);
		const place = placeOf(query.cat, new Set(fitting.map((c) => c.id)));
		const placed: Record<string, string> = {};
		for (const a of all.appointments) {
			const at = place(a);
			if (at !== undefined) placed[a.id] = at;
		}
		const appointments = all.appointments.filter((a) => placed[a.id] !== undefined);
		const holding = new Set(Object.values(placed));
		// A room no booking may use is a column only on the days something is held in it: nothing drawn is ever hidden.
		const columns = fitting.filter(
			(c) => c.kind !== "room" || c.bookable !== false || holding.has(c.id),
		);
		return {
			data: {
				...all,
				columns,
				appointments,
				placed,
				...(set === "rooms" ? { who: await whoseVisits(ctx, appointments) } : {}),
				flags: await flagsFor(ctx, appointments),
			},
			days: null,
			failed: false,
		};
	} catch {
		return { data: null, days: null, failed: true };
	}
}
