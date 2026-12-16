import type { JSX } from "hono/jsx/jsx-runtime";
import { dayShort, hhmm, range, weekdayShort, weekStart } from "../lib/dates";
import { at, type Locale } from "../lib/i18n";
import { m } from "../paraglide/messages.js";
import type { CalendarData } from "../port/port";
import type { Appointment, Column } from "../port/schema";

/** Scrolling the grid shrinks the floating action to its icon, like scrolling the page. */
const SCROLL_FAB = {
	"data-on:scroll__throttle.100ms": "$fabSmall = evt.target.scrollTop > 24",
} as const;

const slotOpen = (date: string, startMin: number, columnId: string): string =>
	`@get('/calendar/editor?date=${date}&time=${hhmm(startMin)}&col=${columnId}')`;

export function hoursFor(appts: ReadonlyArray<Appointment>): { dayStart: number; hours: number } {
	const first = Math.min(480, ...appts.map((a) => Math.floor(a.startMin / 60) * 60));
	const last = Math.max(
		1200,
		...appts.map((a) => Math.ceil((a.startMin + a.durationMin) / 60) * 60),
	);
	return { dayStart: first, hours: (last - first) / 60 };
}

function Hours({
	dayStart,
	hours,
	nowMin,
}: {
	dayStart: number;
	hours: number;
	nowMin: number | null;
}): JSX.Element {
	return (
		<div class="cal__hours" aria-hidden="true">
			{Array.from({ length: hours }, (_, i) => (
				<span key={i} class="cal__hour" style={`top:calc(${i} * var(--hour-h))`}>
					{hhmm(dayStart + i * 60)}
				</span>
			))}
			{nowMin === null ? null : (
				<span class="cal__nowdot" style={`--now:${nowMin};--day-start:${dayStart}`} />
			)}
		</div>
	);
}

import { AppointmentTile as AppointmentCard, WeekTile } from "./appt-tile";

function Slots({
	date,
	columnId,
	dayStart,
	hours,
	locale,
	busy,
}: {
	date: string;
	columnId: string;
	dayStart: number;
	hours: number;
	locale: Locale;
	busy: ReadonlyArray<Appointment>;
}): Array<JSX.Element | null> {
	return Array.from({ length: hours * 2 }, (_, i) => {
		const startMin = dayStart + i * 30;
		// Only a slot wholly in a free gap is a target: one an appointment half covers would be a sliver.
		if (busy.some((a) => a.startMin < startMin + 30 && a.startMin + a.durationMin > startMin))
			return null;
		return (
			<button
				key={i}
				type="button"
				class="cal__slot"
				style={`--i:${i}`}
				aria-label={m.pick_slot({ time: hhmm(startMin) }, at(locale))}
				data-on:click={slotOpen(date, startMin, columnId)}
			/>
		);
	});
}

const KIND_LABEL = (kind: Column["kind"], locale: Locale): string => {
	const o = at(locale);
	return kind === "person"
		? m.column_person({}, o)
		: kind === "device"
			? m.column_device({}, o)
			: kind === "room"
				? m.column_room({}, o)
				: m.column_group({}, o);
};

export interface GridProps {
	data: CalendarData;
	date: string;
	locale: Locale;
	today: string;
	nowMin: number;
}

/** The column a visit is drawn in: where the console placed it, else its own calendar. */
const columnOf =
	(data: CalendarData) =>
	(a: Appointment): string =>
		data.placed?.[a.id] ?? a.columnId;

