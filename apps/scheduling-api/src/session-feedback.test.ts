import { SESSION_FEEDBACK_KEY } from "@psi/scheduling/clinic";
import { beforeAll, describe, expect, it } from "vitest";
import { createWorld, ok, type Populated } from "./testing/populate";
import { NOW } from "./testing/world";

/**
 * The session feedback: a therapist writes it for a session SHE held, of that session's client, and it is hers to
 * change. Another therapist of the same client reads it and never rewrites it; whoever holds the custom reports for
 * the whole app (the owner) writes and corrects any. Every refusal is its own case and writes nothing.
 *
 *   dora   therapist, treats c1, holds a1 (c1)          writes for a1
 *   elena  therapist, treats c2 and (here) c1, holds a2 (c2) and aE (c1)
 *   olga   owner: report_custom_* on the whole app
 */
const A = "/v1/apps/psizone";
const HOUR = 3_600_000;

describe("the session feedback", () => {
	let w: Populated;
	let aE: string;
	const count = async (): Promise<number> =>
		(await w.store.c.records.list("psizone", { eq: { clientId: w.ids.c1 } })).filter(
			(r) => r.formId === SESSION_FEEDBACK_KEY,
		).length;
	const write = (who: string, appointmentId: string | undefined, text = "synthetic-feedback") =>
		w.call(who, "POST", `${A}/clients/${w.ids.c1}/records`, {
			formId: SESSION_FEEDBACK_KEY,
			...(appointmentId === undefined ? {} : { appointmentId }),
			data: { feedback: text },
		});

	beforeAll(async () => {
		w = await createWorld();
		ok(
			await w.call("olga", "PUT", `${A}/builder/forms/${SESSION_FEEDBACK_KEY}`, {
				name: { ro: "Feedback ședință", en: "Session feedback" },
				body: { kind: "session_report", fields: ["feedback"] },
			}),
			"form",
		);
		// Elena treats c1 too, and holds a session of c1 herself.
		ok(
			await w.call("olga", "PUT", `${A}/clients/${w.ids.c1}/treating`, {
				treating: [w.ids.dora, w.ids.elena],
				reason: "both see this client",
			}),
			"treating",
		);
		aE = String(
			ok(
				await w.call("olga", "POST", `${A}/appointments`, {
					practitionerId: w.ids.elena,
					clientId: w.ids.c1,
					start: NOW + 48 * HOUR,
					end: NOW + 49 * HOUR,
					roomId: w.ids.room,
					serviceId: w.ids.service,
				}),
				"appointment",
			).id,
		);
	});

	it("is written by the therapist who held the session, at that session", async () => {
		const before = await count();
		const made = ok(await write("dora", w.ids.a1), "feedback");
		expect(made.appointmentId).toBe(w.ids.a1);
		expect(made.authorSubject).toBe("dora");
		expect(await count()).toBe(before + 1);
	});

	it.each([
		["without a session", () => undefined, 400],
		["for a session of another client", () => w.ids.a2, 400],
		["for a session that does not exist", () => "zz-none", 404],
		["for a session another therapist held", () => aE, 403],
	])("is refused %s, and nothing is written", async (_why, appt, status) => {
		const before = await count();
		expect((await write("dora", appt())).status).toBe(status);
		expect(await count()).toBe(before);
	});

	it("is written by the owner for any session (the custom reports held app-wide)", async () => {
		const before = await count();
		ok(await write("olga", aE), "owner's feedback");
		expect(await count()).toBe(before + 1);
	});

	it("is read by another therapist of the client, changed by its author, and never by her", async () => {
		const id = String(ok(await write("dora", w.ids.a1, "first"), "feedback").id);
		const read = ok(await w.call("elena", "GET", `${A}/records/${id}`), "read");
		expect(read.data).toEqual({ feedback: "first" });

		const refused = await w.call("elena", "PATCH", `${A}/records/${id}`, {
			data: { feedback: "rewritten" },
		});
		expect(refused.status).toBe(403);
		expect(ok(await w.call("dora", "GET", `${A}/records/${id}`), "after").data).toEqual({
			feedback: "first",
		});

		ok(
			await w.call("dora", "PATCH", `${A}/records/${id}`, {
				data: { feedback: "second" },
			}),
			"author",
		);
		expect(ok(await w.call("elena", "GET", `${A}/records/${id}`), "after").data).toEqual({
			feedback: "second",
		});
		ok(
			await w.call("olga", "PATCH", `${A}/records/${id}`, {
				data: { feedback: "corrected" },
			}),
			"owner",
		);
	});

	it("leaves every other form as it was: a therapist's report needs no session", async () => {
		ok(
			await w.call("dora", "POST", `${A}/clients/${w.ids.c1}/records`, {
				formId: w.ids.form,
				data: { summary: "synthetic-report" },
			}),
			"report",
		);
	});

	describe("the records of a day's sessions (the coordinator's page)", () => {
		const of = (who: string, appointments: string, form?: string) =>
			w.call(
				who,
				"GET",
				`${A}/records-of-appointments?appointments=${appointments}${form === undefined ? "" : `&form=${form}`}`,
			);
		const reads = async (): Promise<number> =>
			(await w.store.c.audit.list("psizone")).filter((e) => e.action === "clinical.read").length;
		const items = (reply: { json: Record<string, unknown> }): Array<Record<string, unknown>> => {
			const list = reply.json.items;
			if (!Array.isArray(list)) throw new Error("no items");
			return list.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null);
		};

		it("answers the owner every feedback of the sessions named, opened, each read audited", async () => {
			const before = await reads();
			const reply = await of("olga", `${w.ids.a1},${aE},${w.ids.a2}`, SESSION_FEEDBACK_KEY);
			expect(reply.status).toBe(200);
			const got = items(reply);
			expect(got.length).toBeGreaterThan(0);
			for (const r of got) {
				expect(r.formId).toBe(SESSION_FEEDBACK_KEY);
				expect([w.ids.a1, aE]).toContain(r.appointmentId);
				expect(r.data).toBeDefined();
			}
			expect(got.map((r) => r.appointmentId)).toContain(aE);
			expect(await reads()).toBe(before + got.length);
		});

		it("narrows to one session, and answers none for a session nobody wrote for", async () => {
			const one = items(await of("olga", w.ids.a1, SESSION_FEEDBACK_KEY));
			expect(one.every((r) => r.appointmentId === w.ids.a1)).toBe(true);
			expect(items(await of("olga", w.ids.a2, SESSION_FEEDBACK_KEY))).toEqual([]);
			expect(items(await of("olga", "zz-none", SESSION_FEEDBACK_KEY))).toEqual([]);
		});

		it("answers a coordinator the feedback of the therapists she coordinates", async () => {
			const got = items(await of("cora", `${w.ids.a1},${aE}`, SESSION_FEEDBACK_KEY));
			expect(got.map((r) => r.appointmentId)).toEqual(expect.arrayContaining([w.ids.a1, aE]));
		});

		it("answers a therapist only what she may read: the sessions of the clients she treats", async () => {
			const dora = items(await of("dora", `${w.ids.a1},${aE}`, SESSION_FEEDBACK_KEY));
			expect(dora.length).toBeGreaterThan(0);
			for (const r of dora) expect(r.clientId).toBe(w.ids.c1);
		});

		it("leaves out the other forms when one is named, and keeps them when none is", async () => {
			const fresh = String(
				ok(
					await w.call("olga", "POST", `${A}/clients/${w.ids.c1}/records`, {
						formId: w.ids.form,
						appointmentId: w.ids.a1,
						data: { summary: "synthetic-report" },
					}),
					"report at a1",
				).id,
			);
			expect(
				items(await of("olga", w.ids.a1, SESSION_FEEDBACK_KEY)).map((r) => r.id),
			).not.toContain(fresh);
			expect(items(await of("olga", w.ids.a1)).map((r) => r.id)).toContain(fresh);
		});

		it.each([
			["the reception (no report may be read)", "rita"],
			["the accountant", "ana"],
			["a volunteer", "vera"],
		])("is refused to %s, and nothing is read or written", async (_who, who) => {
			const before = await w.fingerprint();
			const reply = await of(who, `${w.ids.a1},${aE}`, SESSION_FEEDBACK_KEY);
			expect(reply.status).toBe(403);
			expect(JSON.stringify(reply.json)).not.toContain("synthetic");
			expect(await w.fingerprint()).toBe(before);
		});

		it.each([
			["no session named", ""],
			["more than a hundred sessions", Array.from({ length: 101 }, (_v, i) => `a${i}x`).join(",")],
			["a malformed id", "not an id!"],
		])("is refused for %s, and nothing is read or written", async (_why, list) => {
			const before = await w.fingerprint();
			expect((await of("olga", list, SESSION_FEEDBACK_KEY)).status).toBe(400);
			expect(await w.fingerprint()).toBe(before);
		});
	});
});
