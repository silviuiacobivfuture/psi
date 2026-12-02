import { BrandSchema, Localized, Slug } from "@psi/content";
import { z } from "zod";
import { OFFERING_KINDS } from "./offerings";

/**
 * The clinic's price list as derived from its scheduling catalogue (`derive-offers` in
 * tools/scheduling) and imported into the CMS's `offerings` (apps/cms, on boot). Only prices the
 * clinic's own records corroborate are in `offers`; every service left out is in `leftOut`, with
 * its reason, so nobody has to wonder where it went. Never hand-edited: re-run the tool.
 */
export const ImportedOffer = z.object({
	brand: BrandSchema,
	slug: Slug,
	kind: z.enum(OFFERING_KINDS),
	title: Localized,
	price: z.object({ mode: z.literal("fixed"), amount: z.number().positive().max(1_000_000) }),
	priceNote: Localized,
	sortOrder: z.number().int(),
	/** What in the clinic's records supports the price (counts and amounts only, never a person). */
	basis: z.string().min(1),
});
export type ImportedOffer = z.infer<typeof ImportedOffer>;

export const LEFT_OUT_REASONS = ["no_price", "not_ron", "uncorroborated"] as const;

export const LeftOutService = z.object({
	slug: Slug,
	title: Localized,
	reason: z.enum(LEFT_OUT_REASONS),
});
export type LeftOutService = z.infer<typeof LeftOutService>;

export const OffersImportFile = z
	.object({
		/** The scheduling app (tenant) the catalogue was read from. */
		source: z.string().min(1),
		derivedAt: z.string().datetime(),
		offers: z.array(ImportedOffer),
		leftOut: z.array(LeftOutService),
	})
	.superRefine((f, ctx) => {
		const seen = new Set<string>();
		for (const [i, o] of f.offers.entries()) {
			const key = `${o.brand}/${o.slug}`;
			if (seen.has(key))
				ctx.addIssue({
					code: z.ZodIssueCode.custom,
					path: ["offers", i, "slug"],
					message: "duplicate",
				});
			seen.add(key);
		}
	});
export type OffersImportFile = z.infer<typeof OffersImportFile>;
