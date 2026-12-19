import type { GateOutcome } from "@psi/scheduling/clinic";
import { escapeHtml, toastElement } from "@psi/ui/admin";
import { ServerSentEventGenerator } from "@starfederation/datastar-sdk/web";
import type { Context, Hono } from "hono";
import type { JSX } from "hono/jsx/jsx-runtime";
import { z } from "zod";
import type { Env } from "../app";
import { channelOf, sourceOf } from "../domain/client-source";
import { suggest } from "../domain/conflicts";
import { parseAmountOrZero } from "../domain/numbers";
import { authorityOf, bookingGate } from "../lib/blacklist-gate";
import type { Ctx } from "../lib/context";
import { IsoDay, todayIso } from "../lib/dates";
import { type Editor, EditorSignalsSchema, minutesOf } from "../lib/editor-signals";
import { refusalText } from "../lib/failures";
import { at } from "../lib/i18n";
import { type Stream, signalsOf, sse } from "../lib/sse";
import { m } from "../paraglide/messages.js";
import { PortError } from "../port/port";
import type { Appointment, Column, Service } from "../port/schema";
import type { BlacklistEntry } from "../port/schema-clinical";
import { blankEditor, EditorForm, editorOf, roomFor } from "./editor-form";
import { BlacklistPanel, ClientResults, ConflictPanel, PackageChoice } from "./editor-parts";

const html = async (el: { toString(): string | Promise<string> }): Promise<string> =>
	await el.toString();

const OpenQuery = z.object({
	date: IsoDay.catch(""),
	time: z
		.string()
		.regex(/^\d{2}:\d{2}$/)
		.catch("09:00"),
	col: z.string().max(40).catch(""),
	id: z.string().max(40).catch(""),
	/** A client to start with (from their page): the editor opens with them chosen. */
	client: z.string().max(40).catch(""),
});

interface Live {
	columns: ReadonlyArray<Column>;
	people: ReadonlyArray<Column>;
	rooms: ReadonlyArray<Column>;
	services: ReadonlyArray<Service>;
	dayAppointments: ReadonlyArray<Appointment>;
}

async function loadLive(ctx: Ctx, date: string): Promise<Live> {
	const [day, all] = await Promise.all([
		ctx.port.calendar(ctx.app, date, date),
		ctx.port.columns(ctx.app),
	]);
	return {
		columns: day.columns,
		people: bookablePeople(all),
		rooms: bookableRooms(all),
		services: day.services,
		dayAppointments: day.appointments,
	};
}

/** The calendars a booking may be made in: active practitioners. Reception, volunteers and staff are never booked. */
export const bookablePeople = (all: ReadonlyArray<Column>): ReadonlyArray<Column> =>
	all.filter((c) => c.kind === "person" && c.active !== false && c.bookable !== false);

/** The cabinets a booking may name: active and bookable, in the order the clinic set them up. */
export const bookableRooms = (all: ReadonlyArray<Column>): ReadonlyArray<Column> =>
	all.filter((c) => c.kind === "room" && c.active !== false && c.bookable !== false);

const probeOf = (e: Editor, durationMin: number) => ({
	date: e.date,
	startMin: minutesOf(e.time),
	durationMin,
	columnIds: [e.col, e.room, e.device].filter((x) => x !== ""),
	...(e.id === "" ? {} : { ignoreId: e.id }),
});

/** The client's blacklist entry, whoever asks: booking is gated for everyone, the entry's reason is staff-only text. */
async function listedEntry(ctx: Ctx, clientId: string): Promise<BlacklistEntry | null> {
	if (clientId === "") return null;
	try {
		return (await ctx.port.clientFlags(ctx.app, [clientId]))[clientId]?.blacklist ?? null;
	} catch {
		return null;
	}
}

/** What the blacklist says about booking this client now: only a new booking or a change of client is gated. */
async function gateOf(ctx: Ctx, e: Editor): Promise<GateOutcome> {
	if (e.client === "") return { outcome: "allow" };
	if (e.id !== "") {
		const current = await ctx.port.appointment(ctx.app, e.id);
		if (current?.clientId === e.client) return { outcome: "allow" };
	}
	return bookingGate(await listedEntry(ctx, e.client), e.override, ctx.can);
}

