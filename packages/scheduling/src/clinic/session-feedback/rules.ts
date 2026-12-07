import type { ResponseProblem } from "../forms";
import {
	AREAS,
	NOTHING_NOTABLE,
	OBJECTIVE_RESULTS,
	OTHER_PROGRAM,
	SESSION_KINDS,
	type SessionKind,
	valuesOf,
} from "./options";

type Values = Readonly<Record<string, unknown>>;

/** The fields of each kind's own part: shown only for that kind, and kept only when the session is of it. */
export const KIND_FIELDS: Readonly<Record<SessionKind, ReadonlyArray<string>>> = {
	aba: ["aba_target", "aba_success", "aba_trials", "aba_prompt", "aba_pecs_phase"],
	logopedie: ["speech_sound", "speech_level", "speech_correct"],
	neurofeedback: [
		"nf_programs",
		"nf_program_other",
		"nf_frequency",
		"nf_feedback",
		"nf_media",
		"nf_game",
		"nf_state",
		"nf_state_other",
		"nf_between",
	],
	psihoterapie: ["pt_theme", "pt_technique", "pt_homework", "pt_risk"],
	grup: [
		"group_program",
		"group_participation",
		"group_interaction",
		"group_rules",
		"rmu_track",
		"rmu_simulator",
		"rmu_eye_tracker",
		"optimokid_home",
	],
	psihomotricitate: ["pm_activities", "pm_tolerance", "pm_coordination"],
	alta: [],
};

/** Race Me Up's results, kept only for a Race Me Up group; the home item only for OPTIMOKID. */
const RACE_ME_UP_FIELDS = ["rmu_track", "rmu_simulator", "rmu_eye_tracker"] as const;
const OPTIMOKID_FIELDS = ["optimokid_home"] as const;

const KINDS: ReadonlyArray<string> = valuesOf(SESSION_KINDS);
export const isSessionKind = (v: unknown): v is SessionKind =>
	typeof v === "string" && KINDS.includes(v);

const fold = (text: string): string => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** The service's name words that say which part a session's feedback opens with (the therapist may change it). */
const KIND_WORDS: ReadonlyArray<readonly [SessionKind, ReadonlyArray<string>]> = [
	["neurofeedback", ["neurofeedback", "ilf"]],
	["aba", ["aba", "pecs", "criin"]],
	["logopedie", ["logoped", "speech"]],
	["psihoterapie", ["psihoterap", "cognitiv", "tcc", "psychotherap", "cbt"]],
	["grup", ["optimokid", "race me up", "grup", "group"]],
	["psihomotricitate", ["psihomotric", "senzorial", "sensory", "psychomotor"]],
];

/** The kind of session a service's name says, or `null` when it says none (an assessment, a consultation). */
export function sessionKindOfService(serviceName: string): SessionKind | null {
	const words = ` ${fold(serviceName).replace(/[^a-z0-9]+/g, " ")} `;
	for (const [kind, marks] of KIND_WORDS)
		if (marks.some((mark) => words.includes(mark.length <= 4 ? ` ${mark} ` : mark))) return kind;
	return null;
}

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const list = (v: unknown): ReadonlyArray<string> =>
	Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
const rows = (v: unknown): ReadonlyArray<Readonly<Record<string, unknown>>> =>
	Array.isArray(v)
		? v.filter((r): r is Record<string, unknown> => typeof r === "object" && r !== null)
		: [];

/**
 * The answers kept: the part of the session's kind and none of another's (a part the therapist opened and left is not
 * saved), Race Me Up's results only for Race Me Up, the home item only for OPTIMOKID, and the line after a "yes" only
 * with its "yes".
 */
export function keptSessionFeedback(values: Values): Record<string, unknown> {
	const kind = isSessionKind(values.session_kind) ? values.session_kind : null;
	const foreign = new Set(
		Object.entries(KIND_FIELDS).flatMap(([k, fields]) => (k === kind ? [] : fields)),
	);
	if (kind === "grup" && values.group_program !== "race_me_up")
		for (const k of RACE_ME_UP_FIELDS) foreign.add(k);
	if (kind === "grup" && values.group_program !== "optimokid")
		for (const k of OPTIMOKID_FIELDS) foreign.add(k);
	const pairs: ReadonlyArray<readonly [string, string]> = [
		["parent_important", "parent_important_note"],
		["program_change", "program_change_note"],
		["coordinator_flag", "coordinator_note"],
	];
	for (const [flag, note] of pairs) if (values[flag] !== true) foreign.add(note);
	return Object.fromEntries(Object.entries(values).filter(([k]) => !foreign.has(k)));
}

