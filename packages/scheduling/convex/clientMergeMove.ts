import type { Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { logChange } from "./changeLog";

/**
 * What hangs on a client record, table by table: the one list both the count (`holdingsOf`) and the move
 * (`moveHoldings`) walk, so a table cannot be counted and forgotten. The audit journal and the change feed are
 * history about the record and stay where they are.
 */
export const HOLDING_TABLES = [
	"visits",
	"packages",
	"payments",
	"formResponses",
	"files",
	"clientNotes",
	"customValues",
	"feedback",
	"blacklistEntries",
	"appointments",
	"treating",
	"clientKeys",
] as const;
export type HoldingTable = (typeof HOLDING_TABLES)[number];
export type Holdings = Record<HoldingTable, number>;

type Ctx = QueryCtx;
type Cid = Id<"clients">;

/** One client's rows in each table (the client's own index on each), typed per table. */
const on = {
	visits: (ctx: Ctx, tenant: string, client: Cid) =>
		ctx.db
			.query("visits")
			.withIndex("by_tenant_client_start", (q) =>
				q.eq("tenant", tenant).eq("client", client),
			)
			.collect(),
	packages: (ctx: Ctx, tenant: string, client: Cid) =>
		ctx.db
			.query("packages")
			.withIndex("by_tenant_client", (q) =>
				q.eq("tenant", tenant).eq("client", client),
			)
			.collect(),
	payments: (ctx: Ctx, tenant: string, client: Cid) =>
		ctx.db
			.query("payments")
			.withIndex("by_tenant_client", (q) =>
				q.eq("tenant", tenant).eq("client", client),
			)
			.collect(),
	formResponses: (ctx: Ctx, tenant: string, client: Cid) =>
		ctx.db
			.query("formResponses")
			.withIndex("by_tenant_client", (q) =>
				q.eq("tenant", tenant).eq("client", client),
			)
			.collect(),
	files: (ctx: Ctx, tenant: string, client: Cid) =>
		ctx.db
			.query("files")
			.withIndex("by_tenant_client", (q) =>
				q.eq("tenant", tenant).eq("client", client),
			)
			.collect(),
	clientNotes: (ctx: Ctx, tenant: string, client: Cid) =>
		ctx.db
			.query("clientNotes")
			.withIndex("by_tenant_client", (q) =>
				q.eq("tenant", tenant).eq("client", client),
			)
			.collect(),
	customValues: (ctx: Ctx, tenant: string, client: Cid) =>
		ctx.db
			.query("customValues")
			.withIndex("by_tenant_entity", (q) =>
				q.eq("tenant", tenant).eq("entity", "client").eq("entityId", client),
			)
			.collect(),
	feedback: (ctx: Ctx, tenant: string, client: Cid) =>
		ctx.db
			.query("feedback")
			.withIndex("by_tenant_client", (q) =>
				q.eq("tenant", tenant).eq("client", client),
			)
			.collect(),
	blacklistEntries: (ctx: Ctx, tenant: string, client: Cid) =>
		ctx.db
			.query("blacklistEntries")
			.withIndex("by_tenant_client", (q) =>
				q.eq("tenant", tenant).eq("client", client),
			)
			.collect(),
	appointments: (ctx: Ctx, tenant: string, client: Cid) =>
		ctx.db
			.query("appointments")
			.withIndex("by_tenant_client", (q) =>
				q.eq("tenant", tenant).eq("client", client),
			)
			.collect(),
	treating: (ctx: Ctx, tenant: string, client: Cid) =>
		ctx.db
			.query("treating")
			.withIndex("by_tenant_client", (q) =>
				q.eq("tenant", tenant).eq("client", client),
			)
			.collect(),
	clientKeys: async (ctx: Ctx, tenant: string, client: Cid) =>
		(
			await ctx.db
				.query("clientKeys")
				.withIndex("by_client", (q) => q.eq("client", client))
				.collect()
		).filter((k) => k.tenant === tenant),
} satisfies Record<
	HoldingTable,
	(ctx: Ctx, tenant: string, client: Cid) => Promise<unknown[]>
>;

function zero(): Holdings {
	return {
		visits: 0,
		packages: 0,
		payments: 0,
		formResponses: 0,
		files: 0,
		clientNotes: 0,
		customValues: 0,
		feedback: 0,
		blacklistEntries: 0,
		appointments: 0,
		treating: 0,
		clientKeys: 0,
	};
}

export async function holdingsOf(
	ctx: QueryCtx,
	tenant: string,
	client: Id<"clients">,
): Promise<Holdings> {
	const out = zero();
	for (const table of HOLDING_TABLES)
		out[table] = (await on[table](ctx, tenant, client)).length;
	return out;
}

/** What a move did: rows re-pointed per table, and the rows deliberately left on the duplicate (and why). */
export interface Moved {
	moved: Holdings;
	/** A treating relation the kept record already has, or a custom field it already holds a value for. */
	left: { treating: number; customValues: number };
	/** Duplicate keys the kept record already has, removed from the duplicate. */
	droppedKeys: number;
}

/**
 * Re-points everything of `from` onto `to`, in the caller's transaction. Every moved row gets a new version and a
 * change-feed entry where its table has one, so open consoles refresh. Import fingerprints are left as they are: the
 * old-app sync compares them and must keep seeing these rows as unchanged. Treating relations are never deleted
 * (the sync keys them on the old id and would write them again): one the kept record already has stays on the
 * duplicate, which then goes to the bin with it.
 */
export async function moveHoldings(
	ctx: MutationCtx,
	tenant: string,
	from: Id<"clients">,
	to: Id<"clients">,
	now: number,
): Promise<Moved> {
	const moved = zero();
	const left = { treating: 0, customValues: 0 };
	let droppedKeys = 0;
	const bump = <T extends { version: number }>(row: T) => row.version + 1;

	for (const r of await on.visits(ctx, tenant, from)) {
		await ctx.db.patch(r._id, { client: to, updatedAt: now, version: bump(r) });
		await logChange(ctx, tenant, "visit", r._id, bump(r));
		moved.visits += 1;
	}
	for (const r of await on.packages(ctx, tenant, from)) {
		await ctx.db.patch(r._id, { client: to, updatedAt: now, version: bump(r) });
		await logChange(ctx, tenant, "package", r._id, bump(r));
		moved.packages += 1;
	}
	for (const r of await on.payments(ctx, tenant, from)) {
		await ctx.db.patch(r._id, { client: to, version: bump(r) });
		await logChange(ctx, tenant, "payment", r._id, bump(r));
		moved.payments += 1;
	}
	for (const r of await on.formResponses(ctx, tenant, from)) {
		await ctx.db.patch(r._id, { client: to, updatedAt: now, version: bump(r) });
		await logChange(ctx, tenant, "record", r._id, bump(r));
		moved.formResponses += 1;
	}
	for (const r of await on.files(ctx, tenant, from)) {
		await ctx.db.patch(r._id, { client: to, version: bump(r) });
		await logChange(ctx, tenant, "file", r._id, bump(r));
		moved.files += 1;
	}
	for (const r of await on.clientNotes(ctx, tenant, from)) {
		await ctx.db.patch(r._id, { client: to, updatedAt: now, version: bump(r) });
		moved.clientNotes += 1;
	}
	const keptFields = new Set(
		(await on.customValues(ctx, tenant, to)).map((r) => r.fieldKey),
	);
	for (const r of await on.customValues(ctx, tenant, from)) {
		if (keptFields.has(r.fieldKey)) {
			left.customValues += 1;
			continue;
		}
		await ctx.db.patch(r._id, { entityId: to, updatedAt: now });
		moved.customValues += 1;
	}
	for (const r of await on.feedback(ctx, tenant, from)) {
		await ctx.db.patch(r._id, { client: to, updatedAt: now, version: bump(r) });
		await logChange(ctx, tenant, "feedback", r._id, bump(r));
		moved.feedback += 1;
	}
	for (const r of await on.blacklistEntries(ctx, tenant, from)) {
		await ctx.db.patch(r._id, { client: to, updatedAt: now, version: bump(r) });
		await logChange(ctx, tenant, "blacklist", r._id, bump(r));
		moved.blacklistEntries += 1;
	}
	for (const r of await on.appointments(ctx, tenant, from)) {
		await ctx.db.patch(r._id, { client: to, updatedAt: now });
		moved.appointments += 1;
	}
	const keptTreating = new Set(
		(await on.treating(ctx, tenant, to)).map((r) => r.practitioner),
	);
	for (const r of await on.treating(ctx, tenant, from)) {
		if (keptTreating.has(r.practitioner)) {
			left.treating += 1;
			continue;
		}
		await ctx.db.patch(r._id, { client: to });
		keptTreating.add(r.practitioner);
		moved.treating += 1;
	}
	const keptKeys = new Set(
		(await on.clientKeys(ctx, tenant, to)).map((r) => r.key),
	);
	for (const r of await on.clientKeys(ctx, tenant, from)) {
		if (keptKeys.has(r.key)) {
			await ctx.db.delete(r._id);
			droppedKeys += 1;
			continue;
		}
		await ctx.db.patch(r._id, { client: to });
		keptKeys.add(r.key);
		moved.clientKeys += 1;
	}
	return { moved, left, droppedKeys };
}
