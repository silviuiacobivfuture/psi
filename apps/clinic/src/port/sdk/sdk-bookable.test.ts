import { type RunningApi, startApi } from "@psi/scheduling-api/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bookablePeople } from "../../pages/editor-routes";
import { PortError } from "../port";
import { createSdkPort } from "./index";

/**
 * The service books practitioners only. Reception (a person with a column of their own) is refused as
 * `unknown_practitioner`: the adapter marks which people are bookable, and the appointment window offers only them.
 * Against the real service, because the fake never lists reception among its columns.
 */
let api: RunningApi;
beforeAll(async () => {
	api = await startApi();
});
afterAll(async () => {
	await api.close();
});
const port = () => createSdkPort({ baseUrl: api.url, bearer: () => api.tokenFor("olga") });

describe("only a practitioner's calendar takes an appointment", () => {
	it("the adapter marks reception as not bookable, and the window's calendars leave it out", async () => {
		const all = await port().columns("psizone");
		const mara = all.find((c) => c.name === "Mara Test");
		const dora = all.find((c) => c.name === "Dora Test");
		expect(mara?.bookable).toBe(false);
		expect(dora?.bookable).toBe(true);
		const offered = bookablePeople(all).map((c) => c.name);
		expect(offered).toContain("Dora Test");
		expect(offered).not.toContain("Mara Test");
		expect(bookablePeople(all).every((c) => c.kind === "person")).toBe(true);
	});

	it("the service refuses a booking in reception's calendar as unknown_practitioner, writing nothing", async () => {
		const p = port();
		const date = "2026-12-10";
		const cal = await p.calendar("psizone", date, date);
		const mara = cal.columns.find((c) => c.name === "Mara Test");
		const service = cal.services[0];
		if (mara === undefined || service === undefined) throw new Error("fixture");
		const before = await api.world.fingerprint();
		let refusal: unknown;
		try {
			await p.createAppointments("psizone", {
				date,
				startMin: 600,
				columnId: mara.id,
				clientId: api.world.ids.c1,
				serviceId: service.id,
				durationMin: 60,
				status: "confirmed",
				note: "",
				resourceIds: [],
				packageId: null,
				priceBani: 30000,
				remind: true,
				recurrence: null,
			});
		} catch (e) {
			refusal = e;
		}
		expect(refusal).toBeInstanceOf(PortError);
		expect(refusal instanceof PortError ? [refusal.code, refusal.reason] : []).toEqual([
			"invalid",
			"unknown_practitioner",
		]);
		expect(await api.world.fingerprint()).toBe(before);
	});
});
