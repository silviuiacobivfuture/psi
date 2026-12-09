import { SESSION_FEEDBACK, SESSION_FEEDBACK_KEY } from "@psi/scheduling/clinic";
import type { JSX } from "hono/jsx/jsx-runtime";
import { z } from "zod";
import type { Ctx } from "../lib/context";
import { dayLong, hhmm, IsoDay } from "../lib/dates";
import { at } from "../lib/i18n";
import { m } from "../paraglide/messages.js";
import type { Appointment, Column } from "../port/schema";
import type { ClientRecord } from "../port/schema-clinical";
import { FeedbackSummary, feedbackAuthor } from "./session-feedback-view";

const Ask = z.object({
	fb_by: z.string().max(200).optional().catch(undefined),
	fb_from: IsoDay.optional().catch(undefined),
	fb_to: IsoDay.optional().catch(undefined),
});

interface Dated {
	record: ClientRecord;
	/** The session's day (the record's own day when its session is not known). */
	date: string;
	/** The session's start, when known. */
	start: number | null;
	/** Who wrote it, as this reader can name her. */
	author: string;
}

/** The child's session feedback, newest first, dated by its session. */
export function datedFeedback(
	records: ReadonlyArray<ClientRecord>,
	appointments: ReadonlyArray<Appointment>,
	columns: ReadonlyArray<Column>,
): ReadonlyArray<Dated> {
	const byId = new Map(appointments.map((a) => [a.id, a] as const));
	return records
		.filter((r) => r.formKey === SESSION_FEEDBACK_KEY)
		.map((record) => {
			const a = record.appointmentId === null ? undefined : byId.get(record.appointmentId);
			return {
				record,
				date: a?.date ?? record.createdAt.slice(0, 10),
				start: a?.startMin ?? null,
				author: feedbackAuthor(record, columns.find((c) => c.id === a?.columnId)?.name),
			};
		})
		.sort((x, y) =>
			`${y.date} ${y.start ?? 0}`.localeCompare(`${x.date} ${x.start ?? 0}`, "en", {
				numeric: true,
			}),
		);
}

/**
 * The child's feedback history under „Fișe” (INBUNATATI-4): every session's feedback, to read by day and by therapist.
 * Shown only when the child has any; the filters are the page's own address, so a choice can be bookmarked.
 */
export function FeedbackHistory({
	ctx,
	clientId,
	records,
	appointments,
	columns,
}: {
	ctx: Ctx;
	clientId: string;
	records: ReadonlyArray<ClientRecord>;
	appointments: ReadonlyArray<Appointment>;
	columns: ReadonlyArray<Column>;
}): JSX.Element | null {
	const all = datedFeedback(records, appointments, columns);
	if (all.length === 0) return null;
	const o = at(ctx.locale);
	const ask = Ask.parse(ctx.c.req.query());
	const authors = [...new Map(all.map((d) => [d.record.authorSubject, d.author] as const))].sort(
		(a, b) => a[1].localeCompare(b[1]),
	);
	const shown = all.filter(
		(d) =>
			(ask.fb_by === undefined || ask.fb_by === "" || d.record.authorSubject === ask.fb_by) &&
			(ask.fb_from === undefined || d.date >= ask.fb_from) &&
			(ask.fb_to === undefined || d.date <= ask.fb_to),
	);
	return (
		<section class="fr-section" aria-labelledby="fh-title" data-feedback-history>
			<h2 class="adm-h2" id="fh-title">
				{m.fh_title({}, o)} ({shown.length})
			</h2>
			<form method="get" action={`/clients/${clientId}/records`} class="fr-filters">
				<label class="adm-field">
					<span>{m.fr_therapist({}, o)}</span>
					<select class="adm-input" name="fb_by">
						<option value="">{m.fr_everyone({}, o)}</option>
						{authors.map(([subject, name]) => (
							<option key={subject} value={subject} selected={ask.fb_by === subject}>
								{name}
							</option>
						))}
					</select>
				</label>
				<label class="adm-field">
					<span>{m.fr_from({}, o)}</span>
					<input class="adm-input" type="date" name="fb_from" value={ask.fb_from ?? ""} />
				</label>
				<label class="adm-field">
					<span>{m.fr_to({}, o)}</span>
					<input class="adm-input" type="date" name="fb_to" value={ask.fb_to ?? ""} />
				</label>
				<button class="adm-btn adm-btn--primary" type="submit">
					{m.fr_apply({}, o)}
				</button>
				<a class="adm-btn adm-btn--ghost" href={`/clients/${clientId}/records`}>
					{m.fh_reset({}, o)}
				</a>
			</form>
			{shown.length === 0 ? (
				<p class="adm-muted">{m.fh_none({}, o)}</p>
			) : (
				<ul class="fr-list">
					{shown.map((d) => (
						<li key={d.record.id} class="fr-card" data-history={d.record.id}>
							<div class="fr-card__head">
								<span>
									<strong>{dayLong(ctx.locale, d.date)}</strong>
									{d.start === null ? "" : ` ${hhmm(d.start)}`} · {d.author}
									{d.record.status === "draft" ? ` · ${m.fr_draft({}, o)}` : ""}
								</span>
								<a
									class="adm-btn adm-btn--ghost"
									href={`/clients/${clientId}/records/${d.record.id}`}
								>
									{m.sf_open({}, o)}
								</a>
							</div>
							<FeedbackSummary def={SESSION_FEEDBACK} data={d.record.data} locale={ctx.locale} />
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
