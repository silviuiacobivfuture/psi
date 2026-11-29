import type { Problem } from "../labels";
import type { Stage } from "./spec";

export type SubmitProblem = Extract<Problem, "noWrite" | "notSubmittable">;
export type DecisionProblem = Extract<
	Problem,
	| "rejectNeedsNotes"
	| "noClinicalReview"
	| "noEditorialReview"
	| "authorCannotReview"
	| "notInReview"
>;

/**
 * The review endpoints' refusals as pure decisions (endpoints.ts calls them before writing
 * anything), so each reason is its own test. null = the door opens.
 */
export function submitRefusal(s: { stage: Stage; mayWrite: boolean }): SubmitProblem | null {
	if (!s.mayWrite) return "noWrite";
	if (s.stage !== "draft" && s.stage !== "changes_requested") return "notSubmittable";
	return null;
}

export function decisionRefusal(d: {
	action: "approve" | "reject";
	notes: string;
	clinical: boolean;
	/** Holds `clinical_review` (clinical text) or `publish` (editorial) on the brand. */
	mayDecide: boolean;
	/** The person is the text's author or submitted it. */
	ownText: boolean;
	stage: Stage;
}): DecisionProblem | null {
	if (d.action === "reject" && d.notes === "") return "rejectNeedsNotes";
	if (!d.mayDecide) return d.clinical ? "noClinicalReview" : "noEditorialReview";
	if (d.ownText) return "authorCannotReview";
	if (d.stage !== "in_review") return "notInReview";
	return null;
}
