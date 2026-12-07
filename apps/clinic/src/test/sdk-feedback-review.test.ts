import { SESSION_FEEDBACK_KEY } from "@psi/scheduling/clinic";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type SdkConsole, type Session, startSdkConsole } from "./sdk-harness";

/**
 * The session feedback of INBUNATATI-4, over the real service, as each person meets it. The world's clock is in the
 * past of the console's, so its sessions are held ones:
 *
 *   a1    dora's session with c1 (Evaluare: no kind of its own)       dora writes an ABA feedback for it
 *   aN    dora's neurofeedback session with c1 (made here)             dora writes a neurofeedback feedback
 *   a2    elena's session with c2                                       nobody writes: "held without feedback"
 *
 * olga (owner) and cora (coordinator of dora and elena) open the coordinator's page; dora (therapist), rita (reception)
 * and ana (accountant) do not. Every refused save writes nothing.
 */
let k: SdkConsole;
let dora: Session;
let olga: Session;
let aN: string;
let day: string;

const A = "/v1/apps/psizone";
const HOUR = 3_600_000;
const urlencoded = { "content-type": "application/x-www-form-urlencoded" };
const ids = () => k.api.world.ids;
const text = async (r: Response | Promise<Response>): Promise<string> => (await r).text();
const feedbackCount = async (): Promise<number> => {
	const r = await k.api.world.call("olga", "GET", `${A}/clients/${ids().c1}/records`);
	const items = Array.isArray(r.json.items) ? r.json.items : [];
	return items.filter(
		(x: unknown) =>
			typeof x === "object" &&
			x !== null &&
			Object.getOwnPropertyDescriptor(x, "formId")?.value === SESSION_FEEDBACK_KEY,
	).length;
};
const save = (who: Session, fields: Record<string, string | string[]>, status = "final") => {
	const body = new URLSearchParams({ formKey: SESSION_FEEDBACK_KEY, status });
	for (const [k2, v] of Object.entries(fields))
		for (const one of Array.isArray(v) ? v : [v]) body.append(k2, one);
	return who.post(`/clients/${ids().c1}/records`, body, urlencoded);
};

/** Daniela's ABA test: mostly ticks, a line where one is needed. */
const ABA = {
	appointmentId: "",
	"f.arrival": "calm",
	"f.cooperation": "buna",
	"f.objectives.0.area": "comunicare",
	"f.objectives.0.objective": "cere apa cu cartonașul",
	"f.objectives.0.result": "cu_ajutor",
	"f.behaviours": "criza",
	"f.behaviour_note": "la schimbarea activității, 2 minute",
	"f.evolution": "regres",
	"f.evolution_note": "nu mai cere singur",
	"f.session_kind": "aba",
	"f.aba_target": "cerere cu PECS",
	"f.aba_success": "7",
	"f.aba_trials": "10",
	"f.aba_prompt": "gestual",
	"f.aba_pecs_phase": "2",
	"f.told_parent": "a lucrat bine, exersați acasă",
	"f.parent_important": "yes",
	"f.parent_important_note": "se mută la altă grădiniță",
	"f.program_change": "no",
	"f.coordinator_flag": "no",
	// Left from a part the therapist opened and left: never kept.
	"f.nf_frequency": "0,1 mHz",
};

beforeAll(async () => {
	k = await startSdkConsole();
	const service = k.api.world;
	// The app holds the session feedback as its builder keeps it (version 1, as on the clinic's app before this one).
	const form = await service.call("olga", "PUT", `${A}/builder/forms/${SESSION_FEEDBACK_KEY}`, {
		name: { ro: "Feedback ședință", en: "Session feedback" },
		body: { kind: "session_report", fields: ["feedback"] },
	});
	if (form.status >= 300) throw new Error(`the form: ${form.status}`);
	const made = await service.call("olga", "POST", `${A}/services`, {
		slug: "neurofeedback",
		name: { ro: "Neurofeedback", en: "Neurofeedback" },
		durationMinutes: 60,
		bufferMinutes: 0,
		modes: ["onsite"],
		practitionerIds: [ids().dora],
	});
	if (made.status >= 300) throw new Error(`service: ${made.status}`);
	const a1 = await service.call("olga", "GET", `${A}/appointments/${ids().a1}`);
	const start = Number(a1.json.start);
	const appt = await service.call("olga", "POST", `${A}/appointments`, {
		practitionerId: ids().dora,
		clientId: ids().c1,
		start: start + 3 * HOUR,
		end: start + 4 * HOUR,
		roomId: ids().room,
		serviceId: String(made.json.id),
	});
	if (appt.status >= 300) throw new Error(`appointment: ${appt.status}`);
	aN = String(appt.json.id);
	day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Bucharest" }).format(new Date(start));
	ABA.appointmentId = ids().a1;
	dora = await k.as("dora");
	olga = await k.as("olga");
});
afterAll(async () => {
	await k.close();
});