/** The live fragments for what is typed now: conflicts with a way out, the client's packages. */
export async function liveFragments(
	ctx: Ctx,
	e: Editor,
	live: Live,
): Promise<{
	conflicts: JSX.Element;
	packages: JSX.Element;
	blacklist: JSX.Element;
}> {
	const listed = await listedEntry(ctx, e.client);
	const dur = Number.isFinite(e.dur) && e.dur >= 5 ? Math.trunc(e.dur) : 0;
	const probe = probeOf(e, dur);
	const conflicts = dur === 0 ? [] : await ctx.port.findConflicts(ctx.app, probe);
	const suggestions =
		conflicts.length === 0 ? null : suggest(live.dayAppointments, live.columns, probe);
	const [packages, appointments] =
		e.client === ""
			? [[], []]
			: await Promise.all([
					ctx.port.packages(ctx.app, e.client),
					ctx.port.clientAppointments(ctx.app, e.client),
				]);
	return {
		blacklist: (
			<BlacklistPanel entry={listed} locale={ctx.locale} authority={authorityOf(ctx.can)} />
		),
		conflicts: (
			<ConflictPanel
				conflicts={conflicts}
				suggestions={suggestions}
				columns={live.columns}
				locale={ctx.locale}
			/>
		),
		packages: (
			<PackageChoice
				packages={packages}
				appointments={appointments}
				today={todayIso()}
				clientChosen={e.client !== ""}
				locale={ctx.locale}
			/>
		),
	};
}

/** The editor for an editor state: the form with its first live fragments. */
export async function editorBody(ctx: Ctx, e: Editor): Promise<string> {
	const live = await loadLive(ctx, e.date);
	const frag = await liveFragments(ctx, e, live);
	return await html(
		<EditorForm
			editor={e}
			columns={live.columns}
			people={live.people}
			rooms={live.rooms}
			services={live.services}
			locale={ctx.locale}
			clients={<ClientResults clients={[]} query="" locale={ctx.locale} />}
			conflicts={frag.conflicts}
			packages={frag.packages}
			blacklist={frag.blacklist}
		/>,
	);
}

/** The editor's state for "open it here": a new appointment at a slot, or an existing one. */
export async function openState(
	ctx: Ctx,
	q: { date: string; time: string; col: string; id: string; client?: string },
): Promise<Editor | null> {
	if (q.id !== "") {
		const a = await ctx.port.appointment(ctx.app, q.id);
		if (a === null) return null;
		const [columns, client] = await Promise.all([
			ctx.port.columns(ctx.app),
			a.clientId === null ? Promise.resolve(null) : ctx.port.client(ctx.app, a.clientId),
		]);
		return editorOf(a, client ?? undefined, columns, ctx.locale);
	}
	const [columns, services] = await Promise.all([
		ctx.port.columns(ctx.app),
		ctx.port.services(ctx.app),
	]);
	const first = services[0];
	const people = bookablePeople(columns);
	const rooms = bookableRooms(columns);
	// A slot of a room's column: that room, with the practitioner whose room it is (when they may be booked).
	const room = rooms.find((r) => r.id === q.col);
	const asked = room?.homeOf ?? q.col;
	const client =
		q.client === undefined || q.client === "" ? null : await ctx.port.client(ctx.app, q.client);
	return {
		...blankEditor({
			date: q.date === "" ? todayIso() : q.date,
			startMin: minutesOf(q.time),
			col: people.some((c) => c.id === asked) ? asked : (people[0]?.id ?? ""),
			service: first,
		}),
		room: room?.id ?? roomFor(first, rooms),
		...(client === null ? {} : { client: client.id, clientName: client.name }),
	};
}

type Problem =
	| "client"
	| "source"
	| "service"
	| "column"
	| "duration"
	| "date"
	| "price"
	| "repeat";

