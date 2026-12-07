import type { ImportedOffer } from "@psi/cms-client";
import { describe, expect, it } from "vitest";
import {
	decideOffer,
	type OfferSnapshot,
	StoredOffering,
	snapshotHash,
	stored,
	wanted,
} from "./offers-decide";

const offer: ImportedOffer = {
	brand: "psizone",
	slug: "logopedie",
	kind: "service",
	title: { ro: "Logopedie", en: "Speech therapy" },
	price: { mode: "fixed", amount: 130 },
	priceNote: { ro: "pe ședință", en: "per session" },
	sortOrder: 10,
	basis: "a package 1040 lei / 8 = 130 lei a session",
};

/** The same offering as Payload returns it (`locale: "all"`), as the import left it. */
const payloadDoc = (patch: Record<string, unknown> = {}) =>
	StoredOffering.parse({
		id: 12,
		kind: "service",
		sortOrder: 10,
		_status: "published",
		demo: false,
		title: { ro: "Logopedie", en: "Speech therapy" },
		priceNote: { ro: "pe ședință", en: "per session" },
		price: { mode: "fixed", amount: 130, currency: "RON", from: null, to: null },
		brand: "psizone",
		slug: "logopedie",
		...patch,
	});

const asLeft = stored(payloadDoc());
const marker = { hash: snapshotHash(asLeft) };

describe("the snapshot is the same from the file and from the CMS", () => {
	it("an offering the import wrote reads back equal to what it wanted", () => {
		expect(snapshotHash(asLeft)).toBe(snapshotHash(wanted(offer)));
	});
	it("the basis (a note for people) is not part of what is compared", () => {
		expect(snapshotHash(wanted({ ...offer, basis: "other" }))).toBe(snapshotHash(wanted(offer)));
	});
});

describe("decideOffer", () => {
	it("creates one the CMS does not have and the import never wrote", () => {
		expect(decideOffer(wanted(offer), null, null)).toEqual({ action: "create" });
	});

	it("never re-creates one a person deleted", () => {
		expect(decideOffer(wanted(offer), null, marker)).toEqual({ action: "skip", reason: "removed" });
	});

	it("leaves alone one the import never wrote (a person made it)", () => {
		expect(decideOffer(wanted(offer), asLeft, null)).toEqual({ action: "skip", reason: "edited" });
	});

	it("does nothing when the list did not change", () => {
		expect(decideOffer(wanted(offer), asLeft, marker)).toEqual({
			action: "skip",
			reason: "unchanged",
		});
	});

	it("updates when the list changed and nobody touched the offering", () => {
		const next = wanted({ ...offer, price: { mode: "fixed", amount: 150 } });
		expect(decideOffer(next, asLeft, marker)).toEqual({ action: "update" });
	});

	const changes: ReadonlyArray<[string, Record<string, unknown>]> = [
		["its price", { price: { mode: "fixed", amount: 140 } }],
		["its price mode", { price: { mode: "on_request" } }],
		["its Romanian title", { title: { ro: "Logopedie copii", en: "Speech therapy" } }],
		["its English note", { priceNote: { ro: "pe ședință", en: "a session" } }],
		["its order", { sortOrder: 5 }],
		["its status (withdrawn)", { _status: "draft" }],
		["its demo flag", { demo: true }],
		["its kind", { kind: "programme" }],
	];
	it.each(
		changes,
	)("a person who changed %s takes it over, even when the list changed too", (_w, patch) => {
		const now = stored(payloadDoc(patch));
		expect(decideOffer(wanted(offer), now, marker)).toEqual({ action: "skip", reason: "edited" });
		const next = wanted({ ...offer, price: { mode: "fixed", amount: 150 } });
		expect(decideOffer(next, now, marker)).toEqual({ action: "skip", reason: "edited" });
	});

	it("a change put back as it was gives the offering back to the import", () => {
		const back: OfferSnapshot = stored(payloadDoc({ price: { mode: "fixed", amount: 130 } }));
		expect(decideOffer(wanted(offer), back, marker)).toEqual({
			action: "skip",
			reason: "unchanged",
		});
	});

	it("unicode text compares exactly", () => {
		const ro = wanted({ ...offer, title: { ro: "Terapie de integrare senzorială", en: "x" } });
		const decomposed = wanted({
			...offer,
			title: { ro: "Terapie de integrare senzorială".normalize("NFD"), en: "x" },
		});
		expect(snapshotHash(ro)).not.toBe(snapshotHash(decomposed));
	});
});
