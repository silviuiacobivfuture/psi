import { Icon, toastElement } from "@psi/ui/admin";
import type { Hono } from "hono";
import type { JSX } from "hono/jsx/jsx-runtime";
import { z } from "zod";
import type { Env } from "../app";
import type { Ctx } from "../lib/context";
import { todayIso } from "../lib/dates";
import { at } from "../lib/i18n";
import { signalsOf, sse } from "../lib/sse";
import { m } from "../paraglide/messages.js";
import { PortError } from "../port/port";
import { renderCalendarLive } from "./calendar";
import { arranged, canArrange, moved } from "./calendar-order";
import {
	type CalendarQuery,
	CalendarQuerySchema,
	type CategoryFilter,
	columnSetOf,
	columnsFor,
} from "./calendar-query";

const Cat = z.enum(["team", "rooms"]);
const Id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/);

/** The draft the sheet carries between moves: which table, the revision it was opened at, the order so far, the page. */
const ArrangeSignalsSchema = z.object({
	arr: z.object({
		cat: Cat,
		rev: z.number().int().min(0),
		ids: z.array(Id).max(200),
		back: z.string().max(400),
	}),
});
type Draft = z.infer<typeof ArrangeSignalsSchema>["arr"];

const MoveQuery = z.object({ id: Id, dir: z.enum(["up", "down", "first", "last"]) });

const html = async (el: { toString(): string | Promise<string> }): Promise<string> => el.toString();

function refuseUnlessAllowed(ctx: Ctx): void {
	if (!canArrange(ctx)) throw new PortError("forbidden", "calendars_edit (all)");
}

/** The columns of a table as the calendar draws them (one day's read, one column's visits): names, ids, the order. */
async function tableColumns(
	ctx: Ctx,
	cat: CategoryFilter,
): Promise<ReadonlyArray<{ id: string; name: string }>> {
	const day = todayIso();
	const read = await ctx.port.calendar(
		ctx.app,
		day,
		day,
		{ column: null, show: (c) => columnsFor(cat, c) },
		columnSetOf(cat),
	);
	return read.columns
		.filter((c) => columnsFor(cat, c) && c.active !== false)
		.map((c) => ({ id: c.id, name: c.name }));
}

function ArrangeList({
	ctx,
	cat,
	columns,
}: {
	ctx: Ctx;
	cat: CategoryFilter;
	columns: ReadonlyArray<{ id: string; name: string }>;
}): JSX.Element {
	const o = at(ctx.locale);
	const last = columns.length - 1;
	return (
		<div id="arrange-body" class="adm-stack">
			<p class="adm-muted">{m.cal_arrange_hint({}, o)}</p>
			{columns.length === 0 ? (
				<p role="status">{m.cal_arrange_empty({}, o)}</p>
			) : (
				<ol
					class="cal-arrange"
					aria-label={cat === "rooms" ? m.cal_cat_rooms({}, o) : m.cal_cat_team({}, o)}
				>
					{columns.map((c, i) => (
						<li key={c.id} class="cal-arrange__row" data-arrange-id={c.id}>
							<span class="cal-arrange__pos" aria-hidden="true">
								{i + 1}
							</span>
							<span class="cal-arrange__name">{c.name}</span>
							<button
								type="button"
								class="adm-iconbtn"
								data-dir="up"
								aria-label={m.cal_arrange_up({ name: c.name }, o)}
								disabled={i === 0}
								data-on:click={`@post('/calendar/arrange/move?id=${encodeURIComponent(c.id)}&dir=up')`}
							>
								<Icon name="chevron-up" />
							</button>
							<button
								type="button"
								class="adm-iconbtn"
								data-dir="down"
								aria-label={m.cal_arrange_down({ name: c.name }, o)}
								disabled={i === last}
								data-on:click={`@post('/calendar/arrange/move?id=${encodeURIComponent(c.id)}&dir=down')`}
							>
								<Icon name="chevron-down" />
							</button>
						</li>
					))}
				</ol>
			)}
			<button
				type="button"
				class="adm-btn adm-btn--primary"
				disabled={columns.length === 0}
				data-on:click="@post('/calendar/arrange/save')"
			>
				{m.cal_arrange_save({}, o)}
			</button>
		</div>
	);
}

/** The draft's columns by name, in its order; a column that appeared since is last, one that left is gone. */
async function draftColumns(
	ctx: Ctx,
	draft: Draft,
): Promise<ReadonlyArray<{ id: string; name: string }>> {
	return arranged(await tableColumns(ctx, draft.cat), draft.ids);
}