/** The editor fields each problem marks (the `$edbad` the form reads). */
const FIELDS_OF: Record<Problem, string> = {
	client: "q nName",
	source: "nSrc",
	service: "svc",
	column: "col",
	duration: "dur",
	date: "date",
	price: "price",
	repeat: "rec recN recUntil",
};

/** The fields a person can see, by their label: what an unreadable save names (an internal one names nothing). */
const LABELS: Record<string, (o: ReturnType<typeof at>) => string> = {
	date: (o) => m.field_date({}, o),
	time: (o) => m.field_time({}, o),
	col: (o) => m.field_column({}, o),
	svc: (o) => m.field_service({}, o),
	dur: (o) => m.ap_duration({}, o),
	price: (o) => m.ap_price({}, o),
	note: (o) => m.note_label({}, o),
	nName: (o) => m.ap_c_name({}, o),
	nPhone: (o) => m.phone_label({}, o),
	nGuardian: (o) => m.guardian_label({}, o),
	nSrc: (o) => m.src_label({}, o),
	nSrcOther: (o) => m.src_detail({}, o),
	nPromo: (o) => m.src_promo({}, o),
	room: (o) => m.ap_room({}, o),
};

/** Everything the editor says is checked here; the first thing wrong is named. */
function problem(
	e: Editor,
	services: ReadonlyArray<Service>,
	people: ReadonlyArray<Column>,
): Problem | null {
	if (e.client === "" && !(e.newc && e.nName.trim() !== "")) return "client";
	// A new client says where they heard of the clinic (INBUNATATI-9).
	if (e.client === "" && channelOf(e.nSrc) === null) return "source";
	const service = services.find((s) => s.id === e.svc);
	if (service === undefined) return "service";
	if (!people.some((c) => c.id === e.col)) return "column";
	// Any therapist works in any cabinet (the clinic's rule): the cabinet is the receptionist's choice, never refused here.
	if (!Number.isInteger(e.dur) || e.dur < 5 || e.dur > 600) return "duration";
	if (!IsoDay.safeParse(e.date).success) return "date";
	if (e.pkg === "" && parseAmountOrZero(e.price) === null) return "price";
	if (e.rec === "count" && !(Number.isInteger(e.recN) && e.recN >= 2 && e.recN <= 52))
		return "repeat";
	if (e.rec === "until" && !(IsoDay.safeParse(e.recUntil).success && e.recUntil > e.date))
		return "repeat";
	return null;
}

const problemText = (p: Problem, locale: "ro" | "en"): string => {
	const o = at(locale);
	switch (p) {
		case "client":
			return m.ap_err_client({}, o);
		case "source":
			return m.src_required({}, o);
		case "service":
			return m.ap_err_service({}, o);
		case "column":
			return m.ap_err_column({}, o);
		case "duration":
			return m.ap_err_duration({}, o);
		case "date":
			return m.ap_err_date({}, o);
		case "price":
			return m.pkg_invalid_value({}, o);
		case "repeat":
			return m.ap_err_repeat({}, o);
		default: {
			const never: never = p;
			return never;
		}
	}
};

/** The save's read: the editor, or the fields that could not be read (by name, so the person is told which). */
async function saveSignals(
	c: Context<Env>,
): Promise<{ ok: true; e: Editor } | { ok: false; fields: string[] }> {
	const read = await ServerSentEventGenerator.readSignals(c.req.raw);
	if (!read.success) return { ok: false, fields: [] };
	const parsed = EditorSignalsSchema.safeParse(read.signals);
	if (parsed.success) return { ok: true, e: parsed.data.ed };
	const fields = parsed.error.issues.flatMap((i) =>
		i.path[0] === "ed" && typeof i.path[1] === "string" ? [i.path[1]] : [],
	);
	return { ok: false, fields: [...new Set(fields)] };
}

async function signals(c: Context<Env>): Promise<Editor | null> {
	const s = await signalsOf(c, EditorSignalsSchema);
	return s === null ? null : s.ed;
}

