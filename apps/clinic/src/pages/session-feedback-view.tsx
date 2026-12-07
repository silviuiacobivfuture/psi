import { type FormDefinition, type FormField, sessionFeedback } from "@psi/scheduling/clinic";
import { Icon } from "@psi/ui/admin";
import type { JSX } from "hono/jsx/jsx-runtime";
import { Page } from "../chrome";
import type { Ctx } from "../lib/context";
import { at, type Locale } from "../lib/i18n";
import { m } from "../paraglide/messages.js";
import type { Client } from "../port/schema";
import type { ClientRecord } from "../port/schema-clinical";
import { stampText } from "./client-notes";

type Values = Readonly<Record<string, unknown>>;
type Flag = sessionFeedback.FeedbackFlag;

/** The flag's name, as the coordinator's page and every summary show it. */
export function flagLabel(flag: Flag, locale: Locale): string {
	const o = at(locale);
	switch (flag) {
		case "coordinator":
			return m.sf_flag_coordinator({}, o);
		case "parent":
			return m.sf_flag_parent({}, o);
		case "program":
			return m.sf_flag_program({}, o);
		case "regress":
			return m.sf_flag_regress({}, o);
		case "risk":
			return m.sf_flag_risk({}, o);
		default: {
			const never: never = flag;
			return never;
		}
	}
}

/** The flags a feedback raises, named (an icon and the word: never colour alone). */
export function FeedbackFlags({
	data,
	locale,
}: {
	data: Values;
	locale: Locale;
}): JSX.Element | null {
	const raised = sessionFeedback.feedbackFlags(data);
	if (raised.length === 0) return null;
	return (
		<ul class="sf-flags" data-feedback-flags>
			{raised.map((r) => (
				<li key={r.flag} class="sf-flag" data-flag={r.flag}>
					<Icon name="alert" />
					{flagLabel(r.flag, locale)}
				</li>
			))}
		</ul>
	);
}

const text = (v: unknown): string =>
	typeof v === "string" ? v : typeof v === "number" ? String(v) : "";
const choiceLabel = (list: ReadonlyArray<sessionFeedback.Choice>, v: unknown, locale: Locale) =>
	list.find((c) => c.value === v)?.[locale] ?? text(v);

/** One answer as a person reads it: the option's words, never its stored value. */
function answer(field: FormField, value: unknown, values: Values, locale: Locale): string {
	const o = at(locale);
	const option = (v: unknown): string =>
		field.options.find((x) => x.value === v)?.label[locale] ?? text(v);
	switch (field.type) {
		case "choice":
			return option(value);
		case "multichoice":
			return (Array.isArray(value) ? value : []).map(option).join(", ");
		case "yesno":
			return value === true ? m.sf_yes({}, o) : m.sf_no({}, o);
		case "table":
			return (Array.isArray(value) ? value : [])
				.filter((r): r is Record<string, unknown> => typeof r === "object" && r !== null)
				.map(
					(r) =>
						`${choiceLabel(sessionFeedback.AREAS, r.area, locale)}: ${text(r.objective)} — ${choiceLabel(sessionFeedback.OBJECTIVE_RESULTS, r.result, locale)}`,
				)
				.join("; ");
		case "number":
			// The ABA score reads as one: "7 din 10".
			if (field.key === "aba_success" && typeof values.aba_trials === "number")
				return `${text(value)} ${m.sf_of({}, o)} ${text(values.aba_trials)}`;
			return text(value);
		default:
			return text(value);
	}
}

/** Fields shown inside another's line (the trials, inside the successes). */
const FOLDED = new Set(["aba_trials"]);

/**
 * What a session's feedback says, in the form's order and only what was answered: a short list a coordinator reads in
 * seconds, with its flags on top. Works for every version of the form (the first one's free text included).
 */
export function FeedbackSummary({
	def,
	data,
	locale,
}: {
	def: FormDefinition;
	data: Values;
	locale: Locale;
}): JSX.Element {
	const shown = def.fields.filter((f) => {
		if (FOLDED.has(f.key) && typeof data.aba_success === "number") return false;
		const v = data[f.key];
		return v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0);
	});
	return (
		<>
			<FeedbackFlags data={data} locale={locale} />
			<dl class="sf-summary" data-feedback-summary>
				{shown.map((f) => (
					<div key={f.key} data-answer={f.key}>
						<dt>{f.label[locale]}</dt>
						<dd>{answer(f, data[f.key], data, locale)}</dd>
					</div>
				))}
			</dl>
		</>
	);
}

/**
 * Who wrote a session's feedback, as this reader can name her: the team's name for her, or, for a reader who may not
 * read the team (a therapist, a coordinator), the session's therapist (her calendar), never the bare sign-in id.
 */
export function feedbackAuthor(record: ClientRecord, sessionTherapist: string | undefined): string {
	return record.authorName !== record.authorSubject ? record.authorName : (sessionTherapist ?? "");
}

/**
 * Whether this person may change this session feedback: its author, or whoever holds the custom reports' edit for the
 * whole app (the service decides again).
 */
export function mayChangeFeedback(ctx: Ctx, record: ClientRecord): boolean {
	return (
		ctx.can.write("report_custom_edit") &&
		(record.authorSubject === ctx.caps.subject ||
			ctx.can.scopes("report_custom_edit").includes("all"))
	);
}

/** A colleague's session feedback, to read: what it says and who wrote it, and nothing to change. */
export function renderFeedbackReading(
	ctx: Ctx,
	client: Client,
	def: FormDefinition,
	record: ClientRecord,
	sessionTherapist: string | undefined,
): Promise<JSX.Element> {
	const o = at(ctx.locale);
	return Page({
		ctx,
		current: "clients",
		title: def.title[ctx.locale],
		children: (
			<div class="adm-page adm-stack" data-feedback-reading={record.id}>
				<a class="adm-btn adm-btn--ghost cl-back" href={`/clients/${client.id}/records`}>
					<Icon name="chevron-left" />
					{client.name}
				</a>
				<h1 class="adm-h1">{def.title[ctx.locale]}</h1>
				<p class="adm-muted">
					{m.sf_readonly({ name: feedbackAuthor(record, sessionTherapist) }, o)} ·{" "}
					{stampText(ctx.locale, record.updatedAt)}
				</p>
				<FeedbackSummary def={def} data={record.data} locale={ctx.locale} />
			</div>
		),
	});
}
