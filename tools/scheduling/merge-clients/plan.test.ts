import { describe, expect, it } from "vitest";
import { DUBLATI_1 } from "./names";
import {
	type CensusRow,
	chooseKept,
	countsText,
	duplicateGroups,
	formatPlan,
	type Holdings,
	historyOf,
	isPending,
	type Member,
	nameKey,
	planGroup,
} from "./plan";

const none: Holdings = {
	visits: 0,
	packages: 0,
	payments: 0,
	formResponses: 0,
	files: 0,
	clientNotes: 0,
	customValues: 0,
	feedback: 0,
	blacklistEntries: 0,
	appointments: 0,
	treating: 0,
	clientKeys: 0,
};
const row = (id: string, over: Partial<CensusRow> = {}): CensusRow => ({
	id,
	name: "PETREA DENIS",
	phoneTail: null,
	standing: "current",
	createdAt: 1,
	...over,
});
const member = (
	id: string,
	over: Partial<CensusRow> = {},
	h: Partial<Holdings> = {},
): Member => ({
	row: row(id, over),
	holdings: { ...none, ...h },
});

describe("nameKey", () => {
	it.each([
		["Răducanu Karim", "RADUCANU KARIM"],
		["Chelaru Ștefania", "Chelaru Stefania"],
		["Simion Rareș Andrei", "SIMION RARES ANDREI"],
		["Tăbăcaru Andrei Cosmin", "TABACARU  ANDREI   COSMIN"],
		["Dragomir Achim", "ACHIM DRAGOMIR"],
		["Cons. Fam. Birau", "CONS FAM BIRAU"],
		["Zenosorin2", "ZENOSORIN2"],
	])("%s and %s are one name", (a, b) => {
		expect(nameKey(a)).toBe(nameKey(b));
	});
	it("tells different names apart, and an empty name is empty", () => {
		expect(nameKey("Severin David")).not.toBe(nameKey("Stefoglu David"));
		expect(nameKey("Izak")).not.toBe(nameKey("Izak Mamikonyan"));
		expect(nameKey("  ,. ")).toBe("");
	});
});

describe("duplicateGroups", () => {
	const census = [
		row("a1", { name: "PETREA DENIS" }),
		row("a2", { name: "Petrea Denis" }),
		row("b1", { name: "SINGLE CHILD" }),
		row("c1", { name: "IZAK" }),
		row("c2", { name: "IZAK" }),
		row("e1", { name: "..." }),
		row("e2", { name: "" }),
	];
	it("groups records of one name, and never a name held once or an empty one", () => {
		const groups = duplicateGroups(census);
		expect([...groups.keys()].sort()).toEqual(["denis petrea", "izak"]);
		expect(groups.get("denis petrea")?.map((r) => r.id)).toEqual(["a1", "a2"]);
	});
	it("only the asked names, when given", () => {
		expect([...duplicateGroups(census, ["Petrea Denis"]).keys()]).toEqual([
			"denis petrea",
		]);
		expect(duplicateGroups(census, []).size).toBe(0);
	});
	it("the clinic's list holds 26 names and Izak Mamikonyan, each once", () => {
		expect(DUBLATI_1).toHaveLength(27);
		expect(new Set(DUBLATI_1.map(nameKey)).size).toBe(27);
	});
});

