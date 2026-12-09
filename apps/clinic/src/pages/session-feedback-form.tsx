import { type FormDefinition, type FormField, sessionFeedback } from "@psi/scheduling/clinic";
import { Icon } from "@psi/ui/admin";
import type { JSX } from "hono/jsx/jsx-runtime";
import { at, type Locale } from "../lib/i18n";
import { cellName } from "../lib/record-form";
import { m } from "../paraglide/messages.js";

type Values = Readonly<Record<string, unknown>>;
type Problems = ReadonlyMap<string, "required" | "invalid">;

/**
 * When a line or a part shows: `field:a,b` while one of those answers is picked, `field:!a` while any answer other than
 * that one is. The page decides it first (no flash), the script below again on every tick.
 */
type When = `${string}:${string}`;

const picked = (v: unknown): ReadonlyArray<string> =>
	Array.isArray(v)
		? v.filter((x): x is string => typeof x === "string")
		: typeof v === "string"
			? [v]
			: v === true
				? ["yes"]
				: v === false
					? ["no"]
					: [];

/** Whether a `When` holds for these answers. */
export function shows(when: When, values: Values): boolean {
	const at = when.indexOf(":");
	const field = when.slice(0, at);
	const rule = when.slice(at + 1);
	const answers = picked(values[field]);
	if (rule.startsWith("!")) return answers.some((a) => a !== rule.slice(1));
	return answers.some((a) => rule.split(",").includes(a));
}

interface Shared {
	def: FormDefinition;
	values: Values;
	locale: Locale;
	problems: Problems;
}

const fieldOf = (def: FormDefinition, key: string): FormField => {
	const f = def.fields.find((x) => x.key === key);
	if (f === undefined) throw new Error(`the session feedback has no field ${key}`);
	return f;
};

function Problem({ s, k }: { s: Shared; k: string }): JSX.Element | null {
	const p = s.problems.get(k);
	if (p === undefined) return null;
	const o = at(s.locale);
	return (
		<span class="sf-problem" data-problem={k}>
			{p === "required" ? m.sf_problem_required({}, o) : m.sf_problem_invalid({}, o)}
		</span>
	);
}

/** One question of ticks: a chip per option, one answer (radio) or several (checkbox). */
function Ticks({ s, k, hint }: { s: Shared; k: string; hint?: string }): JSX.Element {
	const field = fieldOf(s.def, k);
	const many = field.type === "multichoice";
	const chosen = picked(s.values[k]);
	const o = at(s.locale);
	return (
		<fieldset
			class={`sf-q${s.problems.has(k) ? " sf-q--problem" : ""}`}
			data-field={k}
			data-type={field.type}
		>
			<legend>
				{field.label[s.locale]}
				{field.required ? ` (${m.sf_required({}, o)})` : ""}
			</legend>
			{hint === undefined ? null : <span class="sf-q__hint">{hint}</span>}
			<div class="sf-chips">
				{field.options.map((opt) => (
					<label key={opt.value} class="sf-chip">
						<input
							type={many ? "checkbox" : "radio"}
							name={`f.${k}`}
							value={opt.value}
							checked={chosen.includes(opt.value)}
							required={!many && field.required}
						/>
						<span>{opt.label[s.locale]}</span>
					</label>
				))}
			</div>
			<Problem s={s} k={k} />
		</fieldset>
	);
}

/** A yes/no question as two chips. */
function YesNo({ s, k }: { s: Shared; k: string }): JSX.Element {
	const field = fieldOf(s.def, k);
	const o = at(s.locale);
	const v = s.values[k];
	return (
		<fieldset class="sf-q" data-field={k} data-type="yesno">
			<legend>{field.label[s.locale]}</legend>
			<div class="sf-chips">
				<label class="sf-chip">
					<input type="radio" name={`f.${k}`} value="no" checked={v === false} />
					<span>{m.sf_no({}, o)}</span>
				</label>
				<label class="sf-chip">
					<input type="radio" name={`f.${k}`} value="yes" checked={v === true} />
					<span>{m.sf_yes({}, o)}</span>
				</label>
			</div>
		</fieldset>
	);
}

