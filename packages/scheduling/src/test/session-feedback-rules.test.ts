import { describe, expect, it } from "vitest";
import {
	formDefinitionSchema,
	recordAnswers,
	SEED_FORM_TEMPLATES,
	SESSION_FEEDBACK,
	SESSION_FEEDBACK_KEY,
	sessionFeedback,
	validateRecord,
} from "../clinic";

const {
	feedbackFlags,
	FEEDBACK_FLAGS,
	KIND_FIELDS,
	keptSessionFeedback,
	SESSION_KINDS,
	sessionFeedbackProblems,
	sessionKindOfService,
} = sessionFeedback;

/** The smallest final feedback: only the evolution, which is the one answer always required. */
const minimal = { evolution: "progres" } as const;
const problemsOf = (values: Record<string, unknown>) =>
	sessionFeedbackProblems(values).map((p) => `${p.field}:${p.code}`);

describe("the session feedback form (version 2)", () => {
	it("is a valid, bilingual, seeded form of version 2, its key unchanged", () => {
		expect(formDefinitionSchema.safeParse(SESSION_FEEDBACK).success).toBe(true);
		expect(SESSION_FEEDBACK.key).toBe(SESSION_FEEDBACK_KEY);
		expect(SESSION_FEEDBACK.version).toBe(2);
		expect(SEED_FORM_TEMPLATES).toContain(SESSION_FEEDBACK);
		for (const f of SESSION_FEEDBACK.fields) {
			expect(f.label.ro.length).toBeGreaterThan(0);
			expect(f.label.en.length).toBeGreaterThan(0);
			for (const o of f.options) expect(o.label.ro.length * o.label.en.length).toBeGreaterThan(0);
		}
	});

	it("requires only the evolution of every field on its own", () => {
		expect(SESSION_FEEDBACK.fields.filter((f) => f.required).map((f) => f.key)).toEqual([
			"evolution",
		]);
	});

	it("keeps version 1's free text, so a feedback written with it still reads and validates", () => {
		expect(validateRecord(SESSION_FEEDBACK, { feedback: "text vechi" }).ok).toBe(false);
		const check = validateRecord(SESSION_FEEDBACK, { ...minimal, feedback: "text vechi" });
		expect(check.ok).toBe(true);
	});

	it("names every field of each kind's part in the form, and each field in at most one part", () => {
		const keys = new Set(SESSION_FEEDBACK.fields.map((f) => f.key));
		const seen = new Set<string>();
		for (const fields of Object.values(KIND_FIELDS))
			for (const k of fields) {
				expect(keys.has(k)).toBe(true);
				expect(seen.has(k)).toBe(false);
				seen.add(k);
			}
		expect(Object.keys(KIND_FIELDS).sort()).toEqual(SESSION_KINDS.map((k) => k.value).sort());
	});

	it("offers the clinic's neurofeedback programs exactly as she listed them", () => {
		const programs = SESSION_FEEDBACK.fields.find((f) => f.key === "nf_programs");
		expect(programs?.options.map((o) => o.label.ro)).toEqual([
			"T4-P4",
			"T3-T4",
			"T4-FP2",
			"T4-F8",
			"T3-F1",
			"T3-F3",
			"Alfa-Theta",
			"Synchrony",
			"alt program",
		]);
	});
});

