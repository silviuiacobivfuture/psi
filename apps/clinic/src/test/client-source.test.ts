import { afterEach, describe, expect, it } from "vitest";
import { type Console, MEMBER, startConsole } from "./harness";

/**
 * „De unde ați aflat de noi?” and the promotional code on the client's card (INBUNATATI-9), the console's side:
 *   - the new-client sheet asks both, the source required; the card shows them; the edit sheet changes and empties them;
 *   - the month's table counts the new client under its source and its code (the item's "done when");
 *   - the table and its link are the desk's and the management's only.
 */
const TODAY = "2026-12-19";
const MONTH = "2026-12";
let c: Console | undefined;
afterEach(async () => {
	await c?.close();
	c = undefined;
});

const as = async (role: string): Promise<Console> => {
	c = await startConsole(
		MEMBER,
		{ today: TODAY },
		{ [MEMBER.sub]: [{ app: "psizone", roles: [role] }] },
	);
	await c.signIn();
	return c;
};
const FORM = { "content-type": "application/x-www-form-urlencoded" };
const post = (at: Console, path: string, values: Record<string, string>): Promise<Response> =>
	at.post(path, new URLSearchParams(values), FORM);
const html = async (at: Console, path: string): Promise<string> =>
	await (await at.get(path)).text();
/** What the card's overview shows beside a label. */
const shown = (page: string, label: string): string | undefined =>
	new RegExp(
		`<span class="adm-muted">${label.replace(/[()?]/g, "\\$&")}</span><strong>([^<]*)</strong>`,
	).exec(page)?.[1];
/** The count in one row of the table (`data-source` or `data-code`). */
const cell = (page: string, attr: string, value: string): string | undefined =>
	new RegExp(`${attr}="${value}"><th scope="row">[^<]*</th><td>(\\d+)</td>`).exec(page)?.[1];

describe("the new-client sheet", () => {
	it("asks where they heard of us (required, every option) and the promotional code", async () => {
		const page = await html(await as("reception"), "/clients?new=1");
		expect(page).toContain("De unde ați aflat de noi?");
		expect(page).toMatch(
			/<select[^>]*required[^>]*name="heardFrom"|<select[^>]*name="heardFrom"[^>]*required/,
		);
		for (const label of [
			"Google",
			"Facebook",
			"Instagram",
			"TikTok",
			"YouTube",
			"Recomandare (părinte, medic, școală)",
			"A mai fost la noi",
			"Altceva",
		])
			expect(page, label).toContain(`>${label}</option>`);
		expect(page).toContain('name="heardFromDetail"');
		expect(page).toContain("Cod promoțional (spus la telefon)");
		expect(page).toContain('name="promoCode"');
	});

	it("is done when a new test client from TikTok with START20 shows as one new TikTok client in the month's table", async () => {
		const at = await as("reception");
		const res = await post(at, "/clients", {
			name: "Client Test TikTok",
			phone: "0700 999 001",
			heardFrom: "tiktok",
			promoCode: "start20",
		});
		expect(res.status).toBe(200);
		const [made] = await at.port.clients("psizone", "current", "Client Test TikTok");
		expect(made).toMatchObject({ heardFrom: { channel: "tiktok" }, promoCode: "START20" });
		const table = await html(at, `/client-sources?month=${MONTH}`);
		expect(cell(table, "data-source", "tiktok")).toBe("1");
		expect(cell(table, "data-source", "google")).toBe("0");
		expect(cell(table, "data-source", "total")).toBe("1");
		expect(cell(table, "data-code", "START20")).toBe("1");
		expect(cell(table, "data-code", "")).toBe("0");
		// The card says it too.
		const card = await html(at, `/clients/${made?.id}`);
		expect(shown(card, "De unde ați aflat de noi?")).toBe("TikTok");
		expect(shown(card, "Cod promoțional (spus la telefon)")).toBe("START20");
	});

	it.each([
		["no source", {}],
		["an unknown source", { heardFrom: "radio" }],
		["a code over 40 characters", { heardFrom: "google", promoCode: "C".repeat(41) }],
	])("refuses %s and adds nobody", async (_why, extra) => {
		const at = await as("reception");
		const before = (await at.port.clients("psizone", "current", "")).length;
		const res = await post(at, "/clients", { name: "Refuzat", phone: "0700 999 002", ...extra });
		expect(res.status).toBe(422);
		expect((await at.port.clients("psizone", "current", "")).length).toBe(before);
	});

	it("keeps the free line only for „Altceva”", async () => {
		const at = await as("reception");
		await post(at, "/clients", {
			name: "Client Afiș",
			phone: "0700 999 003",
			heardFrom: "other",
			heardFromDetail: "un afiș la grădiniță",
		});
		await post(at, "/clients", {
			name: "Client Google",
			phone: "0700 999 004",
			heardFrom: "google",
			heardFromDetail: "rămas în formular",
		});
		const [other] = await at.port.clients("psizone", "current", "Client Afiș");
		const [google] = await at.port.clients("psizone", "current", "Client Google");
		expect(other?.heardFrom).toEqual({ channel: "other", detail: "un afiș la grădiniță" });
		expect(google?.heardFrom).toEqual({ channel: "google" });
		expect(shown(await html(at, `/clients/${other?.id}`), "De unde ați aflat de noi?")).toBe(
			"Altceva: un afiș la grădiniță",
		);
	});
});

