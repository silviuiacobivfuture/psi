import { type FormField, formDefinitionSchema, type TableColumn } from "../forms";
import {
	ARRIVAL,
	BEHAVIOURS,
	type Choice,
	EVOLUTION,
	GROUP_PROGRAMS,
	NF_FEEDBACK,
	NF_PROGRAMS,
	NF_STATES,
	PECS_PHASES,
	PROMPTS,
	SCALE,
	SESSION_KINDS,
	SPEECH_LEVELS,
	TOLERANCE,
} from "../session-feedback/options";
import { col, f } from "./build";

/** The key of the session feedback: what the console and the service recognise it by. */
export const SESSION_FEEDBACK_KEY = "session-feedback";

const options = (list: ReadonlyArray<Choice>) =>
	list.map((o) => ({ value: o.value, label: { ro: o.ro, en: o.en } }));
const pick = (key: string, ro: string, en: string, list: ReadonlyArray<Choice>): FormField => ({
	...f.choice(key, ro, en),
	options: options(list),
});
const ticks = (key: string, ro: string, en: string, list: ReadonlyArray<Choice>): FormField => ({
	...f.multi(key, ro, en),
	options: options(list),
});
const yesno = (key: string, ro: string, en: string): FormField => ({
	...f.text(key, ro, en),
	type: "yesno",
});
const count = (key: string, ro: string, en: string, max: number): FormField => ({
	...f.number(key, ro, en),
	min: 0,
	max,
});

/** An objective worked: its area, what it is, and how the child did. Area and result are checked by the rules. */
const OBJECTIVE_COLUMNS: ReadonlyArray<TableColumn> = [
	col("area", "Aria", "Area", "choice"),
	col("objective", "Obiectivul", "Objective", "text"),
	col("result", "Rezultat", "Result", "choice"),
];

/**
 * The feedback a therapist writes after a session she held (INBUNATATI-4, the clinic's own text, 2026-12-07): internal,
 * read by the programme coordinator every day, never sent to a parent. Mostly ticks, so it is filled in two or three
 * minutes between sessions: a common part, a part by the kind of session, and an end part with the parent's word and
 * what the coordinator must see. Saved at its session (the record names its appointment, which this form requires) and so
 * in the child's file. What a field requires only in some answers (a line after „altceva”, after a behaviour, after
 * stagnation or regression...) is in session-feedback/rules.ts.
 *
 * Version 2. Version 1 was one free text, `feedback`, kept here as „Alte observații” so the records written with it read
 * and change as before. Governed by `report_custom` (permissions/catalogue.ts).
 */
export const SESSION_FEEDBACK = formDefinitionSchema.parse({
	key: SESSION_FEEDBACK_KEY,
	version: 2,
	kind: "report",
	title: { ro: "Feedback ședință", en: "Session feedback" },
	fields: [
		// The common part.
		pick("arrival", "Starea la venire", "State on arrival", ARRIVAL),
		f.text("arrival_other", "Altă stare la venire", "Other state on arrival"),
		pick("cooperation", "Cooperarea", "Cooperation", SCALE),
		f.table("objectives", "Obiectivele lucrate", "Objectives worked on", OBJECTIVE_COLUMNS),
		ticks("behaviours", "Comportamente", "Behaviours", BEHAVIOURS),
		f.text("behaviour_note", "Ce a declanșat și cât a durat", "What triggered it and how long"),
		f.text("new_today", "Ceva nou azi", "Something new today"),
		{ ...pick("evolution", "Evoluția", "Progress", EVOLUTION), required: true },
		f.text("evolution_note", "Ce observi", "What you notice"),
		// The part by the kind of session.
		pick("session_kind", "Tipul ședinței", "Kind of session", SESSION_KINDS),
		f.text("aba_target", "Ținta lucrată", "Target worked on"),
		count("aba_success", "Reușite", "Successes", 1000),
		count("aba_trials", "Încercări", "Trials", 1000),
		pick("aba_prompt", "Ajutorul primit", "Prompt given", PROMPTS),
		pick("aba_pecs_phase", "Etapa PECS", "PECS phase", PECS_PHASES),
		f.text("speech_sound", "Sunetul lucrat", "Sound worked on"),
		pick("speech_level", "Nivelul", "Level", SPEECH_LEVELS),
		count("speech_correct", "Corecte din 10", "Correct out of 10", 10),
		ticks("nf_programs", "Program lucrat", "Program used", NF_PROGRAMS),
		f.text("nf_program_other", "Alt program", "Other program"),
		f.text("nf_frequency", "Frecvența de lucru", "Training frequency"),
		ticks("nf_feedback", "Feedback folosit", "Feedback used", NF_FEEDBACK),
		f.text("nf_media", "Ce a vizionat (Media Player)", "What was watched (Media Player)"),
		f.text("nf_game", "Ce joc (Game)", "Which game (Game)"),
		ticks("nf_state", "Starea în ședință și după", "State during and after", NF_STATES),
		f.text("nf_state_other", "Altă stare", "Other state"),
		f.text(
			"nf_between",
			"Între ședințe, după spusele părintelui (somn, stare, schimbări)",
			"Between sessions, as the parent tells (sleep, mood, changes)",
		),
		f.text("pt_theme", "Tema ședinței", "Theme of the session"),
		f.text("pt_technique", "Tehnica folosită", "Technique used"),
		f.text("pt_homework", "Sarcina pentru acasă", "Homework"),
		yesno("pt_risk", "Semnale de risc", "Risk signals"),
		pick("group_program", "Programul", "Program", GROUP_PROGRAMS),
		pick("group_participation", "Participarea", "Participation", SCALE),
		pick("group_interaction", "Interacțiunea cu ceilalți", "Interaction with others", SCALE),
		pick(
			"group_rules",
			"Respectarea regulilor și așteptarea rândului",
			"Following rules and waiting one's turn",
			SCALE,
		),
		f.text("rmu_track", "Race Me Up: traseu", "Race Me Up: track"),
		f.text("rmu_simulator", "Race Me Up: simulator", "Race Me Up: simulator"),
		f.text("rmu_eye_tracker", "Race Me Up: eye tracker", "Race Me Up: eye tracker"),
		f.text("pm_activities", "Activitățile făcute", "Activities done"),
		pick("pm_tolerance", "Cum le-a tolerat copilul", "How the child tolerated them", TOLERANCE),
		pick("pm_coordination", "Coordonarea", "Coordination", SCALE),
		// The end part.
		f.text("told_parent", "Ce i-ai spus părintelui", "What you told the parent"),
		f.text("optimokid_home", "Elementul dat pentru acasă", "What was given for home"),
		f.text(
			"parent_feedback",
			"Feedbackul părintelui (acasă, grădiniță/școală, schimbări)",
			"The parent's feedback (home, kindergarten/school, changes)",
		),
		yesno(
			"parent_important",
			"Părintele a transmis ceva important pentru coordonator?",
			"Did the parent pass on something important for the coordinator?",
		),
		f.text("parent_important_note", "Ce a transmis", "What they passed on"),
		yesno(
			"program_change",
			"Îmbunătățiri necesare programului de intervenție?",
			"Does the intervention programme need improving?",
		),
		f.text("program_change_note", "Ce propui", "What you propose"),
		yesno(
			"coordinator_flag",
			"Alte semnalări pentru coordonator?",
			"Anything else for the coordinator?",
		),
		f.text("coordinator_note", "Motivul", "The reason"),
		f.longtext("feedback", "Alte observații", "Other notes"),
	],
});
