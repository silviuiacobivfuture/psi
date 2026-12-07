import { SESSION_FEEDBACK, SESSION_FEEDBACK_KEY, sessionFeedback } from "@psi/scheduling/clinic";
import { Icon } from "@psi/ui/admin";
import type { Hono } from "hono";
import type { JSX } from "hono/jsx/jsx-runtime";
import { z } from "zod";
import type { Env } from "../app";
import { Page } from "../chrome";
import type { Ctx } from "../lib/context";
import { addDays, dayLong, hhmm, IsoDay, nowMinutes, todayIso } from "../lib/dates";
import { mayReviewFeedback } from "../lib/feedback-review";
import { at } from "../lib/i18n";
import { m } from "../paraglide/messages.js";
import { PortError } from "../port/port";
import type { Appointment, Client, Column } from "../port/schema";
import type { ClientRecord } from "../port/schema-clinical";
import { FeedbackSummary, feedbackAuthor, flagLabel } from "./session-feedback-view";

/** The most days the page reads at once. */
export const REVIEW_MAX_DAYS = 31;

const Query = z.object({
	from: IsoDay.optional().catch(undefined),
	to: IsoDay.optional().catch(undefined),
	by: z.string().max(100).optional().catch(undefined),
	child: z.string().max(100).optional().catch(undefined),
});

export interface ReviewAsk {
	from: string;
	to: string;
	/** The therapist's calendar ("" for everyone). */
	by: string;
	/** The child ("" for every child). */
	child: string;
	/** The days asked were more than REVIEW_MAX_DAYS: the first ones are shown. */
	cut: boolean;
}

/** What the page was asked: today when nothing was, the days in order, at most REVIEW_MAX_DAYS of them. */
export function reviewAsk(raw: Record<string, string>, today: string): ReviewAsk {
	const q = Query.parse(raw);
	const a = q.from ?? today;
	const b = q.to ?? a;
	const [from, asked] = a <= b ? [a, b] : [b, a];
	const last = addDays(from, REVIEW_MAX_DAYS - 1);
	return {
		from,
		to: asked <= last ? asked : last,
		by: q.by ?? "",
		child: q.child ?? "",
		cut: asked > last,
	};
}

/** A session that took place: a child's, not cancelled nor missed, and over by now. */
export function held(a: Appointment, today: string, now: number): boolean {
	if (a.clientId === null || (a.status !== "confirmed" && a.status !== "attended")) return false;
	return a.date < today || (a.date === today && a.startMin + a.durationMin <= now);
}

interface Seen {
	appointment: Appointment;
	record: ClientRecord;
}

interface Review {
	ask: ReviewAsk;
	columns: ReadonlyArray<Column>;
	clients: ReadonlyArray<Client>;
	/** The feedback of the sessions shown, by session time. */
	written: ReadonlyArray<Seen>;
	/** The sessions held with no feedback at all (a draft counts as written: it is there to be finished). */
	missing: ReadonlyArray<Appointment>;
}

const when = (a: Appointment): string => `${a.date} ${String(a.startMin).padStart(4, "0")}`;

async function readReview(ctx: Ctx, ask: ReviewAsk): Promise<Review> {
	const day = await ctx.port.calendar(ctx.app, ask.from, ask.to);
	const sessions = day.appointments
		.filter((a) => a.clientId !== null && a.status !== "cancelled")
		.filter((a) => ask.by === "" || a.columnId === ask.by)
		.filter((a) => ask.child === "" || a.clientId === ask.child)
		.sort((a, b) => when(a).localeCompare(when(b)));
	const records = await ctx.port.recordsOfAppointments(
		ctx.app,
		sessions.map((a) => a.id),
		SESSION_FEEDBACK_KEY,
	);
	const byId = new Map(sessions.map((a) => [a.id, a] as const));
	const written = records.flatMap((record) => {
		const appointment = record.appointmentId === null ? undefined : byId.get(record.appointmentId);
		return appointment === undefined ? [] : [{ appointment, record }];
	});
	written.sort((x, y) => when(x.appointment).localeCompare(when(y.appointment)));
	const done = new Set(written.map((w) => w.appointment.id));
	const today = todayIso();
	const now = nowMinutes();
	return {
		ask,
		columns: day.columns.filter((c) => c.kind === "person"),
		clients: day.clients,
		written,
		missing: sessions.filter((a) => held(a, today, now) && !done.has(a.id)),
	};
}

