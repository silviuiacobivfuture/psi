import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createAdminClient } from "@psi/scheduling/admin-client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import {
	applyPlan,
	buildPlan,
	convexMergeStore,
	type MergeStore,
} from "./apply";
import type { GroupPlan } from "./plan";

/**
 * The tool end to end on the local Convex (packages/scheduling README: local-backend.sh), with synthetic records:
 * the plan writes nothing, apply merges every pending record and loses nothing, the plan afterwards has nothing
 * left, a second apply writes nothing, a name with one record and a name not asked for are untouched, and a refusal
 * stops the run. Skipped, with a warning, when no backend is up.
 */
const DATA =
	process.env.PSI_CONVEX_DATA ??
	resolve(import.meta.dirname, "../../../.data/convex");
const URL =
	process.env.CONVEX_URL ??
	`http://127.0.0.1:${process.env.PSI_CONVEX_PORT ?? "3210"}`;
const KEY_FILE = join(DATA, "secrets/admin-key");
const ready = await fetch(`${URL}/version`, {
	signal: AbortSignal.timeout(2_000),
})
	.then((r) => r.ok && existsSync(KEY_FILE))
	.catch(() => false);
if (!ready)
	console.warn(
		"merge-clients apply.test: no local backend or admin key; see README",
	);

const APP = `test-mergetool-${Date.now().toString(36)}`;
const results = z.array(
	z.object({ legacyId: z.string(), id: z.string().optional() }),
);
const counts = z.record(z.string(), z.number());

describe.skipIf(!ready)("merge-clients on the local Convex", () => {
	const admin = ready
		? createAdminClient({
				url: URL,
				adminKey: readFileSync(KEY_FILE, "utf8").trim(),
			})
		: undefined;
	const need = () => {
		if (admin === undefined) throw new Error("no backend");
		return admin;
	};
	let store: MergeStore;
	const upsert = (fn: string, rows: Array<Record<string, unknown>>) =>
		need().mutation(fn, { tenant: APP, rows }, results);
	const tableCounts = () =>
		need().query("clinicInspect:counts", { tenant: APP }, counts);
	const client = (n: number, name: string, phone?: string) => ({
		legacyId: `clients:${n}`,
		fingerprint: `c${n}`,
		name,
		kind: "child",
		...(phone === undefined ? {} : { phone }),
		consent: { contact: false, reminders: false },
		status: "active",
		createdAt: n,
	});
	const visit = (n: number, clientN: number) => ({
		legacyId: `appointments:${n}`,
		fingerprint: `v${n}`,
		column: { kind: "practitioner", legacyId: "therapists:1" },
		clientLegacy: `clients:${clientN}`,
		durationMinutes: 50,
		sessionType: "ABA",
		status: "confirmed",
		attendance: "attended",
		reminderSent: false,
		clientConfirmed: false,
		createdBy: "legacy:test",
		createdAt: 1,
		start: Date.UTC(2025, 0, n, 9),
		end: Date.UTC(2025, 0, n, 10),
	});
	const visitsOf = async (plan: GroupPlan[], name: string) => {
		const g = plan.find((p) => p.name === name);
		return g?.kind === "merge" ? g.kept.holdings.visits : -1;
	};

	beforeAll(async () => {
		if (!ready) return;
		store = convexMergeStore(need());
		await need().mutation(
			"clinicApps:ensureApp",
			{
				slug: APP,
				name: "Test",
				kind: "clinic",
				defaultLocale: "ro",
				currency: "RON",
			},
			z.object({ created: z.boolean() }),
		);
		await upsert("importPeople:upsertPractitioners", [
			{
				legacyId: "therapists:1",
				fingerprint: "p",
				slug: "t-1",
				displayName: "T",
				active: true,
			},
		]);
		await upsert("importClients:upsertClients", [
			client(1, "RĂDUCANU KARIM", "0700 000 111"),
			client(2, "Raducanu Karim"),
			client(3, "KARIM RADUCANU"),
			client(4, "NIȚU IOANA"),
			client(5, "NITU IOANA"),
			client(6, "ONLY ONCE", "0700 000 666"),
			client(7, "NOT ASKED"),
			client(8, "NOT ASKED"),
		]);
		await upsert("importVisits:upsertVisits", [
			visit(1, 1),
			visit(2, 2),
			visit(3, 3),
			visit(4, 3),
			visit(5, 4),
			visit(6, 5),
			visit(7, 5),
			visit(8, 6),
		]);
	});

	afterAll(async () => {
		if (ready)
			await need().mutation(
				"seed:dropFixture",
				{ tenant: APP },
				z.object({ deleted: z.number() }),
			);
	});

	const ASKED = ["Răducanu Karim", "Nițu Ioana", "Only Once"];

	it("the plan keeps the right records and writes nothing", async () => {
		const before = await tableCounts();
		const plan = await buildPlan(store, APP, ASKED);
		expect(plan.map((g) => g.name)).toEqual(["NITU IOANA", "RĂDUCANU KARIM"]);
		const karim = plan.find((g) => g.name === "RĂDUCANU KARIM");
		expect(karim?.kind === "merge" && karim.kept.row.phoneTail).toBe("111");
		expect(karim?.kind === "merge" && karim.pending.length).toBe(2);
		// No phone on either Ioana: the one with more history (two visits) is kept.
		const ioana = plan.find((g) => g.name === "NITU IOANA");
		expect(ioana?.kind === "merge" && ioana.kept.holdings.visits).toBe(2);
		expect(await tableCounts()).toEqual(before);
	});

	it("apply merges every pending record, loses nothing, and leaves nothing to merge", async () => {
		const before = await tableCounts();
		const lines: string[] = [];
		const applied = await applyPlan(
			store,
			APP,
			await buildPlan(store, APP, ASKED),
			(l) => lines.push(l),
		);
		expect(applied.map((a) => a.merged.length)).toEqual([1, 2]);
		expect(lines).toHaveLength(3);
		const after = await buildPlan(store, APP, ASKED);
		expect(
			after.every((g) => g.kind === "merge" && g.pending.length === 0),
		).toBe(true);
		expect(await visitsOf(after, "RĂDUCANU KARIM")).toBe(4);
		expect(await visitsOf(after, "NITU IOANA")).toBe(3);
		const now = await tableCounts();
		expect(now.visits).toBe(before.visits);
		expect(now.clients).toBe(before.clients);
		// The names not asked for, and the name held once, are untouched.
		const census = await store.census(APP);
		const standing = (name: string) =>
			census.filter((c) => c.name === name).map((c) => c.standing);
		expect(standing("NOT ASKED")).toEqual(["current", "current"]);
		expect(standing("ONLY ONCE")).toEqual(["current"]);
	});

	it("a second apply writes nothing", async () => {
		const before = await tableCounts();
		expect(
			await applyPlan(store, APP, await buildPlan(store, APP, ASKED)),
		).toEqual([]);
		expect(await tableCounts()).toEqual(before);
	});

	it("a refusal stops the run before anything after it", async () => {
		const plan = await buildPlan(store, APP, ["Not Asked"]);
		const g = plan[0];
		if (g?.kind !== "merge") throw new Error("expected a merge");
		const forged: GroupPlan[] = [
			{ ...g, kept: { ...g.kept, row: { ...g.kept.row, id: "nope" } } },
			{ ...g, name: "after" },
		];
		const before = await tableCounts();
		await expect(applyPlan(store, APP, forged)).rejects.toThrow(
			/refused \(not_found\)/,
		);
		expect(await tableCounts()).toEqual(before);
	});
});