/**
 * A short line. With `when`, it shows only while that holds; with `need`, it is required while it shows (the browser
 * asks for it before "Finalizează"; the draft is saved without it).
 */
function Line({
	s,
	k,
	when,
	need,
	numeric,
}: {
	s: Shared;
	k: string;
	when?: When;
	need?: boolean;
	numeric?: boolean;
}): JSX.Element {
	const field = fieldOf(s.def, k);
	const shown = when === undefined || shows(when, s.values);
	const value = s.values[k];
	return (
		<label
			class={`adm-field sf-line${s.problems.has(k) ? " sf-q--problem" : ""}`}
			data-field={k}
			data-when={when}
			hidden={!shown}
		>
			<span class="sf-q__label">{field.label[s.locale]}</span>
			<input
				class="adm-input"
				name={`f.${k}`}
				maxlength={numeric === true ? 4 : 4000}
				inputmode={numeric === true ? "numeric" : "text"}
				value={typeof value === "string" || typeof value === "number" ? String(value) : ""}
				data-need={need === true ? "" : undefined}
				required={need === true && shown}
			/>
			<Problem s={s} k={k} />
		</label>
	);
}

/** A part shown only for one answer (the kind of session, the group's program). */
function Part({
	s,
	when,
	children,
}: {
	s: Shared;
	when: When;
	children: JSX.Element | JSX.Element[];
}): JSX.Element {
	return (
		<div class="sf-when adm-stack" data-when={when} hidden={!shows(when, s.values)}>
			{children}
		</div>
	);
}

/** The objectives worked: rows of area, objective and result, added and removed like the forms' tables. */
function Objectives({ s }: { s: Shared }): JSX.Element {
	const o = at(s.locale);
	const field = fieldOf(s.def, "objectives");
	const held = (Array.isArray(s.values.objectives) ? s.values.objectives : []).filter(
		(r): r is Record<string, unknown> => typeof r === "object" && r !== null,
	);
	const row = (i: number | "__i__", r: Record<string, unknown>): JSX.Element => {
		const name = (col: string): string => cellName("objectives", i as number, col);
		return (
			<fieldset class="sf-objective" data-row>
				<label class="adm-field">
					<span>{field.columns?.[0]?.label[s.locale]}</span>
					<select class="adm-input" name={name("area")}>
						<option value="">—</option>
						{sessionFeedback.AREAS.map((a) => (
							<option key={a.value} value={a.value} selected={r.area === a.value}>
								{a[s.locale]}
							</option>
						))}
					</select>
				</label>
				<label class="adm-field">
					<span>{field.columns?.[1]?.label[s.locale]}</span>
					<input
						class="adm-input"
						name={name("objective")}
						maxlength={4000}
						placeholder={m.sf_objective_placeholder({}, o)}
						value={typeof r.objective === "string" ? r.objective : ""}
					/>
				</label>
				<div class="sf-chips" role="radiogroup" aria-label={field.columns?.[2]?.label[s.locale]}>
					{sessionFeedback.OBJECTIVE_RESULTS.map((x) => (
						<label key={x.value} class="sf-chip">
							<input
								type="radio"
								name={name("result")}
								value={x.value}
								checked={r.result === x.value}
							/>
							<span>{x[s.locale]}</span>
						</label>
					))}
				</div>
				<button type="button" class="adm-btn adm-btn--ghost" data-remove-row>
					{m.sf_objective_remove({}, o)}
				</button>
			</fieldset>
		);
	};
	return (
		<div
			class={`sf-q${s.problems.has("objectives") ? " sf-q--problem" : ""}`}
			data-field="objectives"
		>
			<span class="sf-q__label">{field.label[s.locale]}</span>
			<span class="sf-q__hint">{m.sf_objectives_hint({}, o)}</span>
			<div class="cl-table" data-table="objectives" data-next={Math.max(held.length, 1)}>
				{(held.length === 0 ? [{}] : held).map((r, i) => (
					<div key={i}>{row(i, r)}</div>
				))}
				<template data-row-template>{row("__i__", {})}</template>
				<button type="button" class="adm-btn" data-add-row>
					<Icon name="plus" />
					{m.sf_objective_add({}, o)}
				</button>
			</div>
			<Problem s={s} k="objectives" />
		</div>
	);
}

