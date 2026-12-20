import { z } from "zod/v4";

/**
 * Where a client heard of the clinic, and the promotional code they said on the phone: both on the client's card, both
 * optional (a client recorded before either existed has neither), both plain identity-level facts (no field group).
 * The channels are contract: the interface translates them, the service never does.
 */
export const HEARD_FROM = [
	"google",
	"facebook",
	"instagram",
	"tiktok",
	"youtube",
	/** A parent, a doctor, a school. */
	"referral",
	/** Came to the clinic before. */
	"returning",
	/** Anything else, said in `detail`. */
	"other",
] as const;
export const HeardFromChannel = z.enum(HEARD_FROM);
export type HeardFromChannelName = z.infer<typeof HeardFromChannel>;

/** How long the free line of "other" may be. */
export const HEARD_FROM_DETAIL_MAX = 120;
/** How long a promotional code may be. */
export const PROMO_CODE_MAX = 40;

/** The channel, and for `other` (and only for it) the client's own words. */
export const HeardFrom = z
	.object({
		channel: HeardFromChannel,
		detail: z.string().trim().min(1).max(HEARD_FROM_DETAIL_MAX).optional(),
	})
	.refine((h) => h.detail === undefined || h.channel === "other", {
		message: "a detail is said only for `other`",
		path: ["detail"],
	});

/** A promotional code as the client said it (`START20`, `PILOT`, `CREIER50` or any other): free text. */
export const PromoCode = z.string().trim().min(1).max(PROMO_CODE_MAX);

/** The most codes the table names; the rest still count in `total` (never in `withoutCode`). */
export const MAX_PROMO_CODES = 100;

/** A client without a channel recorded counts here in the sources table. */
export const UNKNOWN_SOURCE = "unknown";
/** The rows of the sources table, in order: every channel, then the unknown. */
export const CLIENT_SOURCES = [...HEARD_FROM, UNKNOWN_SOURCE] as const;

/**
 * The new clients of a window (`[from, to)`, by when each was added; deleted ones left out), by channel and by
 * promotional code. At most a year and a day; an empty or backwards window is refused (400 `invalid`).
 */
export const ClientSourcesQuery = z.object({
	from: z.coerce.number().int().nonnegative(),
	to: z.coerce.number().int().nonnegative(),
});
const Count = z.number().int().nonnegative();
export const ClientSourcesAnswer = z.object({
	/** Every client added in the window. */
	total: Count,
	/** Every channel in the contract's order, then `unknown`; a channel nobody named counts 0. */
	sources: z.array(z.object({ source: z.enum(CLIENT_SOURCES), clients: Count })),
	/** Each code said, upper-cased, most clients first (then by code); at most MAX_PROMO_CODES of them. */
	promoCodes: z.array(z.object({ code: z.string(), clients: Count })).max(MAX_PROMO_CODES),
	/** Clients added with no code. */
	withoutCode: Count,
});
