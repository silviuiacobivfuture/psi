import { SESSION_FEEDBACK_KEY } from "@psi/scheduling/clinic";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type SdkConsole, type Session, startSdkConsole } from "./sdk-harness";

/**
 * A session's sheet and its feedback, over the real service. dora is a therapist: no packages, no money; she holds a1
 * (client c1). olga is the owner. The sheet opens for dora without the money she may not read, offers her the feedback
 * of her own session, and shows what she wrote; the record form offers only her sessions and no "no session".
 */
let k: SdkConsole;
let dora: Session;
let olga: Session;

const urlencoded = { "content-type": "application/x-www-form-urlencoded" };
const sheet = async (s: Session, id: string): Promise<string> =>
	(await s.get(`/calendar/appointment/${id}`)).text();

beforeAll(async () => {
	k = await startSdkConsole();
	const reply = await k.api.world.call(
		"olga",
		"PUT",
		`/v1/apps/psizone/builder/forms/${SESSION_FEEDBACK_KEY}`,
		{
			name: { ro: "Feedback ședință", en: "Session feedback" },
			body: { kind: "session_report", fields: ["feedback"] },
		},
	);
	if (reply.status >= 300) throw new Error(`the form: ${reply.status}`);
	dora = await k.as("dora");
	olga = await k.as("olga");
});
afterAll(async () => {
	await k.close();
});

describe("a session's sheet for a therapist", () => {
	it("opens without the money, and offers the feedback of her own session", async () => {
		const body = await sheet(dora, k.api.world.ids.a1);
		expect(body).toContain(`data-appt="${k.api.world.ids.a1}"`);
		expect(body).not.toContain("<dt>Bani</dt>");
		expect(body).toContain("data-session-feedback");
		expect(body).toContain("Nu s-a scris încă feedback pentru această ședință.");
		expect(body).toContain(
			`/clients/${k.api.world.ids.c1}/records/new?form=${SESSION_FEEDBACK_KEY}&amp;appt=${k.api.world.ids.a1}`,
		);
	});

	it("the feedback form offers only her sessions, and never no session", async () => {
		const page = await (
			await dora.get(
				`/clients/${k.api.world.ids.c1}/records/new?form=${SESSION_FEEDBACK_KEY}&appt=${k.api.world.ids.a1}`,
			)
		).text();
		expect(page).toContain(`value="${k.api.world.ids.a1}" selected`);
		expect(page).toMatch(/name="appointmentId"[^>]*required/);
		const sessions = page.slice(page.indexOf('name="appointmentId"'));
		expect(sessions.slice(0, sessions.indexOf("</select>"))).not.toContain('<option value="">');
	});

	it("saves her feedback, and the sheet shows it with who wrote it", async () => {
		const saved = await dora.post(
			`/clients/${k.api.world.ids.c1}/records`,
			new URLSearchParams({
				formKey: SESSION_FEEDBACK_KEY,
				appointmentId: k.api.world.ids.a1,
				"f.feedback": "A lucrat atent; continuăm cu exercițiile.",
				// The one answer every final feedback gives (its version 2).
				"f.evolution": "progres",
				status: "final",
			}),
			urlencoded,
		);
		// The browser follows the redirect to the client's records (and the record is read back below).
		expect(saved.status).toBe(200);
		const body = await sheet(dora, k.api.world.ids.a1);
		expect(body).toContain("A lucrat atent; continuăm cu exercițiile.");
		expect(body).toContain("data-feedback=");
		expect(body).not.toContain("Nu s-a scris încă feedback");
		// And in the client's file.
		const file = await (await dora.get(`/clients/${k.api.world.ids.c1}/records`)).text();
		expect(file).toContain("Feedback ședință");
	});
});

describe("a session's sheet for the owner", () => {
	it("shows the money, the feedback written, and the way to write it", async () => {
		const body = await sheet(olga, k.api.world.ids.a1);
		expect(body).toContain("<dt>Bani</dt>");
		expect(body).toContain("A lucrat atent; continuăm cu exercițiile.");
		expect(body).toContain('data-session-feedback-link="write"');
	});
});
