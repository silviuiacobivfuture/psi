import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { todayIso } from "../lib/dates";
import { type SdkConsole, type Session, startSdkConsole } from "./sdk-harness";

/**
 * „De unde ați aflat de noi?” over the REAL service (INBUNATATI-9): the console's forms through the SDK port to the
 * scheduling service and back. Proves the consumer's side of the contract: the fields travel both ways, the empty
 * choice clears them on the service, and the month's table is the service's own count.
 */
let k: SdkConsole;
let rita: Session;
let month: string;
const FORM = { "content-type": "application/x-www-form-urlencoded" };
const cell = (page: string, attr: string, value: string): string | undefined =>
	new RegExp(`${attr}="${value}"><th scope="row">[^<]*</th><td>(\\d+)</td>`).exec(page)?.[1];

beforeAll(async () => {
	k = await startSdkConsole();
	rita = await k.as("rita");
	month = todayIso(new Date(k.api.world.clock.now)).slice(0, 7);
});
afterAll(async () => {
	await k.close();
});

describe("where a client heard of us, over the real service", () => {
	it("a client added at the desk from TikTok with START20 is one new TikTok client in the month's table", async () => {
		const before = await (await rita.get(`/client-sources?month=${month}`)).text();
		const tiktok = Number(cell(before, "data-source", "tiktok") ?? "0");
		const made = await rita.post(
			"/clients",
			new URLSearchParams({
				name: "Client Test TikTok",
				phone: "0700 999 101",
				heardFrom: "tiktok",
				promoCode: "start20",
			}),
			FORM,
		);
		expect(made.status).toBe(200);
		const after = await (await rita.get(`/client-sources?month=${month}`)).text();
		expect(cell(after, "data-source", "tiktok")).toBe(String(tiktok + 1));
		expect(cell(after, "data-code", "START20")).toBe("1");
	});

	it("the edit sheet changes and then empties both on the service", async () => {
		const id = k.api.world.ids.c1;
		const edit = (values: Record<string, string>) =>
			rita.post(
				`/clients/${id}/edit`,
				new URLSearchParams({ id, name: "Client One", ...values }),
				FORM,
			);
		const read = async () =>
			(await k.api.world.call("olga", "GET", `/v1/apps/psizone/clients/${id}`)).json;
		expect(
			(await edit({ heardFrom: "other", heardFromDetail: "un afiș", promoCode: "pilot" })).status,
		).toBe(200);
		expect(await read()).toMatchObject({
			heardFrom: { channel: "other", detail: "un afiș" },
			promoCode: "PILOT",
		});
		expect((await edit({ heardFrom: "", promoCode: "" })).status).toBe(200);
		const cleared = await read();
		expect("heardFrom" in cleared).toBe(false);
		expect("promoCode" in cleared).toBe(false);
	});

	it("a therapist is refused the table by the console", async () => {
		const dora = await k.as("dora");
		expect((await dora.get(`/client-sources?month=${month}`)).status).toBe(403);
	});
});
