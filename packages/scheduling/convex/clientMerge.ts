import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, internalQuery } from "./_generated/server";
import { record } from "./apiSupport";
import { logChange } from "./changeLog";
import { HOLDING_TABLES, holdingsOf, moveHoldings } from "./clientMergeMove";

/**
 * Merging duplicated client records (the old-app import made several records for one child): one record is kept and
 * everything that hangs on the others moves onto it, then each emptied duplicate goes to the bin (the soft delete:
 * restorable for 30 days, then erased by the clinic's job into the content-free tombstone that keeps its old id, so
 * no re-run of the import brings it back). Internal: admin key only (tools/scheduling/merge-clients). Which record
 * is kept is the tool's decision (`plan.ts`); this applies one pair at a time, in one transaction.
 */

const holdingsValidator = v.object({
	visits: v.number(),
	packages: v.number(),
	payments: v.number(),
	formResponses: v.number(),
	files: v.number(),
	clientNotes: v.number(),
	customValues: v.number(),
	feedback: v.number(),
	blacklistEntries: v.number(),
	appointments: v.number(),
	treating: v.number(),
	clientKeys: v.number(),
});

/** Every client of the app that is not erased: what matching needs, never content (the phone's last 3 digits only). */
export const census = internalQuery({
	args: { tenant: v.string() },
	handler: async (ctx, { tenant }) => {
		const rows = await ctx.db
			.query("clients")
			.withIndex("by_tenant_name", (q) => q.eq("tenant", tenant))
			.collect();
		return rows
			.filter((c) => c.erasedAt === undefined)
			.map((c) => ({
				id: c._id,
				name: c.name,
				phoneTail:
					c.phone === undefined || c.phone.trim() === ""
						? null
						: c.phone.trim().slice(-3),
				standing:
					c.deletedAt !== undefined
						? ("deleted" as const)
						: c.archivedAt !== undefined
							? ("archived" as const)
							: ("current" as const),
				createdAt: c.createdAt,
			}));
	},
});

/**
 * How many rows of each table hang on each of the given clients (at most 20 per call). With `keep`, also how many of
 * each one's treating relations the kept record already has (those stay where they are when it is merged).
 */
export const holdings = internalQuery({
	args: {
		tenant: v.string(),
		clients: v.array(v.string()),
		keep: v.optional(v.string()),
	},
	handler: async (ctx, { tenant, clients, keep }) => {
		if (clients.length > 20) throw new Error("at most 20 clients per call");
		const keepId =
			keep === undefined ? null : ctx.db.normalizeId("clients", keep);
		const kept = new Set(
			keepId === null
				? []
				: (
						await ctx.db
							.query("treating")
							.withIndex("by_tenant_client", (q) =>
								q.eq("tenant", tenant).eq("client", keepId),
							)
							.collect()
					).map((t) => t.practitioner),
		);
		const out = [];
		for (const raw of clients) {
			const id = ctx.db.normalizeId("clients", raw);
			const row = id === null ? null : await ctx.db.get(id);
			if (id === null || row === null || row.tenant !== tenant)
				throw new Error("unknown client");
			const treating =
				id === keepId
					? []
					: await ctx.db
							.query("treating")
							.withIndex("by_tenant_client", (q) =>
								q.eq("tenant", tenant).eq("client", id),
							)
							.collect();
			out.push({
				id: raw,
				holdings: await holdingsOf(ctx, tenant, id),
				redundantTreating: treating.filter((t) => kept.has(t.practitioner))
					.length,
			});
		}
		return out;
	},
});

/** The card fields a duplicate may fill on the kept record when the kept record has none (never overwritten). */
const FILLABLE = [
	"phone",
	"email",
	"guardian",
	"birthDate",
	"gender",
	"occupation",
	"referralSource",
	"location",
	"firstTherapy",
	"staffNotes",
	"mainReasonEnc",
	"diagnosisEnc",
	"healthNotesEnc",
] as const;