describe("the rules between the answers", () => {
	it("accepts the minimal feedback, and refuses none of the empty optional lines", () => {
		expect(problemsOf(minimal)).toEqual([]);
		expect(validateRecord(SESSION_FEEDBACK, minimal).ok).toBe(true);
	});

	it("refuses a feedback with no evolution, and one with an evolution not offered", () => {
		expect(validateRecord(SESSION_FEEDBACK, {}).ok).toBe(false);
		expect(validateRecord(SESSION_FEEDBACK, { evolution: "altceva" }).ok).toBe(false);
	});

	it.each([
		["arrival altceva", { arrival: "altceva" }, "arrival_other"],
		["a behaviour", { behaviours: ["criza"] }, "behaviour_note"],
		["stagnation", { evolution: "stagnare" }, "evolution_note"],
		["regression", { evolution: "regres" }, "evolution_note"],
		[
			"another nf program",
			{ session_kind: "neurofeedback", nf_programs: ["alt"] },
			"nf_program_other",
		],
		["Media Player", { session_kind: "neurofeedback", nf_feedback: ["media_player"] }, "nf_media"],
		["Game", { session_kind: "neurofeedback", nf_feedback: ["game"] }, "nf_game"],
		[
			"another nf state",
			{ session_kind: "neurofeedback", nf_state: ["altceva"] },
			"nf_state_other",
		],
		["parent passed something", { parent_important: true }, "parent_important_note"],
		["programme improvements", { program_change: true }, "program_change_note"],
		["other flags", { coordinator_flag: true }, "coordinator_note"],
	])("asks for the line after %s, as required (a draft may leave it)", (_name, extra, field) => {
		expect(problemsOf({ ...minimal, ...extra })).toEqual([`${field}:required`]);
		expect(problemsOf({ ...minimal, ...extra, [field]: "   " })).toEqual([`${field}:required`]);
		expect(problemsOf({ ...minimal, ...extra, [field]: "un rând" })).toEqual([]);
	});

	it("needs no line for „nimic deosebit”, and refuses it beside another behaviour", () => {
		expect(problemsOf({ ...minimal, behaviours: ["nimic"] })).toEqual([]);
		expect(problemsOf({ ...minimal, behaviours: ["nimic", "fuga"], behaviour_note: "x" })).toEqual([
			"behaviours:invalid",
		]);
	});

	it("needs no line after progress, nor after a „no”", () => {
		expect(
			problemsOf({
				evolution: "progres",
				parent_important: false,
				program_change: false,
				coordinator_flag: false,
			}),
		).toEqual([]);
	});

	it("takes objectives with an area and a result from the lists and a text; refuses anything else", () => {
		const row = { area: "limbaj", objective: "cere apă", result: "cu_ajutor" };
		expect(problemsOf({ ...minimal, objectives: [row] })).toEqual([]);
		expect(problemsOf({ ...minimal, objectives: [row, { ...row, area: "x" }] })).toEqual([
			"objectives:invalid",
		]);
		expect(problemsOf({ ...minimal, objectives: [{ ...row, result: "bine" }] })).toEqual([
			"objectives:invalid",
		]);
		expect(
			problemsOf({ ...minimal, objectives: [{ area: "limbaj", result: "independent" }] }),
		).toEqual(["objectives:required"]);
	});

	it("refuses more ABA successes than trials, and a fraction of one; takes equal and fewer", () => {
		const aba = { ...minimal, session_kind: "aba" };
		expect(problemsOf({ ...aba, aba_success: 7, aba_trials: 10 })).toEqual([]);
		expect(problemsOf({ ...aba, aba_success: 10, aba_trials: 10 })).toEqual([]);
		expect(problemsOf({ ...aba, aba_success: 11, aba_trials: 10 })).toEqual([
			"aba_success:invalid",
		]);
		expect(problemsOf({ ...aba, aba_success: 2.5, aba_trials: 10 })).toEqual([
			"aba_success:invalid",
		]);
		expect(problemsOf({ ...aba, aba_success: 3 })).toEqual([]);
	});

	it("bounds the speech therapy's correct answers to whole numbers out of ten", () => {
		const speech = { ...minimal, session_kind: "logopedie" };
		expect(validateRecord(SESSION_FEEDBACK, { ...speech, speech_correct: 10 }).ok).toBe(true);
		expect(validateRecord(SESSION_FEEDBACK, { ...speech, speech_correct: 11 }).ok).toBe(false);
		expect(validateRecord(SESSION_FEEDBACK, { ...speech, speech_correct: 4.5 }).ok).toBe(false);
	});
});

