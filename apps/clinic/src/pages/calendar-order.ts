import type { Ctx } from "../lib/context";

/** Who may arrange the columns: who may edit the calendars app-wide (owner, administrator, reception). */
export const canArrange = (ctx: Ctx): boolean =>
	ctx.can.write("calendars_edit") && !ctx.can.narrowed("calendars_edit");

/**
 * The clinic's order of its calendar's columns, applied: the columns the order names come first, in its order; every
 * other column after them, as it came (someone new is last until they are moved). A name that is no longer a column is
 * passed over; a name given twice keeps its first place. The list given is never changed.
 */
export function arranged<T extends { id: string }>(
	columns: ReadonlyArray<T>,
	order: ReadonlyArray<string>,
): T[] {
	const place = new Map<string, number>();
	for (const id of order) if (!place.has(id)) place.set(id, place.size);
	const named = columns
		.filter((c) => place.has(c.id))
		.sort((a, b) => (place.get(a.id) ?? 0) - (place.get(b.id) ?? 0));
	return [...named, ...columns.filter((c) => !place.has(c.id))];
}

/** Where a column is moved to: one place up or down, or to the top or the bottom. */
export type Move = "up" | "down" | "first" | "last";

/** The list with `id` moved; a column not in it, or one that cannot go further, leaves it as it was. */
export function moved(list: ReadonlyArray<string>, id: string, dir: Move): string[] {
	const at = list.indexOf(id);
	const out = [...list];
	if (at < 0) return out;
	out.splice(at, 1);
	const to =
		dir === "first"
			? 0
			: dir === "last"
				? out.length
				: Math.max(0, Math.min(out.length, at + (dir === "up" ? -1 : 1)));
	out.splice(to, 0, id);
	return out;
}