/**
 * What the form requires beyond each field's own type: the line after „altceva”, after a behaviour other than „nimic
 * deosebit”, after stagnation or regression, after another program, a film, a game, after each "yes"; an objective with its
 * area, text and result; no more successes than trials. A missing line is `required` (a draft may leave it), a wrong
 * one `invalid`. Problems name the field, never the value (it is clinical text).
 */
export function sessionFeedbackProblems(values: Values): ReadonlyArray<ResponseProblem> {
	const problems: ResponseProblem[] = [];
	const need = (when: boolean, field: string): void => {
		if (when && text(values[field]) === "") problems.push({ field, code: "required" });
	};
	need(values.arrival === "altceva", "arrival_other");
	const behaviours = list(values.behaviours);
	if (behaviours.includes(NOTHING_NOTABLE) && behaviours.length > 1)
		problems.push({ field: "behaviours", code: "invalid" });
	need(
		behaviours.some((b) => b !== NOTHING_NOTABLE),
		"behaviour_note",
	);
	need(values.evolution === "stagnare" || values.evolution === "regres", "evolution_note");
	const areas = valuesOf(AREAS);
	const results = valuesOf(OBJECTIVE_RESULTS);
	for (const row of rows(values.objectives)) {
		if (!areas.includes(text(row.area)) || !results.includes(text(row.result))) {
			problems.push({ field: "objectives", code: "invalid" });
			break;
		}
		if (text(row.objective) === "") {
			problems.push({ field: "objectives", code: "required" });
			break;
		}
	}
	const kind = values.session_kind;
	if (kind === "aba") {
		const ok = typeof values.aba_success === "number" && typeof values.aba_trials === "number";
		const integers = [values.aba_success, values.aba_trials].every(
			(n) => n === undefined || (typeof n === "number" && Number.isInteger(n)),
		);
		if (!integers || (ok && Number(values.aba_success) > Number(values.aba_trials)))
			problems.push({ field: "aba_success", code: "invalid" });
	}
	if (kind === "logopedie") {
		const n = values.speech_correct;
		if (n !== undefined && !(typeof n === "number" && Number.isInteger(n)))
			problems.push({ field: "speech_correct", code: "invalid" });
	}
	if (kind === "neurofeedback") {
		need(list(values.nf_programs).includes(OTHER_PROGRAM), "nf_program_other");
		const used = list(values.nf_feedback);
		need(used.includes("media_player"), "nf_media");
		need(used.includes("game"), "nf_game");
		need(list(values.nf_state).includes("altceva"), "nf_state_other");
	}
	need(values.parent_important === true, "parent_important_note");
	need(values.program_change === true, "program_change_note");
	need(values.coordinator_flag === true, "coordinator_note");
	return problems;
}

/** What the coordinator is shown above the day's feedback, in this order. */
export const FEEDBACK_FLAGS = ["coordinator", "parent", "program", "regress", "risk"] as const;
export type FeedbackFlag = (typeof FEEDBACK_FLAGS)[number];

/** The flags a feedback raises, each with the line the therapist wrote for it ("" when there is none). */
export function feedbackFlags(values: Values): ReadonlyArray<{ flag: FeedbackFlag; note: string }> {
	const raised: Array<{ flag: FeedbackFlag; note: string }> = [];
	if (values.coordinator_flag === true)
		raised.push({ flag: "coordinator", note: text(values.coordinator_note) });
	if (values.parent_important === true)
		raised.push({ flag: "parent", note: text(values.parent_important_note) });
	if (values.program_change === true)
		raised.push({ flag: "program", note: text(values.program_change_note) });
	if (values.evolution === "regres")
		raised.push({ flag: "regress", note: text(values.evolution_note) });
	if (values.session_kind === "psihoterapie" && values.pt_risk === true)
		raised.push({ flag: "risk", note: text(values.pt_theme) });
	return raised;
}
