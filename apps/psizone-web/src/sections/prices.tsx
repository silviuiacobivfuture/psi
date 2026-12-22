import { Button, OfferingPrices } from "@psi/ui";
import type { JSX } from "hono/jsx/jsx-runtime";
import { prices } from "../cms";
import { at, base, type Locale } from "../i18n";
import type { PageDoc } from "../page-doc";
import { m } from "../paraglide/messages.js";
import { Rest } from "./blocks";
import { PRICES_PATH } from "./prices-path";

export { PRICES_PATH };

/**
 * The home's prices: what the CMS has published, and the way to the full page. Nothing at all
 * until a price is published, so the home never shows an empty list.
 */
export function PricesTeaser({
	locale,
	doc,
}: {
	locale: Locale;
	doc: PageDoc;
}): JSX.Element | null {
	const o = at(locale);
	const t = doc.block("preturi");
	const items = prices(locale);
	if (items.length === 0) return null;
	return (
		<section
			id="preturi"
			class="mx-auto max-w-6xl px-5 py-24 md:py-32"
			aria-labelledby="preturi-titlu"
		>
			<div class="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
				<div>
					<p class="text-overline uppercase text-ink-muted">{t.eyebrow}</p>
					<h2 id="preturi-titlu" class="display pz-rise mt-4 text-display-lg text-ink">
						{t.heading}
					</h2>
					<div class="mt-8">
						<Button variant="glass" arrow href={`${base(locale)}${PRICES_PATH}`}>
							{m.prices_all({}, o)}
						</Button>
					</div>
				</div>
				<OfferingPrices items={items} />
			</div>
			<Rest bare block={t} shown={["eyebrow", "heading"]} />
		</section>
	);
}
