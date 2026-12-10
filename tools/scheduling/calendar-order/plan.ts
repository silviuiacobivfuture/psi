import { nameKey } from "@psi/scheduling/clinic";
import { CALENDAR_ORDER_MAX } from "@psi/scheduling-sdk/contract";
import { z } from "zod";

const Name = z.string().trim().min(1).max(120);
const Names = z
	.array(Name)
	.max(CALENDAR_ORDER_MAX)
	.refine((names) => new Set(names.map(nameKey)).size === names.length, "a name given twice");

/**
 * A clinic's calendar order as its people say it: the team's columns and the rooms', by name, and the calendars the
 * order needs that the clinic asked to exist (a "Grup" column for the group sessions). Names are matched to the store's
 * without regard to accents or case ("Hâncu" is "Hancu").
 */
const OrderSeedSchema = z
	.object({
		app: z.string().regex(/^[a-z][a-z0-9-]{1,40}$/),
		calendars: z.array(z.object({ name: Name, kind: z.literal("practitioner") })).max(10),
		team: Names,
		rooms: Names,
	})
	.refine(
		(s) => s.calendars.every((c) => s.team.some((t) => nameKey(t) === nameKey(c.name))),
		"a calendar to make that the team's order does not name",
	);
export type OrderSeed = z.infer<typeof OrderSeedSchema>;

export function parseOrderSeed(raw: unknown): OrderSeed {
	return OrderSeedSchema.parse(raw);
}

/** A place in the team's order: a stored person's id, or the calendar this run makes. */
export type Place = string | { make: string };

export interface OrderPlan {
	/** The calendars to make (none when they are there already). */
	make: string[];
	/** The names the store does not hold, as "team: X" / "rooms: Y": left out of the order, reported. */
	missing: string[];
	/** Save the order (nothing stored yet), or keep the one the clinic arranged. */
	order: { kind: "save"; team: Place[]; rooms: string[] } | { kind: "keep"; revision: number };
}

interface Named {
	id: string;
	active?: boolean;
}

/** The ids of a list by name, the active one first when two share a name. */
function byName<T extends Named>(
	rows: ReadonlyArray<T>,
	nameOf: (r: T) => string,
): Map<string, string> {
	const out = new Map<string, string>();
	for (const r of [...rows].sort((a, b) => Number(b.active !== false) - Number(a.active !== false)))
		if (!out.has(nameKey(nameOf(r)))) out.set(nameKey(nameOf(r)), r.id);
	return out;
}

/**
 * The seed against the store: who is there by name, what is to be made, what is missing. An order the clinic already
 * arranged (any stored revision) is theirs and is kept; the calendars asked for are made either way.
 */
export function planOrder(
	seed: OrderSeed,
	people: ReadonlyArray<Named & { displayName: string }>,
	rooms: ReadonlyArray<Named & { name: string }>,
	stored: { revision: number } | undefined,
): OrderPlan {
	const person = byName(people, (p) => p.displayName);
	const room = byName(rooms, (r) => r.name);
	const make = seed.calendars.filter((c) => !person.has(nameKey(c.name))).map((c) => c.name);
	const missing: string[] = [];
	const team: Place[] = seed.team.flatMap((name): Place[] => {
		const id = person.get(nameKey(name));
		if (id !== undefined) return [id];
		const made = make.find((m) => nameKey(m) === nameKey(name));
		if (made !== undefined) return [{ make: made }];
		missing.push(`team: ${name}`);
		return [];
	});
	const roomIds = seed.rooms.flatMap((name) => {
		const id = room.get(nameKey(name));
		if (id === undefined) missing.push(`rooms: ${name}`);
		return id === undefined ? [] : [id];
	});
	return {
		make,
		missing,
		order:
			stored === undefined
				? { kind: "save", team, rooms: roomIds }
				: { kind: "keep", revision: stored.revision },
	};
}
