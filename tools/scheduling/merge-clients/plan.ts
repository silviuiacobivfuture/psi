import { z } from "zod";

/**
 * Which client records are one child, and which of them is kept. Pure: it reads what the store's census and holdings
 * said and decides; nothing here writes. The rule is the clinic's (DUBLATI-1): per name, the record with a phone; of
 * several with a phone, the one with the most history; on a tie, the oldest. A record in the bin is never the one kept.
 */

export const censusRowSchema = z.object({
	id: z.string(),
	name: z.string(),
	phoneTail: z.string().nullable(),
	standing: z.enum(["current", "archived", "deleted"]),
	createdAt: z.number(),
});
export type CensusRow = z.infer<typeof censusRowSchema>;

export const holdingsSchema = z.object({
	visits: z.number(),
	packages: z.number(),
	payments: z.number(),
	formResponses: z.number(),
	files: z.number(),
	clientNotes: z.number(),
	customValues: z.number(),
	feedback: z.number(),
	blacklistEntries: z.number(),
	appointments: z.number(),
	treating: z.number(),
	clientKeys: z.number(),
});
export type Holdings = z.infer<typeof holdingsSchema>;
export type HoldingTable = keyof Holdings;

/** A name as the clinic means it: case, diacritics, punctuation, spacing and word order aside. */
export function nameKey(name: string): string {
	return name
		.normalize("NFKD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.trim()
		.split(" ")
		.filter((w) => w !== "")
		.sort()
		.join(" ");
}

/** The records that share a name with at least one other, by name key (only the asked names, when given). */
export function duplicateGroups(
	census: ReadonlyArray<CensusRow>,
	only?: ReadonlyArray<string>,
): Map<string, CensusRow[]> {
	const wanted = only === undefined ? undefined : new Set(only.map(nameKey));
	const groups = new Map<string, CensusRow[]>();
	for (const row of census) {
		const key = nameKey(row.name);
		if (key === "" || (wanted !== undefined && !wanted.has(key))) continue;
		groups.set(key, [...(groups.get(key) ?? []), row]);
	}
	for (const [key, rows] of groups) if (rows.length < 2) groups.delete(key);
	return groups;
}

/** A record's history: what the clinic did with the child (the relations and lookup keys are not history). */
export function historyOf(h: Holdings): number {
	return (
		h.visits +
		h.packages +
		h.payments +
		h.formResponses +
		h.files +
		h.clientNotes +
		h.customValues +
		h.feedback +
		h.blacklistEntries +
		h.appointments
	);
}

export interface Member {
	row: CensusRow;
	holdings: Holdings;
}

/** The record kept, or undefined when every record of the name is in the bin. */
export function chooseKept(members: ReadonlyArray<Member>): Member | undefined {
	const candidates = members.filter((m) => m.row.standing !== "deleted");
	const ranked = [...candidates].sort(
		(a, b) =>
			Number(b.row.phoneTail !== null) - Number(a.row.phoneTail !== null) ||
			historyOf(b.holdings) - historyOf(a.holdings) ||
			a.row.createdAt - b.row.createdAt ||
			a.row.id.localeCompare(b.row.id),
	);
	return ranked[0];
}

/**
 * One other record of a name: `pending` while it still has something to move or is not yet in the bin. A treating
 * relation the kept record already has is `redundant` and stays with the duplicate (the merge leaves it there).
 */
export interface Other extends Member {
	redundantTreating: number;
}

export function isPending(o: Other): boolean {
	const movable =
		historyOf(o.holdings) +
		o.holdings.clientKeys +
		(o.holdings.treating - o.redundantTreating);
	return o.row.standing !== "deleted" || movable > 0;
}

export type GroupPlan =
	| {
			kind: "merge";
			name: string;
			key: string;
			kept: Member;
			pending: Other[];
			settled: Other[];
	  }
	| { kind: "all_in_bin"; name: string; key: string; members: Member[] };

export function planGroup(
	key: string,
	members: ReadonlyArray<Member>,
	others: (kept: Member) => ReadonlyArray<Other>,
): GroupPlan {
	const kept = chooseKept(members);
	const name = members[0]?.row.name ?? key;
	if (kept === undefined)
		return { kind: "all_in_bin", name, key, members: [...members] };
	const rest = others(kept);
	return {
		kind: "merge",
		name: kept.row.name,
		key,
		kept,
		pending: rest.filter(isPending),
		settled: rest.filter((o) => !isPending(o)),
	};
}

const TABLES: ReadonlyArray<HoldingTable> = [
	"visits",
	"packages",
	"payments",
	"formResponses",
	"files",
	"clientNotes",
	"customValues",
	"feedback",
	"blacklistEntries",
	"appointments",
	"treating",
	"clientKeys",
];

/** "visits 3, treating 1": the non-zero counts, in a fixed order. */
export function countsText(h: Holdings): string {
	const parts = TABLES.filter((t) => h[t] > 0).map((t) => `${t} ${h[t]}`);
	return parts.length === 0 ? "nothing" : parts.join(", ");
}

/** The plan as the operator reads it: one block per name. Phones only as their last 3 digits. */
export function formatPlan(groups: ReadonlyArray<GroupPlan>): string {
	const lines: string[] = [];
	for (const g of groups) {
		if (g.kind === "all_in_bin") {
			lines.push(
				`${g.name}: every record is in the bin, nothing kept (${g.members.length})`,
			);
			continue;
		}
		const k = g.kept;
		const phone =
			k.row.phoneTail === null ? "no phone" : `phone …${k.row.phoneTail}`;
		lines.push(
			`${g.name}: keep ${k.row.id} (${phone}, ${k.row.standing}; holds ${countsText(k.holdings)})`,
		);
		for (const o of g.pending) {
			const left =
				o.redundantTreating > 0
					? `; ${o.redundantTreating} treating stays`
					: "";
			lines.push(
				`  merge ${o.row.id} (${o.row.standing}): moves ${countsText(o.holdings)}${left}`,
			);
		}
		for (const o of g.settled)
			lines.push(`  done  ${o.row.id} (in the bin, nothing left to move)`);
	}
	const pending = groups.reduce(
		(n, g) => n + (g.kind === "merge" ? g.pending.length : 0),
		0,
	);
	lines.push(`${groups.length} name(s), ${pending} record(s) still to merge`);
	return lines.join("\n");
}