/**
 * The session feedback's fields (INBUNATATI-4): the common part, the part of the session's kind (picked from its service,
 * changeable), and the end part; mostly ticks, a line only where one is needed. Posted as the generic filler posts
 * (`f.<key>`, the table's `f.objectives.<row>.<column>`), so the record is saved the same way as every other form.
 */
export function SessionFeedbackFields({
	def,
	values,
	locale,
	kind,
	problems,
}: {
	def: FormDefinition;
	values: Values;
	locale: Locale;
	/** The kind of session its service says, when the feedback names none yet. */
	kind: sessionFeedback.SessionKind | null;
	problems: Problems;
}): JSX.Element {
	const o = at(locale);
	const shown = {
		...values,
		...(values.session_kind === undefined && kind !== null ? { session_kind: kind } : {}),
	};
	const s: Shared = { def, values: shown, locale, problems };
	return (
		<div class="adm-stack" data-session-feedback-form>
			<section class="sf-part" aria-labelledby="sf-common">
				<h2 class="adm-h2" id="sf-common">
					{m.sf_part_common({}, o)}
				</h2>
				<Ticks s={s} k="arrival" />
				<Line s={s} k="arrival_other" when="arrival:altceva" need />
				<Ticks s={s} k="cooperation" />
				<Objectives s={s} />
				<Ticks s={s} k="behaviours" />
				<Line s={s} k="behaviour_note" when="behaviours:!nimic" need />
				<Line s={s} k="new_today" />
				<Ticks s={s} k="evolution" />
				<Line s={s} k="evolution_note" when="evolution:stagnare,regres" need />
			</section>
			<section class="sf-part" aria-labelledby="sf-kind">
				<h2 class="adm-h2" id="sf-kind">
					{m.sf_part_kind({}, o)}
				</h2>
				<Ticks s={s} k="session_kind" hint={kind === null ? undefined : m.sf_kind_hint({}, o)} />
				<Part s={s} when="session_kind:aba">
					<Line s={s} k="aba_target" />
					<div class="sf-score">
						<Line s={s} k="aba_success" numeric />
						<Line s={s} k="aba_trials" numeric />
					</div>
					<Ticks s={s} k="aba_prompt" />
					<Ticks s={s} k="aba_pecs_phase" />
				</Part>
				<Part s={s} when="session_kind:logopedie">
					<Line s={s} k="speech_sound" />
					<Ticks s={s} k="speech_level" />
					<Line s={s} k="speech_correct" numeric />
				</Part>
				<Part s={s} when="session_kind:neurofeedback">
					<Ticks s={s} k="nf_programs" />
					<Line s={s} k="nf_program_other" when="nf_programs:alt" need />
					<Line s={s} k="nf_frequency" />
					<Ticks s={s} k="nf_feedback" />
					<Line s={s} k="nf_media" when="nf_feedback:media_player" need />
					<Line s={s} k="nf_game" when="nf_feedback:game" need />
					<Ticks s={s} k="nf_state" />
					<Line s={s} k="nf_state_other" when="nf_state:altceva" need />
					<Line s={s} k="nf_between" />
				</Part>
				<Part s={s} when="session_kind:psihoterapie">
					<Line s={s} k="pt_theme" />
					<Line s={s} k="pt_technique" />
					<Line s={s} k="pt_homework" />
					<YesNo s={s} k="pt_risk" />
				</Part>
				<Part s={s} when="session_kind:grup">
					<Ticks s={s} k="group_program" />
					<Ticks s={s} k="group_participation" />
					<Ticks s={s} k="group_interaction" />
					<Ticks s={s} k="group_rules" />
					<Line s={s} k="rmu_track" when="group_program:race_me_up" />
					<Line s={s} k="rmu_simulator" when="group_program:race_me_up" />
					<Line s={s} k="rmu_eye_tracker" when="group_program:race_me_up" />
				</Part>
				<Part s={s} when="session_kind:psihomotricitate">
					<Line s={s} k="pm_activities" />
					<Ticks s={s} k="pm_tolerance" />
					<Ticks s={s} k="pm_coordination" />
				</Part>
			</section>
			<section class="sf-part" aria-labelledby="sf-end">
				<h2 class="adm-h2" id="sf-end">
					{m.sf_part_end({}, o)}
				</h2>
				<Line s={s} k="told_parent" />
				<Part s={s} when="session_kind:grup">
					<Line s={s} k="optimokid_home" when="group_program:optimokid" />
				</Part>
				<Line s={s} k="parent_feedback" />
				<YesNo s={s} k="parent_important" />
				<Line s={s} k="parent_important_note" when="parent_important:yes" need />
				<YesNo s={s} k="program_change" />
				<Line s={s} k="program_change_note" when="program_change:yes" need />
				<YesNo s={s} k="coordinator_flag" />
				<Line s={s} k="coordinator_note" when="coordinator_flag:yes" need />
				<label class="adm-field" data-field="feedback">
					<span class="sf-q__label">{fieldOf(def, "feedback").label[locale]}</span>
					<textarea class="adm-input" name="f.feedback" rows={3}>
						{typeof values.feedback === "string" ? values.feedback : ""}
					</textarea>
				</label>
			</section>
		</div>
	);
}