describe("chooseKept", () => {
	it("keeps the record with a phone over one with more history", () => {
		const kept = chooseKept([
			member("x", {}, { visits: 50 }),
			member("p", { phoneTail: "123" }, { visits: 1 }),
		]);
		expect(kept?.row.id).toBe("p");
	});
	it("of several with a phone, the one with the most history", () => {
		const kept = chooseKept([
			member("p1", { phoneTail: "111", createdAt: 1 }),
			member("p2", { phoneTail: "222", createdAt: 2 }, { visits: 1 }),
		]);
		expect(kept?.row.id).toBe("p2");
	});
	it("on a tie, the oldest; then the id, so the choice never depends on order", () => {
		const a = member("b", { phoneTail: "1", createdAt: 5 }, { visits: 2 });
		const b = member("a", { phoneTail: "2", createdAt: 3 }, { visits: 2 });
		expect(chooseKept([a, b])?.row.id).toBe("a");
		expect(chooseKept([b, a])?.row.id).toBe("a");
		const c = member("z", { createdAt: 3 });
		const d = member("y", { createdAt: 3 });
		expect(chooseKept([c, d])?.row.id).toBe("y");
	});
	it("with no phone at all, the most history; an archived record may be kept", () => {
		const kept = chooseKept([
			member("x", { standing: "archived" }, { visits: 52 }),
			member("y", { standing: "archived" }, { visits: 2 }),
		]);
		expect(kept?.row.id).toBe("x");
	});
	it("never a record in the bin, even the only one with a phone; none when all are", () => {
		expect(
			chooseKept([
				member("d", { standing: "deleted", phoneTail: "9" }),
				member("c"),
			])?.row.id,
		).toBe("c");
		expect(chooseKept([member("d1", { standing: "deleted" })])).toBeUndefined();
		expect(chooseKept([])).toBeUndefined();
	});
});

describe("historyOf and isPending", () => {
	it("history counts what the clinic did, not relations or lookup keys", () => {
		expect(historyOf({ ...none, treating: 3, clientKeys: 2 })).toBe(0);
		expect(
			historyOf({ ...none, visits: 1, payments: 2, files: 3, clientNotes: 4 }),
		).toBe(10);
	});
	it("a record not yet in the bin is pending, even with nothing to move", () => {
		expect(isPending({ ...member("x"), redundantTreating: 0 })).toBe(true);
		expect(
			isPending({
				...member("x", { standing: "archived" }),
				redundantTreating: 0,
			}),
		).toBe(true);
	});
	it("a record in the bin is pending while it holds anything but a relation the kept record has", () => {
		const binned = (h: Partial<Holdings>, redundantTreating: number) => ({
			...member("x", { standing: "deleted" }, h),
			redundantTreating,
		});
		expect(isPending(binned({}, 0))).toBe(false);
		expect(isPending(binned({ treating: 1 }, 1))).toBe(false);
		expect(isPending(binned({ treating: 1 }, 0))).toBe(true);
		expect(isPending(binned({ visits: 1 }, 0))).toBe(true);
		expect(isPending(binned({ clientKeys: 1 }, 0))).toBe(true);
	});
});

describe("planGroup and formatPlan", () => {
	it("splits the others into pending and settled, and names the kept record", () => {
		const kept = member("k", { phoneTail: "001" }, { visits: 10 });
		const live = {
			...member("o1", { standing: "archived" }, { visits: 2 }),
			redundantTreating: 0,
		};
		const done = {
			...member("o2", { standing: "deleted" }, { treating: 1 }),
			redundantTreating: 1,
		};
		const plan = planGroup("denis petrea", [kept, live, done], () => [
			live,
			done,
		]);
		expect(plan).toMatchObject({ kind: "merge", kept: { row: { id: "k" } } });
		if (plan.kind !== "merge") throw new Error("expected a merge");
		expect(plan.pending.map((o) => o.row.id)).toEqual(["o1"]);
		expect(plan.settled.map((o) => o.row.id)).toEqual(["o2"]);
		const text = formatPlan([plan]);
		expect(text).toContain("keep k (phone …001, current; holds visits 10)");
		expect(text).toContain("merge o1 (archived): moves visits 2");
		expect(text).toContain("done  o2");
		expect(text).toContain("1 name(s), 1 record(s) still to merge");
	});
	it("reports a name whose records are all in the bin, and keeps nothing", () => {
		const plan = planGroup(
			"x",
			[member("d", { standing: "deleted" })],
			() => [],
		);
		expect(plan.kind).toBe("all_in_bin");
		expect(formatPlan([plan])).toContain("every record is in the bin");
	});
	it("an empty plan says nothing is left", () => {
		expect(formatPlan([])).toBe("0 name(s), 0 record(s) still to merge");
		expect(countsText(none)).toBe("nothing");
	});
});
