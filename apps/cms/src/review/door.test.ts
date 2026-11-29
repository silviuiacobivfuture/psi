import { describe, expect, it } from "vitest";
import { decisionRefusal, submitRefusal } from "./door";

/** The review endpoints' refusals, one case per reason; null = the door opens. */
describe("submitting for review", () => {
	it.each([
		["draft", true, null],
		["changes_requested", true, null],
		["draft", false, "noWrite"],
		["in_review", true, "notSubmittable"],
		["approved", true, "notSubmittable"],
	] as const)("stage %s, may write %s → %s", (stage, mayWrite, expected) => {
		expect(submitRefusal({ stage, mayWrite })).toBe(expected);
	});
});

describe("approving or rejecting one language", () => {
	const ok = {
		action: "approve",
		notes: "",
		clinical: true,
		mayDecide: true,
		ownText: false,
		stage: "in_review",
	} as const;

	it("opens for a reviewer on someone else's text in review", () => {
		expect(decisionRefusal(ok)).toBeNull();
		expect(decisionRefusal({ ...ok, action: "reject", notes: "fix x" })).toBeNull();
	});
	it("a rejection needs notes", () => {
		expect(decisionRefusal({ ...ok, action: "reject", notes: "" })).toBe("rejectNeedsNotes");
	});
	it("a clinical text needs clinical review", () => {
		expect(decisionRefusal({ ...ok, mayDecide: false })).toBe("noClinicalReview");
	});
	it("an editorial text needs publish", () => {
		expect(decisionRefusal({ ...ok, clinical: false, mayDecide: false })).toBe("noEditorialReview");
	});
	it("the author (or the submitter) never reviews their own text", () => {
		expect(decisionRefusal({ ...ok, ownText: true })).toBe("authorCannotReview");
	});
	it.each([
		"draft",
		"changes_requested",
		"approved",
	] as const)("a text in stage %s is not in review", (stage) => {
		expect(decisionRefusal({ ...ok, stage })).toBe("notInReview");
	});
});
