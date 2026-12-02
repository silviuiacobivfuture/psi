import type { ImportedOffer } from "@psi/cms-client";
import { z } from "zod";
import { contentHash } from "../review/hash";

/**
 * Whether the price-list import (offers.ts) may write an offering, decided from what it last
 * wrote. The import owns an offering only while it reads exactly as the import left it: a person
 * who changes its price, text or order, withdraws it or deletes it takes it over, and the import
 * never touches it again. Pure: the facts are read by the runner.
 */

/** What the import manages of an offering, the same shape from the file and from the CMS. */
export interface OfferSnapshot {
	kind: string | null;
	sortOrder: number | null;
	status: string | null;
	demo: boolean;
	title: { ro: string | null; en: string | null };
	priceNote: { ro: string | null; en: string | null };
	price: { mode: string | null; amount: number | null };
}

/** The offering as the import writes it: published, never a demo. */
export function wanted(o: ImportedOffer): OfferSnapshot {
	return {
		kind: o.kind,
		sortOrder: o.sortOrder,
		status: "published",
		demo: false,
		title: { ro: o.title.ro, en: o.title.en },
		priceNote: { ro: o.priceNote.ro, en: o.priceNote.en },
		price: { mode: o.price.mode, amount: o.price.amount },
	};
}

const Loc = z.object({ ro: z.string().nullish(), en: z.string().nullish() }).partial().nullish();
/** A Payload offering read with `locale: "all"`. */
export const StoredOffering = z.object({
	id: z.union([z.string(), z.number()]),
	kind: z.string().nullish(),
	sortOrder: z.number().nullish(),
	_status: z.string().nullish(),
	demo: z.boolean().nullish(),
	title: Loc,
	priceNote: Loc,
	price: z.object({ mode: z.string().nullish(), amount: z.number().nullish() }).partial().nullish(),
});
export type StoredOffering = z.infer<typeof StoredOffering>;

export function stored(d: StoredOffering): OfferSnapshot {
	return {
		kind: d.kind ?? null,
		sortOrder: d.sortOrder ?? null,
		status: d._status ?? null,
		demo: d.demo ?? false,
		title: { ro: d.title?.ro ?? null, en: d.title?.en ?? null },
		priceNote: { ro: d.priceNote?.ro ?? null, en: d.priceNote?.en ?? null },
		price: { mode: d.price?.mode ?? null, amount: d.price?.amount ?? null },
	};
}

export const snapshotHash = (s: OfferSnapshot): string => contentHash({ offer: s });

/** What the import recorded after its last write of one offering (payload-kv). */
export const OfferMarker = z.object({ hash: z.string().min(1) });
export type OfferMarker = z.infer<typeof OfferMarker>;

export type OfferDecision =
	| { action: "create" | "update" }
	| { action: "skip"; reason: "unchanged" | "edited" | "removed" };

export function decideOffer(
	want: OfferSnapshot,
	current: OfferSnapshot | null,
	marker: OfferMarker | null,
): OfferDecision {
	if (current === null)
		return marker === null ? { action: "create" } : { action: "skip", reason: "removed" };
	// One the import never wrote, or one somebody changed since: a person's.
	if (marker === null || snapshotHash(current) !== marker.hash)
		return { action: "skip", reason: "edited" };
	return snapshotHash(want) === marker.hash
		? { action: "skip", reason: "unchanged" }
		: { action: "update" };
}
