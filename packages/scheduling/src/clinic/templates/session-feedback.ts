import { formDefinitionSchema } from "../forms";
import { f } from "./build";

/** The key of the session feedback: what the console and the service recognise it by. */
export const SESSION_FEEDBACK_KEY = "session-feedback";

/**
 * The feedback a therapist writes after a session she held (the clinic's own request, 2026-12-07): saved at that
 * session (the record names its appointment, which this form requires) and so in the client's file. One free text for
 * now; what it asks and how it reads to a parent are decided later, as a new version of this form. Governed by
 * `report_custom` (permissions/catalogue.ts): a therapist writes it for the sessions she held and reads everyone's.
 */
export const SESSION_FEEDBACK = formDefinitionSchema.parse({
	key: SESSION_FEEDBACK_KEY,
	version: 1,
	kind: "report",
	title: { ro: "Feedback ședință", en: "Session feedback" },
	fields: [f.longtext("feedback", "Feedback", "Feedback")],
});