describe("the form a therapist fills", () => {
	it("opens with its three parts, ticks for the answers, and the lines hidden until needed", async () => {
		const page = await text(
			dora.get(`/clients/${ids().c1}/records/new?form=${SESSION_FEEDBACK_KEY}&appt=${ids().a1}`),
		);
		expect(page).toContain("data-session-feedback-form");
		for (const part of ["Despre ședință", "După tipul ședinței", "La final"])
			expect(page).toContain(part);
		expect(page).toMatch(/type="radio" name="f\.evolution" value="progres"[^>]*required/);
		expect(page).toMatch(/type="checkbox" name="f\.behaviours" value="nimic"/);
		expect(page).toMatch(/data-when="arrival:altceva"[^>]*hidden/);
		expect(page).toMatch(/data-when="session_kind:neurofeedback"[^>]*hidden/);
		expect(page).toMatch(/value="draft"[^>]*formnovalidate/);
		// Evaluare says no kind: nothing is picked for her.
		expect(page).not.toMatch(/name="f\.session_kind" value="[a-z]+" checked/);
	});

	it("opens a neurofeedback session with its part and the clinic's programs", async () => {
		const page = await text(
			dora.get(`/clients/${ids().c1}/records/new?form=${SESSION_FEEDBACK_KEY}&appt=${aN}`),
		);
		expect(page).toMatch(/name="f\.session_kind" value="neurofeedback" checked/);
		expect(page).not.toMatch(/data-when="session_kind:neurofeedback"[^>]*hidden/);
		for (const program of [
			"T4-P4",
			"T3-T4",
			"T4-FP2",
			"T4-F8",
			"T3-F1",
			"T3-F3",
			"Alfa-Theta",
			"Synchrony",
		])
			expect(page).toContain(program);
		expect(page).toContain(`&quot;${aN}&quot;:&quot;neurofeedback&quot;`);
	});

	it.each([
		["no evolution", { ...ABA, "f.evolution": "" }, "evolution"],
		["a behaviour with no line", { ...ABA, "f.behaviour_note": "" }, "behaviour_note"],
		["a regression with no line", { ...ABA, "f.evolution_note": "" }, "evolution_note"],
		["a „yes” with no line", { ...ABA, "f.parent_important_note": "" }, "parent_important_note"],
		["more successes than trials", { ...ABA, "f.aba_success": "12" }, "aba_success"],
	])("refuses to finalise with %s, marks it, and writes nothing", async (_why, fields, field) => {
		const before = await feedbackCount();
		const reply = await save(dora, fields);
		expect(reply.status).toBe(422);
		const page = await reply.text();
		expect(page).toContain("Mai lipsesc câteva răspunsuri");
		expect(page).toContain(`data-problem="${field}"`);
		expect(await feedbackCount()).toBe(before);
	});

	it("keeps a draft without what a final one needs", async () => {
		const before = await feedbackCount();
		const reply = await save(dora, { appointmentId: aN, "f.arrival": "obosit" }, "draft");
		expect(reply.status).toBe(200);
		expect(await feedbackCount()).toBe(before + 1);
	});

	it("saves the ABA feedback, keeping only the ABA part", async () => {
		const before = await feedbackCount();
		expect((await save(dora, ABA)).status).toBe(200);
		expect(await feedbackCount()).toBe(before + 1);
		const r = await k.api.world.call("olga", "GET", `${A}/clients/${ids().c1}/records`);
		const items = (Array.isArray(r.json.items) ? r.json.items : []) as Array<{
			appointmentId?: string;
			data?: Record<string, unknown>;
		}>;
		const mine = items.find((x) => x.appointmentId === ids().a1 && x.data?.session_kind === "aba");
		expect(mine?.data).toMatchObject({
			evolution: "regres",
			aba_success: 7,
			aba_trials: 10,
			parent_important: true,
			objectives: [
				{ area: "comunicare", objective: "cere apa cu cartonașul", result: "cu_ajutor" },
			],
		});
		expect(mine?.data?.nf_frequency).toBeUndefined();
	});

	it("saves the neurofeedback one", async () => {
		const reply = await save(dora, {
			appointmentId: aN,
			"f.arrival": "calm",
			"f.cooperation": "foarte_buna",
			"f.behaviours": "nimic",
			"f.evolution": "progres",
			"f.session_kind": "neurofeedback",
			"f.nf_programs": ["t4_p4", "alfa_theta"],
			"f.nf_frequency": "0,05 mHz",
			"f.nf_feedback": ["media_player", "inner_tube"],
			"f.nf_media": "desene cu animale",
			"f.nf_state": ["linistit"],
			"f.nf_between": "doarme mai bine",
			"f.program_change": "no",
		});
		expect(reply.status).toBe(200);
	});

	it("shows on the sheet what she wrote, with its flags, and offers to change it rather than write again", async () => {
		const sheet = await text(dora.get(`/calendar/appointment/${ids().a1}`));
		expect(sheet).toContain("data-feedback-summary");
		expect(sheet).toContain("cere apa cu cartonașul");
		expect(sheet).toContain("7 din 10");
		expect(sheet).toContain('data-flag="regress"');
		expect(sheet).toContain('data-flag="parent"');
		expect(sheet).toContain('data-action="session.feedback.edit"');
	});
});

