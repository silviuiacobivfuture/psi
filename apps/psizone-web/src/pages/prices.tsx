import { Button, OfferingPrices } from "@psi/ui";
import type { JSX } from "hono/jsx/jsx-runtime";
import { prices } from "../cms";
import { at, base } from "../i18n";
import { pricesDoc } from "../own-docs";
import { m } from "../paraglide/messages.js";
import { OtherBlocks, Rest } from "../sections/blocks";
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
	const doc = pricesDoc(locale);
	const list = doc.block("lista-preturi");
	return (
		<PageShell
			{...props}
			path={PRICES_PATH}
			eyebrow={doc.eyebrow}
			title={doc.title}
			lead={doc.lead}
			seoTitle={doc.seoTitle}
			description={doc.seoDescription}
		>
			<section class="mx-auto max-w-4xl px-5 py-20" aria-labelledby="lista-preturi">
				<h2 id="lista-preturi" class="text-title text-ink">
					{list.heading}
				</h2>
				{items.length > 0 ? (
					<>
						<OfferingPrices class="mt-8" items={items} />
						{list.paras.map((p) => (
							<p class="mt-8 max-w-2xl text-body text-ink-muted">{p}</p>
						))}
					</>
				) : (
					<p class="mt-8 max-w-2xl text-body text-ink-muted">{m.prices_empty({}, o)}</p>
				)}
				<div class="mt-10">
					<Button size="lg" arrow href={`${base(locale)}/programare`}>
						{m.prices_book({}, o)}
					</Button>
				</div>
				<Rest bare block={list} shown={["heading", "paras"]} />
			</section>
			<OtherBlocks blocks={doc.others(["lista-preturi"])} />
			<Closing locale={locale} />
		</PageShell>
	);
}