/**
 * Shows and hides the lines and parts as the ticks change (the same `When` the page decided with), keeps „nimic
 * deosebit” alone, makes a shown `data-need` line required and a hidden one not, and picks the kind of session from the
 * session chosen (`data-kinds` on its select) while the therapist has not picked one herself.
 */
export const SESSION_FEEDBACK_JS = `(() => {
  const form = document.querySelector('[data-session-feedback-form]')?.closest('form');
  if (!form) return;
  const answers = (field) => [...form.querySelectorAll('[name="f.' + field + '"]')].filter((el) => el.checked).map((el) => el.value);
  const holds = (when) => { const i = when.indexOf(':'); const got = answers(when.slice(0, i)); const rule = when.slice(i + 1);
    return rule.startsWith('!') ? got.some((a) => a !== rule.slice(1)) : got.some((a) => rule.split(',').includes(a)); };
  const update = () => {
    form.querySelectorAll('[data-when]').forEach((el) => { el.hidden = !holds(el.dataset.when); });
    form.querySelectorAll('[data-need]').forEach((el) => { el.required = !el.closest('[hidden]'); });
  };
  let chose = false;
  form.addEventListener('change', (e) => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement)) return;
    if (t.name === 'f.behaviours' && t.checked) form.querySelectorAll('[name="f.behaviours"]').forEach((el) => {
      if (el !== t && (t.value === 'nimic' || el.value === 'nimic')) el.checked = false; });
    if (t.name === 'f.session_kind') chose = true;
    update();
  });
  const session = form.querySelector('select[name="appointmentId"][data-kinds]');
  session?.addEventListener('change', () => {
    const kind = JSON.parse(session.dataset.kinds || '{}')[session.value];
    const radio = kind && form.querySelector('[name="f.session_kind"][value="' + kind + '"]');
    if (radio && !chose) { radio.checked = true; update(); }
  });
  update();
})();`;
