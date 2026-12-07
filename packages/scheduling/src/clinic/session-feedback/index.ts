import { type FormDefinition, type ResponseCheck, validateResponse } from "../forms";
import { SESSION_FEEDBACK_KEY } from "../templates/session-feedback";
import { keptSessionFeedback, sessionFeedbackProblems } from "./rules";

export * from "./options";
export * from "./rules";

/** The answers a record keeps: for the session feedback, only its kind's part (`keptSessionFeedback`); else all. */
export function recordAnswers(
	def: FormDefinition,
	input: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
	return def.key === SESSION_FEEDBACK_KEY ? keptSessionFeedback(input) : { ...input };
}

/**
 * A record's answers checked against its form: each field's own type (`validateResponse`), and for the session feedback
 * the rules between its fields. What both the console's ports check before a record is saved (on `recordAnswers`).
 */
export function validateRecord(
	def: FormDefinition,
	input: Readonly<Record<string, unknown>>,
): ResponseCheck {
	const base = validateResponse(def, input);
	if (def.key !== SESSION_FEEDBACK_KEY) return base;
	const extra = sessionFeedbackProblems(base.ok ? base.values : input);
	if (base.ok && extra.length === 0) return base;
	return { ok: false, problems: [...(base.ok ? [] : base.problems), ...extra] };
}
