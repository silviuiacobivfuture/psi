import { MODES, windowsOn } from "@psi/scheduling/domain";
import { type Reach, reaches } from "../authz/access";
import type { AvailabilityPort } from "../store/availability-port";
import type { RosterRow } from "../store/types";
import { addDaysKey } from "./shared";

/**
 * The days Program (Setări → Program) says a person works, for the roster to show where nobody set the day by hand.
 *
 * A practitioner's weekly rules, alternating weeks, period schedules and one-off days give each date its opening
 * windows (`windowsOn`, the same code the public site books from). A date with at least one window is a work day from
 * its first window's start to its last window's end; a date with none is left out, so the roster shows it free. A date
 * in `held` (a day set in the roster itself: hours, CO, CM, free) is never derived: what was set by hand wins.
 */
export async function programDays(
	availability: AvailabilityPort,
	app: string,
	people: ReadonlyArray<{ id: string }>,
	reach: Reach,
	range: { from: string; to: string },
	held: ReadonlySet<string>,
	now: number,
): Promise<RosterRow[]> {
	const out: RosterRow[] = [];
	for (const person of people) {
		if (!reaches(reach, person.id)) continue;
		const plan = await availability.get(app, person.id, range.from);
		if (plan === undefined) continue;
		for (let date = range.from; date <= range.to; date = addDaysKey(date, 1)) {
			const id = `${person.id}_${date}`;
			if (held.has(id)) continue;
			const windows = windowsOn(
				date,
				plan.rules,
				plan.exceptions,
				MODES,
				plan.abAnchor,
			);
			if (windows.length === 0) continue;
			out.push({
				id,
				app,
				personId: person.id,
				date,
				kind: "work",
				start: Math.min(...windows.map((w) => w.start)),
				end: Math.max(...windows.map((w) => w.end)),
				createdAt: now,
				updatedAt: now,
			});
		}
	}
	return out;
}
