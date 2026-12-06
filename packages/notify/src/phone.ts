/**
 * A phone number as Novu and WhatsApp want it: E.164 (`+40722123456`). The clinic writes numbers the Romanian way
 * (`0722 123 456`), so a national number (one leading 0) is Romanian; `00…` and `+…` are already international. Anything
 * that is not 8 to 15 digits after that is not a number to send to, and is left out rather than guessed at.
 */
export function e164Phone(raw: string): string | undefined {
	const trimmed = raw.trim();
	if (!/^[+(\d][\d\s()./-]*$/.test(trimmed)) return undefined;
	const digits = trimmed.replace(/\D+/g, "");
	const international = trimmed.startsWith("+")
		? digits
		: digits.startsWith("00")
			? digits.slice(2)
			: digits.startsWith("0")
				? `40${digits.slice(1)}`
				: undefined;
	if (international === undefined || international.startsWith("0")) return undefined;
	return international.length >= 8 && international.length <= 15 ? `+${international}` : undefined;
}
