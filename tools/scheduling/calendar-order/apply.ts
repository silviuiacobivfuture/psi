import { randomBytes } from "node:crypto";
import { withActor } from "@psi/scheduling-api/store-actor";
import type { StorePort } from "@psi/scheduling-api/store-types";
import { type OrderPlan, type OrderSeed, planOrder } from "./plan";

/** Who the store says made the Grup calendar and saved the order. */
export const ORDER_ACTOR = "system:calendar-order";

export interface OrderReport {
	plan: OrderPlan;
	/** The calendars made, by name, with the ids the store gave them. */
	made: Record<string, string>;
	/** The revision saved; null when nothing was (a dry run, or an order the clinic already arranged). */
	saved: number | null;
}

/** A new row's id, as the service makes one (a store that assigns its own, as Convex does, answers with that). */
const freshId = (prefix: string): string => prefix + randomBytes(12).toString("hex").slice(0, 16);

/**
 * Applies the clinic's calendar order to the store, as `system:calendar-order`: the calendars it asks for that are not
 * there yet are made (a practitioner each, active), then the order is saved by the store's ids — only while none is
 * stored, so an order the clinic arranged is never overwritten — and journaled like the service's own save
 * (`calendar.order`). A dry run writes nothing. A second run writes nothing. Writes the store only: a made calendar's
 * authorization tuples follow with `reconcile-authz` (the sync CronJob runs it).
 */
export async function applyOrder(input: {
	store: StorePort;
	seed: OrderSeed;
	dryRun: boolean;
	now: number;
}): Promise<OrderReport> {
	const { store, seed, dryRun, now } = input;
	const { app } = seed;
	const c = store.c;
	if ((await c.apps.get(app, app)) === undefined)
		throw new Error(`the app ${app} is not in the store`);
	const stored = await store.docs.get(app, "calendar_order");
	const plan = planOrder(seed, await c.people.list(app), await c.rooms.list(app), stored);
	if (dryRun) return { plan, made: {}, saved: null };
	const made: Record<string, string> = {};
	for (const name of plan.make) {
		const row = await withActor(ORDER_ACTOR, () =>
			c.people.insert({
				id: freshId("p"),
				app,
				displayName: name,
				kind: "practitioner",
				active: true,
				external: false,
				createdAt: now,
				updatedAt: now,
			}),
		);
		made[name] = row.id;
	}
	if (plan.order.kind === "keep") return { plan, made, saved: null };
	const team = plan.order.team.flatMap((p) => {
		if (typeof p === "string") return [p];
		const id = made[p.make];
		return id === undefined ? [] : [id];
	});
	const order = { team, rooms: plan.order.rooms };
	const saved = await withActor(ORDER_ACTOR, () =>
		store.docs.put(app, "calendar_order", 0, JSON.stringify(order)),
	);
	await c.audit.insert({
		id: `e${randomBytes(8).toString("hex")}`,
		app,
		at: now,
		actor: { subject: ORDER_ACTOR, kind: "service" },
		action: "calendar.order",
		target: { type: "sched_app", id: app },
		detail: { revision: saved.revision, team: team.length, rooms: order.rooms.length },
	});
	return { plan, made, saved: saved.revision };
}
