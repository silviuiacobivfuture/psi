import {
	CalendarOrder,
	type CalendarOrderType,
	type RouteSpec,
} from "@psi/scheduling-sdk/contract";
import type { Ctx, HandlersOf } from "../http/context";
import { fail } from "../http/errors";
import { StoreRefused } from "../store/types";

type C = Ctx<RouteSpec>;
const KIND = "calendar_order";

/** The stored order as the contract states it: the text is the service's own write, so one that no longer parses is a fault. */
function orderOf(ctx: C, body: string): CalendarOrderType {
	const parsed = CalendarOrder.safeParse(JSON.parse(body));
	if (!parsed.success) {
		ctx.deps.log({ level: "error", event: "calendar_order_unreadable", requestId: ctx.requestId });
		throw fail("internal", "the stored calendar order cannot be read");
	}
	return parsed.data;
}

/**
 * The order the clinic arranged its calendar's columns in: one document per app, the same for everybody who sees the
 * calendar, saved whole from the revision it was arranged from (another save in between is refused as stale).
 */
export const calendarOrderHandlers: HandlersOf<"calendarOrder.get" | "calendarOrder.put"> = {
	async "calendarOrder.get"(ctx) {
		const stored = await ctx.deps.store.docs.get(ctx.app, KIND);
		if (stored === undefined) return { revision: 0 };
		return {
			revision: stored.revision,
			order: orderOf(ctx, stored.body),
			updatedAt: stored.updatedAt,
			updatedBy: stored.updatedBy,
		};
	},

	async "calendarOrder.put"(ctx) {
		const { revision, order } = ctx.body;
		try {
			const saved = await ctx.deps.store.docs.put(ctx.app, KIND, revision, JSON.stringify(order));
			ctx.note({ revision: saved.revision, team: order.team.length, rooms: order.rooms.length });
			return {
				revision: saved.revision,
				order,
				updatedAt: saved.updatedAt,
				updatedBy: ctx.subject,
			};
		} catch (error) {
			if (!(error instanceof StoreRefused) || error.reason !== "stale") throw error;
			const now = await ctx.deps.store.docs.get(ctx.app, KIND);
			throw fail("conflict", "the order was saved by someone else; load it again", {
				reason: "stale",
				revision: now?.revision ?? 0,
			});
		}
	},
};
