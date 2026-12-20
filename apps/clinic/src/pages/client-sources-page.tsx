import { Banner, EmptyState, PageHeader } from "@psi/ui/admin";
import type { Hono } from "hono";
import type { JSX } from "hono/jsx/jsx-runtime";
import { z } from "zod";
import type { Env } from "../app";
import { Page } from "../chrome";
import type { Ctx } from "../lib/context";
import { monthLong, todayIso } from "../lib/dates";
import { at } from "../lib/i18n";
import { m } from "../paraglide/messages.js";
import { type ClientSources, PortError } from "../port/port";
import { channelText } from "./client-source";

/** The address of the table. */
export const SOURCES_PATH = "/client-sources";

/** Who sees the table: the people who add clients for the whole clinic (the desk and the management). */
export const maySeeSources = (ctx: Ctx): boolean =>
	ctx.can.scopes("clients_create").includes("all");

const MonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

function SourcesTable({ ctx, got }: { ctx: Ctx; got: ClientSources }): JSX.Element {
	const o = at(ctx.locale);
	return (
		<>
			<section class="adm-card cl-card" data-sources>
				<table class="adm-table">
					<thead>
						<tr>
							<th scope="col">{m.src_col_source({}, o)}</th>
							<th scope="col">{m.src_col_clients({}, o)}</th>
						</tr>
					</thead>
					<tbody>
						{got.sources.map((s) => (
							<tr key={s.source} data-source={s.source}>
								<th scope="row">{channelText(s.source, ctx.locale)}</th>
								<td>{s.clients}</td>
							</tr>
						))}
					</tbody>
					<tfoot>
						<tr data-source="total">
							<th scope="row">{m.src_total({}, o)}</th>
							<td>{got.total}</td>
						</tr>
					</tfoot>
				</table>
			</section>
			<section class="adm-card cl-card" data-codes>
				<h2 class="adm-h2">{m.src_codes({}, o)}</h2>
				<table class="adm-table">
					<thead>
						<tr>
							<th scope="col">{m.src_col_code({}, o)}</th>
							<th scope="col">{m.src_col_clients({}, o)}</th>
						</tr>
					</thead>
					<tbody>
						{got.promoCodes.map((p) => (
							<tr key={p.code} data-code={p.code}>
								<th scope="row">{p.code}</th>
								<td>{p.clients}</td>
							</tr>
						))}
						<tr data-code="">
							<th scope="row">{m.src_no_code({}, o)}</th>
							<td>{got.withoutCode}</td>
						</tr>
					</tbody>
				</table>
			</section>
		</>
	);
}

/** "De unde vin clienții noi": one month's new clients by source and by promotional code, counts only. */
export function registerClientSources(app: Hono<Env>): void {
	app.get(SOURCES_PATH, async (c) => {
		const ctx = c.var.ctx;
		if (!maySeeSources(ctx)) throw new PortError("forbidden", "the sources of new clients");
		const asked = MonthSchema.safeParse(c.req.query("month"));
		const month = asked.success ? asked.data : todayIso().slice(0, 7);
		const o = at(ctx.locale);
		const name = monthLong(ctx.locale, `${month}-01`);
		let got: ClientSources | null;
		try {
			got = await ctx.port.clientSources(ctx.app, month);
		} catch (error) {
			if (!(error instanceof PortError) || error.code !== "unavailable") throw error;
			got = null;
		}
		const page = await Page({
			ctx,
			current: "clients",
			title: m.src_title({}, o),
			children: (
				<div class="adm-page">
					<PageHeader title={m.src_title({}, o)} />
					<form method="get" action={SOURCES_PATH} class="adm-row" data-form="sources-month">
						<label class="adm-field">
							<span>{m.src_month({}, o)}</span>
							<input class="adm-input" type="month" name="month" value={month} required />
						</label>
						<button type="submit" class="adm-btn">
							{m.src_show({}, o)}
						</button>
					</form>
					<h2 class="adm-h2">{name}</h2>
					{got === null ? (
						<Banner tone="error" icon="alert">
							{m.src_error({}, o)}
						</Banner>
					) : got.total === 0 ? (
						<EmptyState icon="users" title={m.src_empty({ month: name }, o)} />
					) : (
						<SourcesTable ctx={ctx} got={got} />
					)}
				</div>
			),
		});
		return c.html(page, 200, { "cache-control": "private, no-store" });
	});
}
