import { Button, OfferingPrices } from "@psi/ui";
import type { JSX } from "hono/jsx/jsx-runtime";
import { prices } from "../cms";
import { at, base } from "../i18n";
import { m } from "../paraglide/messages.js";
import { Closing } from "../sections/closing";
import { PRICES_PATH } from "../sections/prices";
import { PageShell, type ShellProps } from "./shell";

type Props = Omit<ShellProps, "path">;

/**
 * `/servicii-si-preturi`: every service Psizone has published in the CMS ("Oferte și prețuri"),
 * with its price, read from memory on each request. The CMS's webhook refreshes that memory the
 * moment a price is published or changed (cms.ts), so the page shows it on the next load.
 */
export function PricesPage(props: Props): JSX.Element {
	const { locale } = props;
	const o = at(locale);
	const items = prices(locale);
	return (
		<PageShell
			{...props}
			path={PRICES_PATH}
			eyebrow={m.prices_overline({}, o)}
			title={m.prices_title({}, o)}
			lead={m.prices_lead({}, o)}
			description={m.prices_seo_description({}, o)}
		>
			<section class="mx-auto max-w-4xl px-5 py-20" aria-labelledby="lista-preturi">
				<h2 id="lista-preturi" class="text-title text-ink">
					{m.prices_list_title({}, o)}
				</h2>
				{items.length > 0 ? (
					<>
						<OfferingPrices class="mt-8" items={items} />
						<p class="mt-8 max-w-2xl text-body text-ink-muted">{m.prices_note({}, o)}</p>
					</>
				) : (
					<p class="mt-8 max-w-2xl text-body text-ink-muted">{m.prices_empty({}, o)}</p>
				)}
				<div class="mt-10">
					<Button size="lg" arrow href={`${base(locale)}/programare`}>
						{m.prices_book({}, o)}
					</Button>
				</div>
			</section>
			<Closing locale={locale} />
		</PageShell>
	);
}
