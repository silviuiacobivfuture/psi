import {
	CLIENT_SOURCES,
	type ClientSourcesAnswer,
	MAX_PROMO_CODES,
	MAX_REPORT_DAYS,
	UNKNOWN_SOURCE,
} from "@psi/scheduling-sdk/contract";
import type { z } from "zod/v4";
import type { HandlersOf } from "../http/context";
import { fail } from "../http/errors";
import type { ClientRow } from "../store/types";

type Answer = z.output<typeof ClientSourcesAnswer>;
type Source = Answer["sources"][number]["source"];
const DAY_MS = 86_400_000;

/**
 * The new clients of a window by channel and by promotional code. Counts only: the answer never names a client. A
 * deleted client is not counted; an archived one is (they did come).
 */
function countSources(rows: readonly ClientRow[], from: number, to: number): Answer {
	const added = rows.filter(
		(r) => r.status !== "deleted" && r.createdAt >= from && r.createdAt < to,
	);
	const bySource = new Map<Source, number>();
	const byCode = new Map<string, number>();
	let withoutCode = 0;
	for (const r of added) {
		const source: Source = r.heardFrom?.channel ?? UNKNOWN_SOURCE;
		bySource.set(source, (bySource.get(source) ?? 0) + 1);
		if (r.promoCode === undefined) withoutCode += 1;
		else {
			const code = r.promoCode.toUpperCase();
			byCode.set(code, (byCode.get(code) ?? 0) + 1);
		}
	}
	return {
		total: added.length,
		sources: CLIENT_SOURCES.map((source) => ({
			source,
			clients: bySource.get(source) ?? 0,
		})),
		promoCodes: [...byCode]
			.map(([code, clients]) => ({ code, clients }))
			.sort((a, b) => b.clients - a.clients || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0))
			.slice(0, MAX_PROMO_CODES),
		withoutCode,
	};
}

export const clientSourceHandlers: HandlersOf<"clients.sources"> = {
	async "clients.sources"(ctx) {
		const { from, to } = ctx.query;
		if (to <= from) throw fail("invalid", "the window is empty or backwards", { reason: "range" });
		if (to - from > MAX_REPORT_DAYS * DAY_MS)
			throw fail("invalid", "the window is longer than a year and a day", {
				reason: "range_too_long",
			});
		return countSources(await ctx.deps.store.c.clients.list(ctx.app), from, to);
	},
};