describe("the coordinator's page", () => {
	it("shows the day's feedback, the flags on top, and the sessions held with none", async () => {
		const page = await text(olga.get(`/feedback?from=${day}`));
		expect(page).toContain("data-review");
		const flags = page.slice(page.indexOf("data-review-flags"), page.indexOf("data-review-list"));
		expect(flags).toContain('data-flag="regress"');
		expect(flags).toContain('data-flag="parent"');
		expect(flags).toContain("se mută la altă grădiniță");
		expect(flags).not.toContain('data-flag="risk"');
		const list = page.slice(page.indexOf("data-review-list"), page.indexOf("data-review-missing"));
		expect(list).toContain("T4-P4");
		expect(list).toContain("cere apa cu cartonașul");
		const missing = page.slice(page.indexOf("data-review-missing"));
		expect(missing).toContain(`data-missing="${ids().a2}"`);
		expect(missing).not.toContain(`data-missing="${ids().a1}"`);
		expect(missing).not.toContain(`data-missing="${aN}"`);
	});

	it("filters by therapist and by child", async () => {
		const elena = await text(olga.get(`/feedback?from=${day}&by=${ids().elena}`));
		expect(elena).not.toContain("cere apa cu cartonașul");
		expect(elena).toContain(`data-missing="${ids().a2}"`);
		const c1 = await text(olga.get(`/feedback?from=${day}&child=${ids().c1}`));
		expect(c1).toContain("cere apa cu cartonașul");
		expect(c1).not.toContain(`data-missing="${ids().a2}"`);
	});

	it("shows another day empty, and reads at most 31 days", async () => {
		const empty = await text(olga.get("/feedback?from=2020-01-01"));
		expect(empty).toContain("Niciun feedback în zilele alese.");
		const long = await text(olga.get("/feedback?from=2020-01-01&to=2020-06-01"));
		expect(long).toContain("cel mult 31 de zile");
		expect(long).toContain('value="2020-01-31"');
	});

	it("opens to the coordinator of the therapists, and is in her menu", async () => {
		const cora = await k.as("cora");
		const page = await cora.get(`/feedback?from=${day}`);
		expect(page.status).toBe(200);
		const body = await page.text();
		expect(body).toContain('href="/feedback"');
		// She may not read the team: the author is named by her session's calendar, never by the bare sign-in id.
		expect(body).toContain('data-record="');
		expect(body).not.toMatch(/<span class="adm-muted">dora(<| ·)/);
	});

	it.each([
		["a therapist", "dora"],
		["the reception", "rita"],
		["the accountant", "ana"],
	])("is refused to %s, and is not in her menu", async (_who, who) => {
		const s = await k.as(who);
		expect((await s.get(`/feedback?from=${day}`)).status).toBe(403);
		expect(await text(s.get("/more"))).not.toContain('href="/feedback"');
	});
});

describe("the history under „Fișe”", () => {
	it("lists the child's feedback by date and therapist, and filters it", async () => {
		const all = await text(dora.get(`/clients/${ids().c1}/records`));
		expect(all).toContain("data-feedback-history");
		expect(all).toContain("cere apa cu cartonașul");
		const none = await text(dora.get(`/clients/${ids().c1}/records?fb_by=someone-else`));
		expect(none).toContain("Niciun feedback pentru ce ai ales.");
		const later = await text(dora.get(`/clients/${ids().c1}/records?fb_from=2099-01-01`));
		expect(later).toContain("Niciun feedback pentru ce ai ales.");
		const that = await text(dora.get(`/clients/${ids().c1}/records?fb_from=${day}&fb_to=${day}`));
		expect(that).toContain("cere apa cu cartonașul");
	});

	it("opens a colleague's feedback to read, never to change", async () => {
		const r = await k.api.world.call("olga", "GET", `${A}/clients/${ids().c1}/records`);
		const items = (Array.isArray(r.json.items) ? r.json.items : []) as Array<{
			id: string;
			formId: string;
		}>;
		const one = items.find((x) => x.formId === SESSION_FEEDBACK_KEY);
		if (one === undefined) throw new Error("no feedback");
		const cora = await k.as("cora");
		const page = await text(cora.get(`/clients/${ids().c1}/records/${one.id}`));
		expect(page).toContain("data-feedback-reading");
		expect(page).toContain("Doar ea îl poate modifica.");
		expect(page).not.toContain('data-action="record.save"');
	});
});