describe("the client's card and its edit sheet", () => {
	it("shows an empty source for a client recorded before, and the edit sheet offers it unrequired", async () => {
		const at = await as("reception");
		const page = await html(at, "/clients/c1?edit=1");
		expect(shown(page, "De unde ați aflat de noi?")).toBe("—");
		expect(shown(page, "Cod promoțional (spus la telefon)")).toBe("—");
		expect(page).toMatch(/<select[^>]*name="heardFrom"/);
		expect(page).not.toMatch(/<select[^>]*required[^>]*name="heardFrom"/);
		expect((await at.port.client("psizone", "c1"))?.heardFrom).toBeUndefined();
	});

	it("sets, keeps and empties the source and the code", async () => {
		const at = await as("reception");
		const edit = (values: Record<string, string>) =>
			post(at, "/clients/c1/edit", { id: "c1", name: "Ștefan Exemplu 01", ...values });
		expect((await edit({ heardFrom: "facebook", promoCode: "pilot" })).status).toBe(200);
		expect(await at.port.client("psizone", "c1")).toMatchObject({
			heardFrom: { channel: "facebook" },
			promoCode: "PILOT",
		});
		// A form without the fields leaves them alone.
		expect((await edit({})).status).toBe(200);
		expect(await at.port.client("psizone", "c1")).toMatchObject({
			heardFrom: { channel: "facebook" },
			promoCode: "PILOT",
		});
		expect((await edit({ heardFrom: "", promoCode: "" })).status).toBe(200);
		const after = await at.port.client("psizone", "c1");
		expect(after?.heardFrom).toBeUndefined();
		expect(after?.promoCode).toBeUndefined();
	});
});

describe("the month's table: the desk's and the management's", () => {
	it.each([
		"owner",
		"admin",
		"reception",
	])("%s opens it and finds its link on the clients page", async (role) => {
		const at = await as(role);
		const res = await at.get(`/client-sources?month=${MONTH}`);
		expect(res.status).toBe(200);
		expect(await res.text()).toContain("De unde vin clienții noi");
		expect(await html(at, "/clients")).toContain('href="/client-sources"');
	});

	it.each([
		"therapist",
		"coordinator",
		"accountant",
	])("%s is refused it and sees no link", async (role) => {
		const at = await as(role);
		const res = await at.get(`/client-sources?month=${MONTH}`);
		expect(res.status).toBe(403);
		if (role !== "accountant")
			expect(await html(at, "/clients")).not.toContain('href="/client-sources"');
	});

	it("says so when the month had no new client, and a garbled month falls back to this one", async () => {
		const at = await as("reception");
		expect(await html(at, "/client-sources?month=2026-01")).toContain("Niciun client nou în");
		const fallback = await html(at, "/client-sources?month=2026-13");
		expect(fallback).toContain(`value="${MONTH}"`);
	});

	it("does not count a client added in another month", async () => {
		const at = await as("reception");
		await post(at, "/clients", {
			name: "Client Decembrie",
			phone: "0700 999 005",
			heardFrom: "youtube",
		});
		expect(await html(at, "/client-sources?month=2026-11")).toContain("Niciun client nou în");
		expect(cell(await html(at, `/client-sources?month=${MONTH}`), "data-source", "youtube")).toBe(
			"1",
		);
	});
});
