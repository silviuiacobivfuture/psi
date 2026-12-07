/**
 * The choices of the session feedback, as the clinic named them (INBUNATATI-4, 2026-12-07): each one a stable value the
 * records keep and the two languages a person reads. The form (templates/session-feedback.ts), its rules and the
 * console's screens all read them from here, so a choice cannot be spelled two ways.
 */
export interface Choice {
	readonly value: string;
	readonly ro: string;
	readonly en: string;
}

const c = (value: string, ro: string, en: string): Choice => ({ value, ro, en });

/** The parts of the form that depend on the kind of session: one is shown, by the service or the therapist's pick. */
export const SESSION_KINDS = [
	c("aba", "ABA, PECS, Cutia Logopedică CRIIN", "ABA, PECS, CRIIN speech box"),
	c("logopedie", "Logopedie", "Speech therapy"),
	c("neurofeedback", "Neurofeedback (ILF)", "Neurofeedback (ILF)"),
	c("psihoterapie", "Psihoterapie / TCC", "Psychotherapy / CBT"),
	c("grup", "Grup (OPTIMOKID, Race Me Up)", "Group (OPTIMOKID, Race Me Up)"),
	c(
		"psihomotricitate",
		"Psihomotricitate / integrare senzorială",
		"Psychomotricity / sensory integration",
	),
	c("alta", "Altă ședință (fără parte specifică)", "Another session (no specific part)"),
] as const;
export type SessionKind = (typeof SESSION_KINDS)[number]["value"];

export const ARRIVAL = [
	c("calm", "calm", "calm"),
	c("agitat", "agitat", "agitated"),
	c("obosit", "obosit", "tired"),
	c("plans", "a plâns la despărțire", "cried at separation"),
	c("altceva", "altceva", "something else"),
] as const;

/** Cooperation, and the group's participation, interaction and rules: one scale. */
export const SCALE = [
	c("foarte_buna", "foarte bună", "very good"),
	c("buna", "bună", "good"),
	c("variabila", "variabilă", "variable"),
	c("slaba", "slabă", "poor"),
] as const;

/** The areas an objective belongs to, until the children's programmes are kept in the platform. */
export const AREAS = [
	c("atentie", "atenție", "attention"),
	c("imitatie", "imitație", "imitation"),
	c("limbaj", "limbaj", "language"),
	c("comunicare", "comunicare / PECS", "communication / PECS"),
	c("motricitate", "motricitate", "motor skills"),
	c("autonomie", "autonomie", "self-care"),
	c("emotii", "emoții", "emotions"),
	c("comportament", "comportament", "behaviour"),
	c("alta", "altă arie", "another area"),
] as const;

export const OBJECTIVE_RESULTS = [
	c("independent", "independent", "independent"),
	c("cu_ajutor", "cu ajutor", "with help"),
	c("nereusit", "nereușit", "not achieved"),
] as const;

/** „Nimic deosebit” is the one behaviour that needs no line and stands alone. */
export const NOTHING_NOTABLE = "nimic";
export const BEHAVIOURS = [
	c(NOTHING_NOTABLE, "nimic deosebit", "nothing notable"),
	c("refuz", "refuz", "refusal"),
	c("criza", "criză", "meltdown"),
	c("autostimulari", "autostimulări", "self-stimulation"),
	c("agresivitate", "agresivitate", "aggression"),
	c("autoagresivitate", "autoagresivitate", "self-harm"),
	c("fuga", "fugă", "running away"),
] as const;

export const EVOLUTION = [
	c("progres", "progres", "progress"),
	c("stagnare", "stagnare", "no change"),
	c("regres", "regres", "regression"),
] as const;

export const PROMPTS = [
	c("independent", "independent", "independent"),
	c("gestual", "gestual", "gestural"),
	c("verbal", "verbal", "verbal"),
	c("fizic_partial", "fizic parțial", "partial physical"),
	c("fizic_total", "fizic total", "full physical"),
] as const;

export const PECS_PHASES = [
	c("1", "Etapa I", "Phase I"),
	c("2", "Etapa a II-a", "Phase II"),
	c("3", "Etapa a III-a", "Phase III"),
	c("4", "Etapa a IV-a", "Phase IV"),
	c("5", "Etapa a V-a", "Phase V"),
	c("6", "Etapa a VI-a", "Phase VI"),
] as const;

export const SPEECH_LEVELS = [
	c("izolat", "izolat", "isolated"),
	c("silaba", "silabă", "syllable"),
	c("cuvant", "cuvânt", "word"),
	c("propozitie", "propoziție", "sentence"),
	c("spontan", "vorbire spontană", "spontaneous speech"),
] as const;

export const OTHER_PROGRAM = "alt";
export const NF_PROGRAMS = [
	c("t4_p4", "T4-P4", "T4-P4"),
	c("t3_t4", "T3-T4", "T3-T4"),
	c("t4_fp2", "T4-FP2", "T4-FP2"),
	c("t4_f8", "T4-F8", "T4-F8"),
	c("t3_f1", "T3-F1", "T3-F1"),
	c("t3_f3", "T3-F3", "T3-F3"),
	c("alfa_theta", "Alfa-Theta", "Alpha-Theta"),
	c("synchrony", "Synchrony", "Synchrony"),
	c(OTHER_PROGRAM, "alt program", "another program"),
] as const;

export const NF_FEEDBACK = [
	c("media_player", "Media Player", "Media Player"),
	c("inner_tube", "Inner Tube", "Inner Tube"),
	c("game", "Game", "Game"),
] as const;

export const NF_STATES = [
	c("linistit", "liniștit", "calm"),
	c("somnolent", "somnolent", "drowsy"),
	c("agitat", "agitat", "agitated"),
	c("dureri_cap", "dureri de cap", "headache"),
	c("altceva", "altceva", "something else"),
] as const;

export const GROUP_PROGRAMS = [
	c("optimokid", "OPTIMOKID", "OPTIMOKID"),
	c("race_me_up", "Race Me Up", "Race Me Up"),
] as const;

export const TOLERANCE = [
	c("bine", "bine", "well"),
	c("partial", "parțial", "partly"),
	c("greu", "cu greu", "poorly"),
] as const;

/** The values of a list, for a membership test. */
export const valuesOf = (list: ReadonlyArray<Choice>): ReadonlyArray<string> =>
	list.map((x) => x.value);
