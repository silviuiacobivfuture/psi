import type { StaffViews, ViewPatch } from "./views";

/** A tool event as the board reads it: which tool, how it went, and the words on its chip. */
export interface ChipEvent {
	tool: string;
	phase: "running" | "done" | "refused";
	label: string;
}

/**
 * The chips of one turn, collapsed: one "working" chip per tool while any of its calls runs, and one chip per outcome
 * (tool, how it went, its words) with a count, so ten refused attempts read as one chip "×10", not ten. Every chip id is
 * the board's own (`<turn>c<n>`), never the model's call id.
 */
export function createChipBoard(views: Pick<StaffViews, "chip" | "chipGone">, id: string) {
	let next = 0;
	const fresh = (): string => {
		next += 1;
		return `${id}c${next}`;
	};
	const running = new Map<string, { callId: string; pending: number }>();
	const outcomes = new Map<string, { callId: string; count: number }>();

	return {
		/** The patches one tool event makes. */
		on(event: ChipEvent): ReadonlyArray<ViewPatch> {
			if (event.phase === "running") {
				const shown = running.get(event.tool);
				if (shown !== undefined) {
					shown.pending += 1;
					return [];
				}
				const callId = fresh();
				running.set(event.tool, { callId, pending: 1 });
				return [
					views.chip({ id, callId, label: event.label, phase: "running", count: 1, fresh: true }),
				];
			}
			const key = `${event.tool}\u0000${event.phase}\u0000${event.label}`;
			const known = outcomes.get(key);
			const outcome = known ?? { callId: fresh(), count: 0 };
			outcome.count += 1;
			outcomes.set(key, outcome);
			const patches: Array<ViewPatch> = [
				views.chip({
					id,
					callId: outcome.callId,
					label: event.label,
					phase: event.phase,
					count: outcome.count,
					fresh: known === undefined,
				}),
			];
			const work = running.get(event.tool);
			if (work !== undefined) {
				work.pending -= 1;
				if (work.pending <= 0) {
					running.delete(event.tool);
					patches.push(views.chipGone({ callId: work.callId }));
				}
			}
			return patches;
		},
		/** The turn is over: no chip keeps spinning, whatever became of its call. */
		settle(): ReadonlyArray<ViewPatch> {
			const left = [...running.values()].map((r) => views.chipGone({ callId: r.callId }));
			running.clear();
			return left;
		},
	};
}