describe("what a feedback keeps", () => {
	it("keeps only its kind's part, never another's the therapist opened and left", () => {
		const kept = keptSessionFeedback({
			...minimal,
			session_kind: "neurofeedback",
			nf_programs: ["t4_p4"],
			aba_target: "left from the ABA part",
			pt_risk: true,
		});
		expect(kept).toEqual({ ...minimal, session_kind: "neurofeedback", nf_programs: ["t4_p4"] });
	});

	it("keeps no part at all without a kind, and the common and end parts always", () => {
		expect(
			keptSessionFeedback({ ...minimal, aba_target: "x", told_parent: "ok", new_today: "a" }),
		).toEqual({ ...minimal, told_parent: "ok", new_today: "a" });
	});

	it("keeps Race Me Up's results only for Race Me Up, the home item only for OPTIMOKID", () => {
		const group = { ...minimal, session_kind: "grup", rmu_track: "12 s", optimokid_home: "fișa 3" };
		expect(keptSessionFeedback({ ...group, group_program: "race_me_up" })).toEqual({
			...minimal,
			session_kind: "grup",
			group_program: "race_me_up",
			rmu_track: "12 s",
		});
		expect(keptSessionFeedback({ ...group, group_program: "optimokid" })).toEqual({
			...minimal,
			session_kind: "grup",
			group_program: "optimokid",
			optimokid_home: "fișa 3",
		});
	});

	it("keeps the line after a „yes” only with its „yes”", () => {
		expect(
			keptSessionFeedback({ ...minimal, parent_important: false, parent_important_note: "x" }),
		).toEqual({ ...minimal, parent_important: false });
		expect(
			keptSessionFeedback({ ...minimal, coordinator_flag: true, coordinator_note: "x" }),
		).toEqual({ ...minimal, coordinator_flag: true, coordinator_note: "x" });
	});

	it("is what recordAnswers keeps for this form, and nothing is dropped for any other form", () => {
		const other = SEED_FORM_TEMPLATES.find((t) => t.key !== SESSION_FEEDBACK_KEY);
		if (other === undefined) throw new Error("no other form");
		const odd = { aba_target: "kept", whatever: 1 };
		expect(recordAnswers(other, odd)).toEqual(odd);
		// The other kind's part is dropped; a field no form has is kept, and the form's own check refuses it.
		expect(recordAnswers(SESSION_FEEDBACK, odd)).toEqual({ whatever: 1 });
		expect(validateRecord(SESSION_FEEDBACK, { ...minimal, whatever: 1 })).toMatchObject({
			ok: false,
			problems: [{ field: "whatever", code: "unknown_field" }],
		});
	});
});

describe("the coordinator's flags", () => {
	it("raises none for a plain feedback", () => {
		expect(feedbackFlags(minimal)).toEqual([]);
	});

	it("raises each flag with its line, in the coordinator's order", () => {
		const all = feedbackFlags({
			evolution: "regres",
			evolution_note: "nu mai cere",
			session_kind: "psihoterapie",
			pt_risk: true,
			pt_theme: "anxietate",
			parent_important: true,
			parent_important_note: "schimbă școala",
			program_change: true,
			program_change_note: "mai mult PECS",
			coordinator_flag: true,
			coordinator_note: "sună mama",
		});
		expect(all.map((f) => f.flag)).toEqual([...FEEDBACK_FLAGS]);
		expect(all.map((f) => f.note)).toEqual([
			"sună mama",
			"schimbă școala",
			"mai mult PECS",
			"nu mai cere",
			"anxietate",
		]);
	});

	it("raises risk only for a psychotherapy session's „yes”, and no flag for a „no”", () => {
		expect(feedbackFlags({ ...minimal, session_kind: "aba", pt_risk: true })).toEqual([]);
		expect(feedbackFlags({ ...minimal, session_kind: "psihoterapie", pt_risk: false })).toEqual([]);
		expect(feedbackFlags({ ...minimal, parent_important: false, coordinator_flag: false })).toEqual(
			[],
		);
	});

	it("raises regression but not stagnation", () => {
		expect(feedbackFlags({ evolution: "stagnare", evolution_note: "x" })).toEqual([]);
		expect(feedbackFlags({ evolution: "regres" })).toEqual([{ flag: "regress", note: "" }]);
	});
});

describe("the kind of session a service says", () => {
	it.each([
		["Neurofeedback", "neurofeedback"],
		["Sesiune ILF", "neurofeedback"],
		["Terapie ABA", "aba"],
		["PECS", "aba"],
		["Cutia Logopedică CRIIN", "aba"],
		["Logopedie", "logopedie"],
		["Psihoterapie individuală", "psihoterapie"],
		["Terapie cognitiv-comportamentală", "psihoterapie"],
		["TCC copii", "psihoterapie"],
		["Race Me Up", "grup"],
		["OPTIMOKID", "grup"],
		["Terapie de integrare senzorială", "psihomotricitate"],
		["Psihomotricitate", "psihomotricitate"],
	])("%s opens the %s part", (name, kind) => {
		expect(sessionKindOfService(name)).toBe(kind);
	});

	it.each([
		"Evaluare QEEG",
		"Consultație",
		"",
		"Abatere",
	])("%s says no kind (the therapist picks)", (name) => {
		expect(sessionKindOfService(name)).toBeNull();
	});
});