export function registerEditor(app: Hono<Env>): void {
	// Opens the editor (new at a slot, or an existing appointment) into the side panel / sheet.
	app.get("/calendar/editor", async (c) => {
		const ctx = c.var.ctx;
		const q = OpenQuery.parse(c.req.query());
		const state = await openState(ctx, q);
		return sse(async (stream) => {
			if (state === null) {
				stream.patchElements(
					toastElement(m.error_title({}, at(ctx.locale)), m.dismiss({}, at(ctx.locale))),
				);
				return;
			}
			stream.patchElements(await editorBody(ctx, state));
			stream.patchSignals(JSON.stringify({ ed: state, edbad: "", editor: true, detail: false }));
			// Keyboard users land inside the panel, where Escape closes it.
			stream.executeScript(
				"setTimeout(() => document.querySelector('#editor-body input[type=search], #editor-body select')?.focus(), 60)",
			);
		});
	});

	app.post("/calendar/editor/check", async (c) => {
		const ctx = c.var.ctx;
		const e = await signals(c);
		return sse(async (stream) => {
			if (e === null || !IsoDay.safeParse(e.date).success) return;
			const frag = await liveFragments(ctx, e, await loadLive(ctx, e.date));
			stream.patchElements(await html(frag.conflicts));
			stream.patchElements(await html(frag.packages));
			stream.patchElements(await html(frag.blacklist));
		});
	});

	app.post("/calendar/editor/clients", async (c) => {
		const ctx = c.var.ctx;
		const e = await signals(c);
		return sse(async (stream) => {
			if (e === null) return;
			const found =
				e.q.trim() === "" ? [] : (await ctx.port.clients(ctx.app, "current", e.q)).slice(0, 6);
			stream.patchElements(
				await html(<ClientResults clients={found} query={e.q} locale={ctx.locale} />),
			);
		});
	});

	app.post("/calendar/editor/save", async (c) => {
		const ctx = c.var.ctx;
		const o = at(ctx.locale);
		const read = await saveSignals(c);
		return sse(async (stream) => {
			const toast = (text: string): void => {
				stream.patchElements(toastElement(text, m.dismiss({}, o)));
			};
			// The field that is wrong is outlined, and the words name it; a new attempt starts clean.
			const mark = (fields: string): void => {
				stream.patchSignals(JSON.stringify({ edbad: fields }));
			};
			if (!read.ok) {
				console.warn(`[editor] save unreadable: ${read.fields.join(",") || "no signals"}`);
				const named = read.fields.flatMap((f) => {
					const label = LABELS[f];
					return label === undefined ? [] : [label(o)];
				});
				mark(read.fields.join(" "));
				return toast(
					named.length === 0
						? m.toast_invalid({}, o)
						: m.ap_err_fields({ fields: named.join(", ") }, o),
				);
			}
			const e = read.e;
			const live = await loadLive(ctx, e.date).catch(() => null);
			if (live === null) return toast(m.error_title({}, o));
			const bad = problem(e, live.services, live.people);
			if (bad !== null) {
				mark(FIELDS_OF[bad]);
				return toast(problemText(bad, ctx.locale));
			}
			mark("");
			const gate = await gateOf(ctx, e);
			if (gate.outcome === "warning" || gate.outcome === "blocked") {
				stream.patchElements(
					await html(
						<BlacklistPanel
							entry={await listedEntry(ctx, e.client)}
							locale={ctx.locale}
							authority={authorityOf(ctx.can)}
						/>,
					),
				);
				return toast(
					gate.outcome === "warning" ? m.cl_gate_need_reason({}, o) : m.cl_gate_refused({}, o),
				);
			}
			try {
				const saved = await write(ctx, e);
				if (gate.outcome === "overridden")
					await ctx.port.appendAudit(ctx.app, {
						actor: ctx.person.name,
						action: "blacklist.override",
						target: `${e.client}: ${gate.override.reason}`,
					});
				stream.patchSignals(JSON.stringify({ editor: false }));
				toast(
					saved.created > 1 ? m.ap_created_many({ n: saved.created }, o) : m.toast_created({}, o),
				);
				stream.executeScript(`location.assign('/calendar?view=day&date=${escapeHtml(e.date)}')`);
			} catch (err) {
				await refused(ctx, e, live, err, stream, toast, mark);
			}
		});
	});
}

