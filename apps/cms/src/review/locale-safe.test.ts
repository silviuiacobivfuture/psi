import type { PayloadRequest } from "payload";
import { describe, expect, it } from "vitest";
import { keepingLocale } from "./locale-safe";

/** A Local API call inside a save never moves that save to another locale. */
describe("keepingLocale", () => {
	it("restores the locale a nested call changed, and returns its answer", async () => {
		const req: Pick<PayloadRequest, "locale" | "fallbackLocale"> = {
			locale: "ro",
			fallbackLocale: false,
		};
		const out = await keepingLocale(req, async () => {
			req.locale = "en";
			return 7;
		});
		expect(out).toBe(7);
		expect(req.locale).toBe("ro");
		expect(req.fallbackLocale).toBe(false);
	});

	it("restores it when the nested call throws, and lets the error through", async () => {
		const req: Pick<PayloadRequest, "locale" | "fallbackLocale"> = {
			locale: "ro",
			fallbackLocale: false,
		};
		await expect(
			keepingLocale(req, async () => {
				req.locale = "all";
				throw new Error("refused");
			}),
		).rejects.toThrow("refused");
		expect(req.locale).toBe("ro");
	});
});
