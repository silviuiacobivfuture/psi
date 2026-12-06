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

/**
 * The domains no mail is ever delivered to (RFC 2606 and RFC 6761): the special top-level names and the documentation
 * domains. The estate's test and anonymized data use them on purpose (`client1@exemplu.invalid`); a send there could only
 * bounce, and bounces count against the estate's sending reputation, so such an address is treated as none.
 */
const RESERVED_TLDS = ["invalid", "test", "example", "localhost"] as const;
const RESERVED_DOMAINS = ["example.com", "example.net", "example.org"] as const;

/** Whether mail to this address can be delivered at all (it names a domain that is not reserved). */
export function deliverableEmail(address: string): boolean {
	const at = address.lastIndexOf("@");
	if (at < 1 || at === address.length - 1) return false;
	const domain = address
		.slice(at + 1)
		.trim()
		.toLowerCase()
		.replace(/\.$/, "");
	const tld = domain.slice(domain.lastIndexOf(".") + 1);
	return (
		!(RESERVED_TLDS as readonly string[]).includes(tld) &&
		!RESERVED_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))
	);
}