async function write(ctx: Ctx, e: Editor): Promise<{ created: number }> {
	const price = e.pkg === "" ? (parseAmountOrZero(e.price) ?? 0) : 0;
	const resourceIds = [e.room, e.device].filter((x) => x !== "");
	const channel = channelOf(e.nSrc);
	const clientId =
		e.client !== ""
			? e.client
			: (
					await ctx.port.createClient(ctx.app, {
						name: e.nName,
						phone: e.nPhone.trim() === "" ? null : e.nPhone,
						guardian: e.nGuardian.trim() === "" ? null : e.nGuardian,
						...(channel === null ? {} : sourceOf(channel, e.nSrcOther, e.nPromo)),
					})
				).id;
	if (e.id !== "") {
		const current = await ctx.port.appointment(ctx.app, e.id);
		if (current === null) throw new PortError("not-found", e.id);
		const body = {
			date: e.date,
			startMin: minutesOf(e.time),
			durationMin: Math.trunc(e.dur),
			columnId: e.col,
			clientId,
			serviceId: e.svc,
			note: e.note,
			resourceIds,
			packageId: e.pkg === "" ? null : e.pkg,
			priceBani: price,
			remind: e.remind,
		};
		// Many weeks at once: the series keeps its days and its state, and every week is checked before one changes.
		if (e.scope !== "this" && current.seriesId !== null) {
			const { date: _day, ...weekly } = body;
			await ctx.port.updateSeries(ctx.app, e.id, weekly, e.scope);
			return { created: 0 };
		}
		await ctx.port.updateAppointment(ctx.app, e.id, {
			...body,
			...(current.status === "confirmed" || current.status === "requested"
				? { status: e.status }
				: {}),
		});
		return { created: 0 };
	}
	const made = await ctx.port.createAppointments(ctx.app, {
		date: e.date,
		startMin: minutesOf(e.time),
		columnId: e.col,
		clientId,
		serviceId: e.svc,
		durationMin: Math.trunc(e.dur),
		status: e.status,
		note: e.note,
		resourceIds,
		packageId: e.pkg === "" ? null : e.pkg,
		priceBani: price,
		remind: e.remind,
		recurrence:
			e.rec === "count"
				? { count: Math.trunc(e.recN) }
				: e.rec === "until"
					? { until: e.recUntil }
					: null,
	});
	const first = made[0];
	if (e.payNow && e.pkg === "" && first !== undefined)
		await ctx.port.collectPayment(ctx.app, first.id, e.payMethod);
	return { created: made.length };
}

async function refused(
	ctx: Ctx,
	e: Editor,
	live: Live,
	err: unknown,
	stream: Stream,
	toast: (text: string) => void,
	mark: (fields: string) => void,
): Promise<void> {
	const o = at(ctx.locale);
	console.warn(
		`[editor] save refused: ${err instanceof PortError ? `${err.code} ${err.reason ?? ""}` : "error"}`,
	);
	// The service books practitioners only: a calendar that is not one is named as the field to change.
	if (err instanceof PortError && err.reason === "unknown_practitioner") {
		mark("col");
		toast(m.ap_err_column({}, o));
		return;
	}
	if (err instanceof PortError && err.code === "conflict" && err.reason !== "booking_paused") {
		const dur = Math.trunc(e.dur);
		const probe = probeOf(e, dur);
		const suggestions = suggest(live.dayAppointments, live.columns, probe);
		// The service says THAT the time is taken; what it is taken by is looked up, so the refusal names it.
		const conflicts =
			err.conflicts.length > 0
				? err.conflicts
				: await ctx.port.findConflicts(ctx.app, probe).catch(() => []);
		stream.patchElements(
			await html(
				<ConflictPanel
					conflicts={conflicts}
					suggestions={suggestions}
					columns={live.columns}
					locale={ctx.locale}
				/>,
			),
		);
		toast(m.ap_conflict_blocked({}, o));
		return;
	}
	toast(
		refusalText(err, ctx.locale) ??
			(err instanceof PortError && err.code === "invalid"
				? m.toast_invalid({}, o)
				: m.error_title({}, o)),
	);
}
