import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { backendReady, runMutation, runQuery } from "./admin";
import { callMutation } from "./server";

/**
 * Merging duplicated client records (convex/clientMerge.ts) on the local Convex: everything that hangs on a
 * duplicate moves onto the kept record and nothing is lost, the emptied duplicate goes to the bin, a re-run changes
 * nothing, a record with no duplicate is untouched, every refusal writes nothing, and the old-app sync keeps seeing
 * the moved rows as unchanged. Synthetic data. Skipped, with a warning, when no backend is up.
 */
if (!backendReady)
	console.warn("clinic-merge.test: no local backend or admin key; see README");

const TENANT = `test-merge-${Date.now().toString(36)}`;
const resultsSchema = z.array(
	z.object({
		legacyId: z.string(),
		id: z.string().optional(),
		outcome: z.string(),
	}),
);
const holdingsSchema = z.object({
	visits: z.number(),
	packages: z.number(),
	payments: z.number(),
	formResponses: z.number(),
	files: z.number(),
	clientNotes: z.number(),
	customValues: z.number(),
	feedback: z.number(),
	blacklistEntries: z.number(),
	appointments: z.number(),
	treating: z.number(),
	clientKeys: z.number(),
});
type HoldingsCount = z.infer<typeof holdingsSchema>;
const mergedSchema = z.discriminatedUnion("ok", [
	z.object({ ok: z.literal(false), reason: z.string() }),
	z.object({
		ok: z.literal(true),
		moved: holdingsSchema,
		left: z.object({ treating: z.number(), customValues: z.number() }),
		droppedKeys: z.number(),
		filled: z.array(z.string()),
		binned: z.boolean(),
	}),
]);
const censusSchema = z.array(
	z.object({
		id: z.string(),
		name: z.string(),
		phoneTail: z.string().nullable(),
		standing: z.enum(["current", "archived", "deleted"]),
		createdAt: z.number(),
	}),
);

const sum = (a: HoldingsCount, b: HoldingsCount): HoldingsCount => ({
	visits: a.visits + b.visits,
	packages: a.packages + b.packages,
	payments: a.payments + b.payments,
	formResponses: a.formResponses + b.formResponses,
	files: a.files + b.files,
	clientNotes: a.clientNotes + b.clientNotes,
	customValues: a.customValues + b.customValues,
	feedback: a.feedback + b.feedback,
	blacklistEntries: a.blacklistEntries + b.blacklistEntries,
	appointments: a.appointments + b.appointments,
	treating: a.treating + b.treating,
	clientKeys: a.clientKeys + b.clientKeys,
});