function Filters({ ctx, r }: { ctx: Ctx; r: Review }): JSX.Element {
	const o = at(ctx.locale);
	const today = todayIso();
	const children = [...r.clients].sort((a, b) => a.name.localeCompare(b.name));
	return (
		<form method="get" action="/feedback" class="adm-stack" data-review-filters>
			<div class="fr-quick">
				<a class="adm-btn adm-btn--ghost" href={`/feedback?from=${today}`}>
					{m.fr_today({}, o)}
				</a>
				<a class="adm-btn adm-btn--ghost" href={`/feedback?from=${addDays(today, -1)}`}>
					{m.fr_yesterday({}, o)}
				</a>
			</div>
			<div class="fr-filters">
				<label class="adm-field">
					<span>{m.fr_from({}, o)}</span>
					<input class="adm-input" type="date" name="from" value={r.ask.from} />
				</label>
				<label class="adm-field">
					<span>{m.fr_to({}, o)}</span>
					<input class="adm-input" type="date" name="to" value={r.ask.to} />
				</label>
				<label class="adm-field">
					<span>{m.fr_therapist({}, o)}</span>
					<select class="adm-input" name="by">
						<option value="">{m.fr_everyone({}, o)}</option>
						{r.columns.map((c) => (
							<option key={c.id} value={c.id} selected={r.ask.by === c.id}>
								{c.name}
							</option>
						))}
					</select>
				</label>
				<label class="adm-field">
					<span>{m.fr_child({}, o)}</span>
					<select class="adm-input" name="child">
						<option value="">{m.fr_every_child({}, o)}</option>
						{children.map((c) => (
							<option key={c.id} value={c.id} selected={r.ask.child === c.id}>
								{c.name}
							</option>
						))}
					</select>
				</label>
				<button class="adm-btn adm-btn--primary" type="submit">
					{m.fr_apply({}, o)}
				</button>
			</div>
		</form>
	);
}

/** Child, therapist and time of a session, as every card names them. */
function Who({ ctx, r, a }: { ctx: Ctx; r: Review; a: Appointment }): JSX.Element {
	const child = r.clients.find((c) => c.id === a.clientId)?.name ?? "—";
	const column = r.columns.find((c) => c.id === a.columnId)?.name ?? "";
	return (
		<span>
			<strong>{child}</strong>
			{column === "" ? "" : ` · ${column}`} · {dayLong(ctx.locale, a.date)} {hhmm(a.startMin)}
		</span>
	);
}

/** Who wrote it: her name, or for a reader who may not read the team, the session's therapist. */
const authorOf = (r: Review, s: Seen): string =>
	feedbackAuthor(s.record, r.columns.find((c) => c.id === s.appointment.columnId)?.name);

const recordHref = (s: Seen): string => `/clients/${s.appointment.clientId}/records/${s.record.id}`;

function Flags({ ctx, r }: { ctx: Ctx; r: Review }): JSX.Element {
	const o = at(ctx.locale);
	const raised = sessionFeedback.FEEDBACK_FLAGS.flatMap((flag) =>
		r.written.flatMap((s) =>
			sessionFeedback
				.feedbackFlags(s.record.data)
				.filter((f) => f.flag === flag)
				.map((f) => ({ ...f, s })),
		),
	);
	return (
		<section class="fr-section" aria-labelledby="fr-flags" data-review-flags>
			<h2 class="adm-h2" id="fr-flags">
				{m.fr_flags({}, o)}
			</h2>
			{raised.length === 0 ? (
				<p class="adm-muted">{m.fr_flags_none({}, o)}</p>
			) : (
				<ul class="fr-list">
					{raised.map((f) => (
						<li
							key={`${f.flag}-${f.s.record.id}`}
							class="fr-card fr-card--flag"
							data-flag={f.flag}
							data-record={f.s.record.id}
						>
							<div class="fr-card__head">
								<span class="sf-flag">
									<Icon name="alert" />
									{flagLabel(f.flag, ctx.locale)}
								</span>
								<a class="adm-btn adm-btn--ghost" href={recordHref(f.s)}>
									{m.sf_open({}, o)}
								</a>
							</div>
							<Who ctx={ctx} r={r} a={f.s.appointment} />
							<span class="adm-muted">{authorOf(r, f.s)}</span>
							{f.note === "" ? null : <p>{f.note}</p>}
						</li>
					))}
				</ul>
			)}
		</section>
	);
}

