import type { AdminClient } from "@psi/scheduling/admin-client";
import { z } from "zod";
import {
	type CensusRow,
	censusRowSchema,
	duplicateGroups,
	type GroupPlan,
	type Holdings,
	holdingsSchema,
	type Member,
	type Other,
	planGroup,
} from "./plan";

/** Who the journal names for every merge this tool makes. */
export const MERGE_ACTOR = "system:merge-clients";

const holdingsRowsSchema = z.array(
	z.object({
		id: z.string(),
		holdings: holdingsSchema,
		redundantTreating: z.number(),
	}),
);
const mergedSchema = z.discriminatedUnion("ok", [
	z.object({ ok: z.literal(false), reason: z.string() }),
	z.object({
		ok: z.literal(true),
		moved: holdingsSchema,
		left: z.object({ treating: z.number(), customValues: z.number() }),
		droppedKeys: z.number(),
		filled: z.array(z.string()),
		binned: z.boolean(),
	}),
]);
export type Merged = z.infer<typeof mergedSchema>;

/** The store as this tool sees it: the three internal functions of convex/clientMerge.ts. */
export interface MergeStore {
	census(app: string): Promise<CensusRow[]>;
	holdings(
		app: string,
		clients: ReadonlyArray<string>,
		keep?: string,
	): Promise<
		Array<{ id: string; holdings: Holdings; redundantTreating: number }>
	>;
	mergeInto(app: string, keep: string, merge: string): Promise<Merged>;
}

export function convexMergeStore(admin: AdminClient): MergeStore {
	return {
		census: (app) =>
			admin.query(
				"clientMerge:census",
				{ tenant: app },
				z.array(censusRowSchema),
			),
		holdings: (app, clients, keep) =>
			admin.query(
				"clientMerge:holdings",
				{
					tenant: app,
					clients: [...clients],
					...(keep === undefined ? {} : { keep }),
				},
				holdingsRowsSchema,
			),
		mergeInto: (app, keep, merge) =>
			admin.mutation(
				"clientMerge:mergeInto",
				{ tenant: app, keep, merge, actor: MERGE_ACTOR },
				mergedSchema,
			),
	};
}

/** Reads the store and plans every duplicated name (only the given names, when given). Writes nothing. */
export async function buildPlan(
	store: MergeStore,
	app: string,
	names?: ReadonlyArray<string>,
): Promise<GroupPlan[]> {
	const groups = duplicateGroups(await store.census(app), names);
	const plans: GroupPlan[] = [];
	for (const [key, rows] of [...groups].sort(([a], [b]) =>
		a.localeCompare(b),
	)) {
		const byId = new Map(rows.map((r) => [r.id, r]));
		const counted = await store.holdings(
			app,
			rows.map((r) => r.id),
		);
		const members: Member[] = counted.flatMap((c) => {
			const row = byId.get(c.id);
			return row === undefined ? [] : [{ row, holdings: c.holdings }];
		});
		const kept = planGroup(key, members, () => []);
		if (kept.kind === "all_in_bin") {
			plans.push(kept);
			continue;
		}
		const rest = members.filter((m) => m.row.id !== kept.kept.row.id);
		const again = await store.holdings(
			app,
			rest.map((m) => m.row.id),
			kept.kept.row.id,
		);
		const redundant = new Map(again.map((a) => [a.id, a.redundantTreating]));
		const others: Other[] = rest.map((m) => ({
			...m,
			redundantTreating: redundant.get(m.row.id) ?? 0,
		}));
		plans.push(planGroup(key, members, () => others));
	}
	return plans;
}

export class MergeRefused extends Error {
	constructor(name: string, merge: string, reason: string) {
		super(
			`${name}: merging ${merge} was refused (${reason}); stopped, nothing after it was written`,
		);
		this.name = "MergeRefused";
	}
}

export interface Applied {
	name: string;
	kept: string;
	merged: Array<{ id: string; result: Extract<Merged, { ok: true }> }>;
}

/**
 * Applies a plan: one duplicate at a time, each in its own transaction, in the plan's order. Stops on the first
 * refusal or error (what was merged before it stays merged, and a re-run picks up from there: merged records are no
 * longer pending).
 */
export async function applyPlan(
	store: MergeStore,
	app: string,
	plan: ReadonlyArray<GroupPlan>,
	onMerged: (line: string) => void = () => {},
): Promise<Applied[]> {
	const out: Applied[] = [];
	for (const g of plan) {
		if (g.kind !== "merge" || g.pending.length === 0) continue;
		const done: Applied = { name: g.name, kept: g.kept.row.id, merged: [] };
		for (const o of g.pending) {
			const result = await store.mergeInto(app, g.kept.row.id, o.row.id);
			if (!result.ok) throw new MergeRefused(g.name, o.row.id, result.reason);
			done.merged.push({ id: o.row.id, result });
			onMerged(`${g.name}: ${o.row.id} -> ${g.kept.row.id}`);
		}
		out.push(done);
	}
	return out;
}