function fillFrom(
	kept: Doc<"clients">,
	dup: Doc<"clients">,
): Partial<Doc<"clients">> {
	const patch: Partial<Doc<"clients">> = {};
	const empty = (x: unknown) =>
		x === undefined || (typeof x === "string" && x.trim() === "");
	for (const f of FILLABLE) {
		if (empty(kept[f]) && !empty(dup[f])) Object.assign(patch, { [f]: dup[f] });
	}
	return patch;
}

/** Moves one duplicate onto the kept record. Running it again on the same pair changes nothing. */
export const mergeInto = internalMutation({
	args: {
		tenant: v.string(),
		keep: v.string(),
		merge: v.string(),
		actor: v.string(),
		now: v.optional(v.number()),
	},
	returns: v.union(
		v.object({
			ok: v.literal(false),
			reason: v.union(
				v.literal("not_found"),
				v.literal("same_client"),
				v.literal("erased"),
				v.literal("kept_deleted"),
			),
		}),
		v.object({
			ok: v.literal(true),
			moved: holdingsValidator,
			left: v.object({ treating: v.number(), customValues: v.number() }),
			droppedKeys: v.number(),
			filled: v.array(v.string()),
			binned: v.boolean(),
		}),
	),
	handler: async (ctx, args) => {
		const now = args.now ?? Date.now();
		const keepId = ctx.db.normalizeId("clients", args.keep);
		const mergeId = ctx.db.normalizeId("clients", args.merge);
		const kept = keepId === null ? null : await ctx.db.get(keepId);
		const dup = mergeId === null ? null : await ctx.db.get(mergeId);
		if (keepId === null || mergeId === null || kept === null || dup === null) {
			return { ok: false as const, reason: "not_found" as const };
		}
		if (kept.tenant !== args.tenant || dup.tenant !== args.tenant) {
			return { ok: false as const, reason: "not_found" as const };
		}
		if (keepId === mergeId)
			return { ok: false as const, reason: "same_client" as const };
		if (kept.erasedAt !== undefined || dup.erasedAt !== undefined) {
			return { ok: false as const, reason: "erased" as const };
		}
		if (kept.deletedAt !== undefined)
			return { ok: false as const, reason: "kept_deleted" as const };

		const result = await moveHoldings(ctx, args.tenant, mergeId, keepId, now);
		const movedAny =
			Object.values(result.moved).some((n) => n > 0) || result.droppedKeys > 0;
		const fill = fillFrom(kept, dup);
		const filled = Object.keys(fill);
		if (movedAny || filled.length > 0) {
			const version = (kept.version ?? 0) + 1;
			await ctx.db.patch(keepId, { ...fill, updatedAt: now, version });
			const tables = HOLDING_TABLES.filter((t) => result.moved[t] > 0);
			await record(ctx, {
				tenant: args.tenant,
				actor: args.actor,
				action: "client.update",
				entity: "client",
				entityId: keepId,
				kind: "client",
				version,
				fields: [...tables, ...filled],
			});
		}
		let binned = false;
		if (dup.deletedAt === undefined) {
			const version = (dup.version ?? 0) + 1;
			await ctx.db.patch(mergeId, { deletedAt: now, updatedAt: now, version });
			await record(ctx, {
				tenant: args.tenant,
				actor: args.actor,
				action: "client.delete",
				entity: "client",
				entityId: mergeId,
				kind: "client",
				version,
				fields: ["deletedAt"],
			});
			binned = true;
		} else if (movedAny) {
			const version = (dup.version ?? 0) + 1;
			await ctx.db.patch(mergeId, { updatedAt: now, version });
			await logChange(ctx, args.tenant, "client", mergeId, version);
		}
		return {
			ok: true as const,
			moved: result.moved,
			left: result.left,
			droppedKeys: result.droppedKeys,
			filled,
			binned,
		};
	},
});
