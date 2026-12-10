import { describe, expect, it } from "vitest";
import { arranged, moved } from "./calendar-order";

const cols = (...ids: string[]) => ids.map((id) => ({ id, name: id.toUpperCase() }));
const ids = (list: ReadonlyArray<{ id: string }>) => list.map((c) => c.id);

describe("arranged: the columns in the clinic's order", () => {
	it.each([
		["no columns, no order", [], [], []],
		["no columns, an order", [], ["a", "b"], []],
		["no order: as they came", ["c", "a", "b"], [], ["c", "a", "b"]],
		["one column", ["a"], ["a"], ["a"]],
		["every column named: the order's", ["a", "b", "c"], ["c", "a", "b"], ["c", "a", "b"]],
		[
			"someone new: after those named",
			["a", "b", "new", "c"],
			["c", "a", "b"],
			["c", "a", "b", "new"],
		],
		["several new: after, as they came", ["z", "a", "y"], ["a"], ["a", "z", "y"]],
		["a name no longer a column: passed over", ["a", "b"], ["gone", "b", "a"], ["b", "a"]],
		["only names that are gone: as they came", ["a", "b"], ["x", "y"], ["a", "b"]],
		["a name given twice: its first place", ["a", "b", "c"], ["b", "a", "b"], ["b", "a", "c"]],
		["unicode ids", ["ă", "ș", "ț"], ["ț", "ă"], ["ț", "ă", "ș"]],
	])("%s", (_case, given, order, want) => {
		const input = cols(...given);
		const out = arranged(input, order);
		expect(ids(out)).toEqual(want);
		// Nothing lost, nothing added, the columns themselves untouched.
		expect([...ids(out)].sort()).toEqual([...given].sort());
		for (const c of out) expect(input).toContain(c);
	});

	it("does not change the list it is given", () => {
		const input = cols("a", "b");
		arranged(input, ["b", "a"]);
		expect(ids(input)).toEqual(["a", "b"]);
	});
});

describe("moved: one place up or down", () => {
	it.each([
		["up from the middle", ["a", "b", "c"], "b", "up", ["b", "a", "c"]],
		["down from the middle", ["a", "b", "c"], "b", "down", ["a", "c", "b"]],
		["up from the top: stays", ["a", "b", "c"], "a", "up", ["a", "b", "c"]],
		["down from the bottom: stays", ["a", "b", "c"], "c", "down", ["a", "b", "c"]],
		["first: to the top", ["a", "b", "c"], "c", "first", ["c", "a", "b"]],
		["last: to the bottom", ["a", "b", "c"], "a", "last", ["b", "c", "a"]],
		["a column not in the list: unchanged", ["a", "b"], "x", "up", ["a", "b"]],
		["one column: unchanged", ["a"], "a", "down", ["a"]],
		["an empty list", [], "a", "up", []],
	] as const)("%s", (_case, list, id, dir, want) => {
		expect(moved(list, id, dir)).toEqual(want);
	});
});