/** The calendar page the sheet was opened from, to draw again in the new order. */
const backQuery = (back: string): CalendarQuery =>
	CalendarQuerySchema.parse(Object.fromEntries(new URLSearchParams(back)));

export function registerArrange(app: Hono<Env>): void {
	// Opens the sheet on the table shown: its columns in the clinic's order.
	app.get("/calendar/arrange", async (c) => {
		const ctx = c.var.ctx;
		refuseUnlessAllowed(ctx);
		const cat = Cat.catch("team").parse(c.req.query("cat"));
		const [view, columns] = await Promise.all([
			ctx.port.calendarOrder(ctx.app),
			tableColumns(ctx, cat),
		]);
		const list = arranged(columns, cat === "rooms" ? view.order.rooms : view.order.team);
		// The calendar's own keys only (a browser also sends Datastar's signals in the query).
		const asked = c.req.query();
		const back = new URLSearchParams(
			["view", "date", "col", "cat"].flatMap((k) => {
				const v = asked[k];
				return v === undefined || v.length > 64 ? [] : [[k, v]];
			}),
		).toString();
		return sse(async (stream) => {
			stream.patchElements(await html(<ArrangeList ctx={ctx} cat={cat} columns={list} />));
			stream.patchSignals(
				JSON.stringify({
					arr: { cat, rev: view.revision, ids: list.map((x) => x.id), back },
					arrange: true,
				}),
			);
		});
	});

	// One column one place up or down: the draft only, nothing saved.
	app.post("/calendar/arrange/move", async (c) => {
		const ctx = c.var.ctx;
		refuseUnlessAllowed(ctx);
		const q = MoveQuery.safeParse(c.req.query());
		const s = await signalsOf(c, ArrangeSignalsSchema);
		return sse(async (stream) => {
			if (!q.success || s === null) return;
			const list = await draftColumns(ctx, {
				...s.arr,
				ids: moved(s.arr.ids, q.data.id, q.data.dir),
			});
			stream.patchElements(await html(<ArrangeList ctx={ctx} cat={s.arr.cat} columns={list} />));
			stream.patchSignals(JSON.stringify({ arr: { ...s.arr, ids: list.map((x) => x.id) } }));
			// The keyboard stays on the column it moved.
			stream.executeScript(
				`document.querySelector('[data-arrange-id="${q.data.id}"] [data-dir="${q.data.dir === "down" ? "down" : "up"}"]:not([disabled])')?.focus() ?? document.querySelector('[data-arrange-id="${q.data.id}"] button:not([disabled])')?.focus()`,
			);
		});
	});

	// Saves the table's order for everybody; the other table's order, and names it no longer shows, are kept.
	app.post("/calendar/arrange/save", async (c) => {
		const ctx = c.var.ctx;
		refuseUnlessAllowed(ctx);
		const o = at(ctx.locale);
		const s = await signalsOf(c, ArrangeSignalsSchema);
		if (s === null)
			return sse((stream) => {
				stream.patchElements(toastElement(m.error_title({}, o), m.dismiss({}, o)));
			});
		const draft = s.arr;
		const current = (await ctx.port.calendarOrder(ctx.app)).order;
		const before = draft.cat === "rooms" ? current.rooms : current.team;
		const ids = [...draft.ids, ...before.filter((id) => !draft.ids.includes(id))];
		const saved = await ctx.port.saveCalendarOrder(ctx.app, draft.rev, {
			...current,
			[draft.cat]: ids,
		});
		return sse(async (stream) => {
			if (!saved.ok) {
				stream.patchElements(
					toastElement(
						saved.reason === "stale" ? m.cal_arrange_stale({}, o) : m.error_title({}, o),
						m.dismiss({}, o),
					),
				);
				// Stale: the order someone else saved, to arrange again from.
				if (saved.reason === "stale") {
					const fresh = await ctx.port.calendarOrder(ctx.app);
					const list = arranged(
						await tableColumns(ctx, draft.cat),
						draft.cat === "rooms" ? fresh.order.rooms : fresh.order.team,
					);
					stream.patchElements(
						await html(<ArrangeList ctx={ctx} cat={draft.cat} columns={list} />),
					);
					stream.patchSignals(
						JSON.stringify({
							arr: { ...draft, rev: fresh.revision, ids: list.map((x) => x.id) },
						}),
					);
				}
				return;
			}
			stream.patchElements(await html(await renderCalendarLive(ctx, backQuery(draft.back))));
			stream.patchSignals(JSON.stringify({ arrange: false }));
			stream.patchElements(toastElement(m.cal_arrange_saved({}, o), m.dismiss({}, o)));
		});
	});
}
