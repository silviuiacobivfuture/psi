import { HEARD_FROM, type HeardFromChannelName } from "@psi/scheduling-sdk/contract";
import type { HeardFrom } from "../port/schema";

/** A channel as a form sends it: one of the contract's, or empty (none chosen). */
export function channelOf(raw: string): HeardFromChannelName | null {
	return HEARD_FROM.find((c) => c === raw) ?? null;
}

/**
 * Where the client heard of the clinic and the code they said, from the three lines of a form: the free line is kept
 * only for "something else" (and only when written), the code upper-cased, a blank code none.
 */
export function sourceOf(
	channel: HeardFromChannelName,
	detail: string,
	promo: string,
): { heardFrom: HeardFrom; promoCode?: string } {
	const said = detail.trim();
	const code = promo.trim().toUpperCase();
	return {
		heardFrom: channel === "other" && said !== "" ? { channel, detail: said } : { channel },
		...(code === "" ? {} : { promoCode: code }),
	};
}