describe.skipIf(!backendReady)(
	"merging duplicated clients on the local Convex",
	() => {
		const ids: Record<string, string> = {};
		const id = (legacy: string): string => ids[legacy] ?? "";
		const upsert = (fn: string, rows: Array<Record<string, unknown>>) =>
			runMutation(fn, { tenant: TENANT, rows }, resultsSchema);
		const counts = () =>
			runQuery(
				"clinicInspect:counts",
				{ tenant: TENANT },
				z.record(z.string(), z.number()),
			);
		const holdings = async (client: string): Promise<HoldingsCount> => {
			const [row] = await runQuery(
				"clientMerge:holdings",
				{ tenant: TENANT, clients: [client] },
				z.array(z.object({ id: z.string(), holdings: holdingsSchema })),
			);
			if (row === undefined) throw new Error("no holdings");
			return row.holdings;
		};
		const census = () =>
			runQuery("clientMerge:census", { tenant: TENANT }, censusSchema);
		const merge = (keep: string, dup: string, tenant = TENANT) =>
			runMutation(
				"clientMerge:mergeInto",
				{ tenant, keep, merge: dup, actor: "system:test" },
				mergedSchema,
			);
		const client = (n: number, phone?: string) => ({
			legacyId: `clients:${n}`,
			fingerprint: `fp-client-${n}`,
			name: n === 9 ? "Single Child" : "Dup Child",
			kind: "child",
			...(phone === undefined ? {} : { phone }),
			consent: { contact: true, reminders: false },
			status: "active",
			createdAt: n,
			treatingLegacy: n === 3 ? "therapists:2" : "therapists:1",
		});
		const visit = (n: number, clientN: number) => ({
			legacyId: `appointments:${n}`,
			fingerprint: `fp-visit-${n}`,
			column: { kind: "practitioner", legacyId: "therapists:1" },
			clientLegacy: `clients:${clientN}`,
			durationMinutes: 60,
			sessionType: "ABA",
			status: "confirmed",
			attendance: "attended",
			reminderSent: false,
			clientConfirmed: false,
			createdBy: "legacy:test",
			createdAt: 1,
			start: Date.UTC(2024, 2, n, 8),
			end: Date.UTC(2024, 2, n, 9),
		});

		beforeAll(async () => {
			if (!backendReady) return;
			await runMutation(
				"clinicApps:ensureApp",
				{
					slug: TENANT,
					name: "Test",
					kind: "clinic",
					defaultLocale: "ro",
					currency: "RON",
				},
				z.object({ created: z.boolean() }),
			);
			const person = (n: number) => ({
				legacyId: `therapists:${n}`,
				fingerprint: `p${n}`,
				slug: `t-${n}`,
				displayName: `Therapist ${n}`,
				active: true,
			});
			await upsert("importPeople:upsertPractitioners", [person(1), person(2)]);
			// 1 is the record with a phone; 2 and 3 are its duplicates (3 with another phone); 9 has no duplicate.
			const made = await upsert("importClients:upsertClients", [
				client(1, "0700 000 001"),
				client(2),
				client(3, "0700 000 003"),
				client(9, "0700 000 009"),
			]);
			for (const r of made) ids[r.legacyId] = r.id ?? "";
			const pack = (n: number, clientN: number) => ({
				legacyId: `client_subscriptions:${n}`,
				fingerprint: `k${n}`,
				clientLegacy: `clients:${clientN}`,
				sessionType: "ABA",
				totalSessions: 5,
				bonusSessions: 0,
				priceMinor: 1000,
				createdAt: 1,
			});
			await upsert("importMoney:upsertPackages", [
				pack(1, 1),
				pack(2, 2),
				pack(9, 9),
			]);
			await upsert("importMoney:upsertPayments", [
				{
					legacyId: "payments:2",
					fingerprint: "m2",
					clientLegacy: "clients:2",
					amountMinor: 500,
					at: 2,
				},
				{
					legacyId: "payments:9",
					fingerprint: "m9",
					clientLegacy: "clients:9",
					amountMinor: 700,
					at: 2,
				},
			]);
			await upsert("importVisits:upsertVisits", [
				visit(1, 1),
				visit(2, 2),
				visit(3, 2),
				visit(4, 3),
				visit(9, 9),
			]);
			const note = await callMutation("apiNotes:create", {
				tenant: TENANT,
				actor: { subject: "sub-test" },
				client: id("clients:2"),
				category: "general",
				text: "a note on the duplicate",
				pinned: false,
			});
			expect(note).toMatchObject({ ok: true });
		});

		afterAll(async () => {
			if (backendReady)
				await runMutation(
					"seed:dropFixture",
					{ tenant: TENANT },
					z.object({ deleted: z.number() }),
				);
		});

		it("refuses an unknown record, the same record twice and another app's record, writing nothing", async () => {
			const before = await counts();
			expect(await merge(id("clients:1"), "nope")).toEqual({
				ok: false,
				reason: "not_found",
			});
			expect(await merge("nope", id("clients:2"))).toEqual({
				ok: false,
				reason: "not_found",
			});
			expect(await merge(id("clients:1"), id("clients:1"))).toEqual({
				ok: false,
				reason: "same_client",
			});
			expect(
				await merge(id("clients:1"), id("clients:2"), `${TENANT}-other`),
			).toEqual({
				ok: false,
				reason: "not_found",
			});
			expect(await counts()).toEqual(before);
		});

		it("refuses to keep a record that is in the bin, writing nothing", async () => {
			const set = (action: string) =>
				runMutation(
					"clinicStanding:change",
					{
						tenant: TENANT,
						client: id("clients:9"),
						action,
						actor: "sub-test",
					},
					z.object({ ok: z.boolean() }),
				);
			await set("delete");
			const before = await counts();
			expect(await merge(id("clients:9"), id("clients:2"))).toEqual({
				ok: false,
				reason: "kept_deleted",
			});
			expect(await counts()).toEqual(before);
			await set("restore");
		});

		it("moves everything of a duplicate onto the kept record and loses nothing", async () => {
			const keptBefore = await holdings(id("clients:1"));
			const dupBefore = await holdings(id("clients:2"));
			const singleBefore = await holdings(id("clients:9"));
			expect(dupBefore).toMatchObject({
				visits: 2,
				packages: 1,
				payments: 1,
				clientNotes: 1,
				treating: 1,
			});
			const tablesBefore = await counts();

			const done = await merge(id("clients:1"), id("clients:2"));
			expect(done).toMatchObject({
				ok: true,
				moved: {
					visits: 2,
					packages: 1,
					payments: 1,
					clientNotes: 1,
					treating: 0,
				},
				// The duplicate's relation to therapist 1 is one the kept record already has: it stays with the duplicate.
				left: { treating: 1, customValues: 0 },
				filled: [],
				binned: true,
			});
			const keptAfter = await holdings(id("clients:1"));
			const dupAfter = await holdings(id("clients:2"));
			// Nothing lost: what the two held is now on the kept record, minus only the redundant relation left behind.
			expect(sum(keptAfter, dupAfter)).toEqual(sum(keptBefore, dupBefore));
			expect(dupAfter).toEqual({ ...zeroed(), treating: 1 });
			// No row of any clinic table was created or deleted, apart from the journal and the change feed.
			const tablesAfter = await counts();
			for (const [table, n] of Object.entries(tablesBefore)) {
				if (table === "auditEvents" || table === "changeLog") continue;
				expect([table, tablesAfter[table]]).toEqual([table, n]);
			}
			expect(await holdings(id("clients:9"))).toEqual(singleBefore);
			const standing = Object.fromEntries(
				(await census()).map((c) => [c.id, c.standing]),
			);
			expect(standing[id("clients:2")]).toBe("deleted");
			expect(standing[id("clients:1")]).toBe("current");
			expect(standing[id("clients:9")]).toBe("current");
		});

		it("moves a relation and a phone key the kept record lacks", async () => {
			const done = await merge(id("clients:1"), id("clients:3"));
			expect(done).toMatchObject({
				ok: true,
				moved: { visits: 1, treating: 1, clientKeys: 1 },
				left: { treating: 0 },
				binned: true,
			});
			expect(await holdings(id("clients:3"))).toEqual(zeroed());
		});

		it("a re-run changes nothing at all, the journal included", async () => {
			const before = await counts();
			const again = await merge(id("clients:1"), id("clients:2"));
			expect(again).toMatchObject({
				ok: true,
				moved: zeroed(),
				droppedKeys: 0,
				filled: [],
				binned: false,
			});
			expect(await merge(id("clients:1"), id("clients:3"))).toMatchObject({
				ok: true,
				moved: zeroed(),
			});
			expect(await counts()).toEqual(before);
		});

		it("the old-app sync sees the moved rows as unchanged and leaves them on the kept record", async () => {
			const again = await upsert("importVisits:upsertVisits", [
				visit(2, 2),
				visit(4, 3),
			]);
			expect(again.map((r) => r.outcome)).toEqual(["unchanged", "unchanged"]);
			expect((await holdings(id("clients:1"))).visits).toBe(4);
			expect((await holdings(id("clients:2"))).visits).toBe(0);
		});
	},
);

function zeroed(): HoldingsCount {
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
