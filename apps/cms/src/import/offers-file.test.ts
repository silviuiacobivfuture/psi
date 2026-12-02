import { OffersImportFile, Price } from "@psi/cms-client";
import { describe, expect, it } from "vitest";
import { offeringReview } from "../collections/offerings";
import PSIZONE from "./offers/psizone.json";

/**
 * The committed price list (derive-offers' output) is what the CMS imports and publishes: it must
 * parse, every price must be one the collection accepts and the sites render, and nothing left out
 * may slip in.
 */
describe("offers/psizone.json", () => {
	const file = OffersImportFile.parse(PSIZONE);

	it("is Psizone's list, read from the psizone scheduling app", () => {
		expect(file.source).toBe("psizone");
		expect(file.offers.length).toBeGreaterThan(0);
		expect(file.offers.every((o) => o.brand === "psizone")).toBe(true);
	});

	it("every price parses as the sites' Price and passes the collection's publish check", () => {
		for (const o of file.offers) {
			const price = { ...o.price, currency: "RON" };
			expect(Price.safeParse(price).success).toBe(true);
			expect(offeringReview.missing({ price })).toEqual([]);
		}
	});

	it("every offer has its basis in the clinic's records and both languages", () => {
		for (const o of file.offers) {
			expect(o.basis).toMatch(/lei a session$/);
			expect(o.title.ro.length * o.title.en.length * o.priceNote.ro.length).toBeGreaterThan(0);
		}
	});

	it("nothing left out is published, and no slug is both", () => {
		const published = new Set(file.offers.map((o) => o.slug));
		expect(file.leftOut.filter((l) => published.has(l.slug))).toEqual([]);
	});

	it("orders are distinct, so the page lists them the same way every time", () => {
		const orders = file.offers.map((o) => o.sortOrder);
		expect(new Set(orders).size).toBe(orders.length);
	});
});
