import type { Outbox } from "@psi/notify";
import { describe, expect, it } from "vitest";
import type { ContractSection } from "./env";

type Job = Parameters<Outbox["add"]>[0];

/** The notification layer's durable halves: the outbox of triggers and the record of used reminder links. */
export const notifyContract: ContractSection = (env) => {
	let n = 0;
	const tag = Date.now().toString(36);
	const job = (dueAt: number, extra: Partial<Job> = {}): Job => {
		n += 1;
		return {
			id: `job-${tag}-${n}`,
			idempotencyKey: `idem-${tag}-${n}`,
			app: "psizone",
			event: "request.new",
			body: {
				workflow: "request-new",
				to: { topicKey: "psizone:team" },
				payload: { requestId: `r${n}` },
			},
			attempts: 0,
			replays: 0,
			dueAt,
			...extra,
		};
	};
	const mine = async (now: number, ids: readonly string[]) =>
		(await env().notify.outbox.due(now, 200)).filter((j) => ids.includes(j.id));

	describe("notify outbox", () => {
		it("hands out due jobs oldest first, with their body intact, and keeps the future ones back", async () => {
			const { outbox } = env().notify;
			const base = Date.now() - 100_000;
			const [a, b, c, future] = [
				job(base + 30),
				job(base + 10),
				job(base + 20),
				job(Date.now() + 3_600_000),
			];
			for (const j of [a, b, c, future]) await outbox.add(j);
			const due = await mine(Date.now(), [a.id, b.id, c.id, future.id]);
			expect(due.map((j) => j.id)).toEqual([b.id, c.id, a.id]);
			expect(due[0]).toMatchObject({
				idempotencyKey: b.idempotencyKey,
				app: "psizone",
				event: "request.new",
				attempts: 0,
				replays: 0,
				body: b.body,
			});
			for (const j of [a, b, c, future]) await outbox.remove(j.id);
		});

		it("adding the same id twice keeps the first", async () => {
			const { outbox } = env().notify;
			const first = job(Date.now() - 1000);
			await outbox.add(first);
			await outbox.add({ ...first, attempts: 9, idempotencyKey: "other" });
			const [held] = await mine(Date.now(), [first.id]);
			expect(held).toMatchObject({ attempts: 0, idempotencyKey: first.idempotencyKey });
			await outbox.remove(first.id);
		});

		it("reschedules, so the job is not due until its new time, and removes; size follows", async () => {
			const { outbox } = env().notify;
			const before = await outbox.size();
			const j = job(Date.now() - 1000);
			await outbox.add(j);
			expect(await outbox.size()).toBe(before + 1);
			const later = Date.now() + 60_000;
			await outbox.reschedule(j.id, 3, later, 2);
			expect(await mine(Date.now(), [j.id])).toEqual([]);
			expect((await mine(later + 1, [j.id]))[0]).toMatchObject({
				attempts: 3,
				replays: 2,
				dueAt: later,
			});
			await outbox.remove(j.id);
			expect(await outbox.size()).toBe(before);
			// both are no-ops for a job that is gone
			await outbox.remove(j.id);
			await outbox.reschedule(j.id, 1, later, 0);
			expect(await mine(later + 1, [j.id])).toEqual([]);
		});
	});

	describe("notify outbox: claims (two replicas draining at once)", () => {
		// Far in the past, so no other test's job is due at these instants and a claim takes only these.
		const T0 = 1_000 + (Date.now() % 100_000) * 10;

		it("of many concurrent claims, each due job goes to exactly one claimer", async () => {
			const { outbox } = env().notify;
			const jobs = Array.from({ length: 5 }, (_, i) => job(T0 + i));
			for (const j of jobs) await outbox.add(j);
			const ids = jobs.map((j) => j.id);
			const claims = await Promise.all(
				Array.from({ length: 10 }, () => outbox.claim(T0 + 100, 200, 60_000)),
			);
			const got = claims.flat().filter((j) => ids.includes(j.id));
			expect(got.map((j) => j.id).sort()).toEqual([...ids].sort());
			expect(claims.filter((c) => c.some((j) => ids.includes(j.id))).length).toBeGreaterThan(0);
			for (const j of jobs) await outbox.remove(j.id);
		});

		it("a claimed job is not due again until its lease runs out, then comes back intact", async () => {
			const { outbox } = env().notify;
			const j = job(T0 + 200);
			await outbox.add(j);
			const [first] = (await outbox.claim(T0 + 300, 200, 60_000)).filter((x) => x.id === j.id);
			expect(first).toMatchObject({ id: j.id, body: j.body, attempts: 0, replays: 0 });
			expect((await outbox.claim(T0 + 300, 200, 60_000)).filter((x) => x.id === j.id)).toEqual([]);
			expect(await mine(T0 + 300, [j.id])).toEqual([]);
			const back = (await outbox.claim(T0 + 300 + 60_000, 200, 60_000)).filter(
				(x) => x.id === j.id,
			);
			expect(back).toHaveLength(1);
			await outbox.remove(j.id);
		});

		it("a job not yet due is not claimed, and a claim takes at most its limit, oldest first", async () => {
			const { outbox } = env().notify;
			const [a, b, c, future] = [job(T0 + 402), job(T0 + 400), job(T0 + 401), job(T0 + 10_000)];
			for (const j of [a, b, c, future]) await outbox.add(j);
			const ids = [a.id, b.id, c.id, future.id];
			const firstTwo = (await outbox.claim(T0 + 500, 2, 60_000)).filter((x) => ids.includes(x.id));
			expect(firstTwo.map((x) => x.id)).toEqual([b.id, c.id]);
			const rest = (await outbox.claim(T0 + 500, 200, 60_000)).filter((x) => ids.includes(x.id));
			expect(rest.map((x) => x.id)).toEqual([a.id]);
			for (const j of [a, b, c, future]) await outbox.remove(j.id);
		});
	});

	describe("used reminder links", () => {
		it("of many concurrent claims of one link exactly one wins", async () => {
			const { used } = env().notify;
			const id = `jti-${tag}-race`;
			const results = await Promise.all(
				Array.from({ length: 20 }, () => used.claim(id, Date.now() + 60_000)),
			);
			expect(results.filter(Boolean)).toHaveLength(1);
			await used.release(id);
		});

		it("a released link can be used again; another link is independent", async () => {
			const { used } = env().notify;
			const [a, b] = [`jti-${tag}-a`, `jti-${tag}-b`];
			expect(await used.claim(a, Date.now() + 60_000)).toBe(true);
			expect(await used.claim(a, Date.now() + 60_000)).toBe(false);
			expect(await used.claim(b, Date.now() + 60_000)).toBe(true);
			await used.release(a);
			expect(await used.claim(a, Date.now() + 60_000)).toBe(true);
			await used.release(a);
			await used.release(b);
		});
	});
};