/** One day: a column per practitioner, device, room or group. */
export function DayGrid({ data, date, locale, today, nowMin }: GridProps): JSX.Element {
	const appts = data.appointments.filter((a) => a.date === date);
	const colOf = columnOf(data);
	const { dayStart, hours } = hoursFor(appts);
	const services = new Map(data.services.map((s) => [s.id, s.name]));
	const svc = (id: string): string => services.get(id) ?? "";
	const clients = new Map(data.clients.map((c) => [c.id, c]));
	return (
		<div class="cal" id="cal" style={`--cols:${data.columns.length};--hours:${hours}`}>
			<div class="cal__scroll" {...SCROLL_FAB}>
				<div class="cal__grid">
					<div class="cal__corner" />
					{data.columns.map((c) => (
						<div key={c.id} class="cal__colhead" style={`--c:var(--cal-${c.colour})`}>
							<span class="cal__swatch" />
							<span class="cal__colname">
								<span>{c.name}</span>
								<small>{KIND_LABEL(c.kind, locale)}</small>
							</span>
						</div>
					))}
					<Hours
						dayStart={dayStart}
						hours={hours}
						nowMin={
							date === today && nowMin >= dayStart && nowMin <= dayStart + hours * 60
								? nowMin
								: null
						}
					/>
					{data.columns.map((c) => (
						<div key={c.id} class="cal__col" data-col={c.id}>
							<Slots
								date={date}
								columnId={c.id}
								dayStart={dayStart}
								hours={hours}
								locale={locale}
								busy={appts.filter((a) => colOf(a) === c.id)}
							/>
							{appts
								.filter((a) => colOf(a) === c.id)
								.map((a) => (
									<AppointmentCard
										key={a.id}
										appt={a}
										client={a.clientId === null ? undefined : clients.get(a.clientId)}
										flag={a.clientId === null ? undefined : data.flags?.[a.clientId]}
										serviceName={svc(a.serviceId)}
										who={data.who?.[a.id]}
										colour={c.colour}
										locale={locale}
										dayStart={dayStart}
									/>
								))}
							{date === today && nowMin >= dayStart && nowMin <= dayStart + hours * 60 ? (
								<div class="cal__now" style={`--now:${nowMin};--day-start:${dayStart}`} />
							) : null}
						</div>
					))}
				</div>
			</div>
		</div>
	);
}

/** One calendar's week: a column per day. */
export function WeekGrid({
	data,
	date,
	locale,
	today,
	nowMin,
	column,
}: GridProps & { column: Column }): JSX.Element {
	const days = range(weekStart(date), 7);
	const colOf = columnOf(data);
	const appts = data.appointments.filter((a) => colOf(a) === column.id);
	const { dayStart, hours } = hoursFor(appts);
	// Each name and each day's visits looked up once, not once per tile.
	const names = new Map(data.clients.map((c) => [c.id, c.name]));
	const byDay = new Map<string, Appointment[]>();
	for (const a of appts) byDay.set(a.date, [...(byDay.get(a.date) ?? []), a]);
	const unnamed = m.unnamed_group({}, at(locale));
	return (
		<div class="cal cal--week" id="cal" style={`--cols:7;--hours:${hours}`}>
			<div class="cal__scroll" {...SCROLL_FAB}>
				<div class="cal__grid">
					<div class="cal__corner" />
					{days.map((d) => (
						<a
							key={d}
							class="cal__colhead"
							href={`/calendar?view=day&date=${d}`}
							aria-current={d === today ? "date" : undefined}
							style={`--c:var(--cal-${column.colour});text-decoration:none;color:inherit`}
						>
							<small class="adm-muted">{weekdayShort(locale, d)}</small>
							<strong>{dayShort(locale, d)}</strong>
						</a>
					))}
					<Hours
						dayStart={dayStart}
						hours={hours}
						nowMin={
							days.includes(today) && nowMin >= dayStart && nowMin <= dayStart + hours * 60
								? nowMin
								: null
						}
					/>
					{days.map((d) => (
						<div key={d} class="cal__col">
							<Slots
								date={d}
								columnId={column.id}
								dayStart={dayStart}
								hours={hours}
								locale={locale}
								busy={byDay.get(d) ?? []}
							/>
							{(byDay.get(d) ?? []).map((a) => (
								<WeekTile
									key={a.id}
									appt={a}
									name={
										a.title ?? (a.clientId === null ? undefined : names.get(a.clientId)) ?? unnamed
									}
									flag={a.clientId === null ? undefined : data.flags?.[a.clientId]}
									colour={column.colour}
									locale={locale}
									dayStart={dayStart}
								/>
							))}
							{d === today && nowMin >= dayStart && nowMin <= dayStart + hours * 60 ? (
								<div class="cal__now" style={`--now:${nowMin};--day-start:${dayStart}`} />
							) : null}
						</div>
					))}
				</div>
			</div>
		</div>
	);
}
