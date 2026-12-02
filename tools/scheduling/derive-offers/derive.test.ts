import { OffersImportFile } from "@psi/cms-client";
import { describe, expect, it } from "vitest";
import {
	type CatalogService,
	corroboration,
	deriveOffers,
	nameWords,
	type PackageFact,
	serviceOf,
} from "./derive";

const svc = (slug: string, ro: string, priceCents?: number, currency = "RON"): CatalogService => ({
	slug,
	name: { ro, en: `${ro} (en)` },
	...(priceCents === undefined ? {} : { prices: { priceCents, currency } }),
});
const pkg = (name: string, sessions: number, priceCents: number): PackageFact => ({
	name,
	sessions,
	priceCents,
});

const CBT = svc("terapie-cognitiv-comportamentala", "Terapie cognitiv-comportamentală", 13_000);
const RACE = svc("race-me-up", "Race Me Up", 20_000);
const SENSORY = svc("terapie-integrare-senzoriala", "Terapie de integrare senzorială", 20_000);
const NFB = svc("neurofeedback", "Neurofeedback", 20_000);
const ALL = [CBT, RACE, SENSORY, NFB];
const NOW = new Date("2026-12-02T04:00:00Z");

describe("nameWords", () => {
	it.each([
		["Terapie cognitiv-comportamentală", ["terapie", "cognitiv", "comportamentala"]],
		["  RACE  me up ", ["race", "me", "up"]],
		["", []],
		["Ședință ÎȘȚ", ["sedinta", "ist"]],
	])("%j → %j", (name, words) => {
		expect(nameWords(name)).toEqual(words);
	});
});

describe("serviceOf: the one service a package's name stands for", () => {
	it("matches across accents, case and hyphens", () => {
		expect(serviceOf("Terapie cognitiv comportamentală", ALL)?.slug).toBe(CBT.slug);
	});
	it("matches a short name that begins the service's ('Race' → Race Me Up)", () => {
		expect(serviceOf("Race", ALL)?.slug).toBe(RACE.slug);
	});
	it("matches by slug words", () => {
		expect(serviceOf("race-me-up", ALL)?.slug).toBe(RACE.slug);
	});
	it("a name that fits two services stands for none", () => {
		expect(serviceOf("Terapie", ALL)).toBeNull();
	});
	it("a different name stands for none ('integrală' is not 'de integrare')", () => {
		expect(serviceOf("Terapie integrală senzorială", ALL)).toBeNull();
	});
	it("an empty name stands for none", () => {
		expect(serviceOf("", ALL)).toBeNull();
	});
	it("no services: none", () => {
		expect(serviceOf("Race", [])).toBeNull();
	});
});

describe("corroboration: a package sold at the price per paid session", () => {
	it("one matching package gives its basis", () => {
		expect(
			corroboration(CBT, 13_000, [pkg("Terapie cognitiv comportamentală", 8, 104_000)], ALL),
		).toBe("a package 1040 lei / 8 = 130 lei a session");
	});
	it("several of one shape are counted, shapes listed in order", () => {
		const packages = [
			pkg("Neurofeedback", 6, 120_000),
			pkg("Neurofeedback", 6, 120_000),
			pkg("Neurofeedback", 10, 200_000),
		];
		expect(corroboration(NFB, 20_000, packages, ALL)).toBe(
			"2 packages 1200 lei / 6, a package 2000 lei / 10 = 200 lei a session",
		);
	});
	it.each([
		["a different per-session price", pkg("Neurofeedback", 16, 200_000)],
		["a free package (price 0)", pkg("Neurofeedback", 6, 0)],
		["bonus sessions only (0 paid)", pkg("Neurofeedback", 0, 20_000)],
		["another service's package", pkg("Race", 6, 120_000)],
		["an ambiguous name", pkg("Terapie", 6, 120_000)],
	])("refuses %s", (_why, p) => {
		expect(corroboration(NFB, 20_000, [p], ALL)).toBeNull();
	});
	it("no packages: nothing", () => {
		expect(corroboration(NFB, 20_000, [], ALL)).toBeNull();
	});
});

describe("deriveOffers", () => {
	const packages = [
		pkg("Terapie cognitiv comportamentală", 8, 104_000),
		pkg("Race", 8, 160_000),
		pkg("Neurofeedback", 6, 120_000),
		pkg("Terapie integrală senzorială", 11, 0),
	];

	it("publishes each corroborated price, per session, in name order, and names every other service", () => {
		const f = deriveOffers({
			app: "psizone",
			brand: "psizone",
			services: [...ALL, svc("logopedie", "Logopedie"), svc("x-eur", "X eur", 5_000, "EUR")],
			packages,
			now: NOW,
		});
		expect(OffersImportFile.parse(f)).toEqual(f);
		expect(f.offers.map((o) => [o.slug, o.price.amount, o.sortOrder])).toEqual([
			["neurofeedback", 200, 10],
			["race-me-up", 200, 20],
			["terapie-cognitiv-comportamentala", 130, 30],
		]);
		expect(f.offers.every((o) => o.priceNote.ro === "pe ședință" && o.kind === "service")).toBe(
			true,
		);
		expect(f.offers.every((o) => o.brand === "psizone")).toBe(true);
		expect(f.leftOut).toEqual([
			{ slug: "logopedie", title: { ro: "Logopedie", en: "Logopedie (en)" }, reason: "no_price" },
			{
				slug: "terapie-integrare-senzoriala",
				title: SENSORY.name,
				reason: "uncorroborated",
			},
			{ slug: "x-eur", title: { ro: "X eur", en: "X eur (en)" }, reason: "not_ron" },
		]);
		expect(f.derivedAt).toBe(NOW.toISOString());
		expect(f.source).toBe("psizone");
	});

	it("a price of 0 is no price", () => {
		const f = deriveOffers({
			app: "psizone",
			brand: "psizone",
			services: [svc("neurofeedback", "Neurofeedback", 0)],
			packages,
			now: NOW,
		});
		expect(f.offers).toEqual([]);
		expect(f.leftOut.map((l) => l.reason)).toEqual(["no_price"]);
	});

	it("an empty catalogue gives an empty list", () => {
		const f = deriveOffers({ app: "psizone", brand: "psizone", services: [], packages, now: NOW });
		expect([f.offers, f.leftOut]).toEqual([[], []]);
	});

	it("never changes what it was given", () => {
		const services = [...ALL];
		const before = JSON.stringify([services, packages]);
		deriveOffers({ app: "psizone", brand: "psizone", services, packages, now: NOW });
		expect(JSON.stringify([services, packages])).toBe(before);
	});
});