function Written({ ctx, r }: { ctx: Ctx; r: Review }): JSX.Element {
	const o = at(ctx.locale);
	return (
		<section class="fr-section" aria-labelledby="fr-list" data-review-list>
			<h2 class="adm-h2" id="fr-list">
				{m.fr_list({}, o)} ({r.written.length})
			</h2>
			{r.written.length === 0 ? (
				<p class="adm-muted">{m.fr_list_none({}, o)}</p>
			) : (
				<ul class="fr-list">
					{r.written.map((s) => (
						<li key={s.record.id} class="fr-card" data-record={s.record.id}>
							<div class="fr-card__head">
								<Who ctx={ctx} r={r} a={s.appointment} />
								<a class="adm-btn adm-btn--ghost" href={recordHref(s)}>
									{m.sf_open({}, o)}
								</a>
							</div>
							<span class="adm-muted">
								{authorOf(r, s)}
								{s.record.status === "draft" ? ` · ${m.fr_draft({}, o)}` : ""}
							</span>
							<FeedbackSummary def={SESSION_FEEDBACK} data={s.record.data} locale={ctx.locale} />
						</li>
					))}
				</ul>
			)}
		</section>
	);
}

function Missing({ ctx, r }: { ctx: Ctx; r: Review }): JSX.Element {
	const o = at(ctx.locale);
	return (
		<section class="fr-section" aria-labelledby="fr-missing" data-review-missing>
			<h2 class="adm-h2" id="fr-missing">
				{m.fr_missing({}, o)} ({r.missing.length})
			</h2>
			<p class="adm-muted">{m.fr_missing_hint({}, o)}</p>
			{r.missing.length === 0 ? (
				<p>{m.fr_missing_none({}, o)}</p>
			) : (
				<ul class="fr-list">
					{r.missing.map((a) => (
						<li key={a.id} class="fr-card" data-missing={a.id}>
							<a href={`/calendar/appointment/${a.id}`}>
								<Who ctx={ctx} r={r} a={a} />
							</a>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}

/**
 * The coordinator's page (INBUNATATI-4): the day's session feedback, filtered by days, therapist and child; the flags on
 * top, apart; and the sessions held with no feedback written. Each feedback opens in the child's file.
 */
export async function renderReview(ctx: Ctx, ask: ReviewAsk): Promise<JSX.Element> {
	const o = at(ctx.locale);
	const r = await readReview(ctx, ask);
	return Page({
		ctx,
		current: "feedback",
		title: m.fr_title({}, o),
		children: (
			<div class="adm-page adm-stack" data-review>
				<h1 class="adm-h1">{m.fr_title({}, o)}</h1>
				<Filters ctx={ctx} r={r} />
				{ask.cut ? <p class="adm-muted">{m.fr_range_long({}, o)}</p> : null}
				<Flags ctx={ctx} r={r} />
				<Written ctx={ctx} r={r} />
				<Missing ctx={ctx} r={r} />
			</div>
		),
	});
}

export function registerFeedbackReview(app: Hono<Env>): void {
	app.get("/feedback", async (c) => {
		const ctx = c.var.ctx;
		if (!mayReviewFeedback(ctx.can)) throw new PortError("forbidden", c.req.path);
		return c.html(await renderReview(ctx, reviewAsk(c.req.query(), todayIso())), 200, {
			"cache-control": "private, no-store",
		});
	});
}
