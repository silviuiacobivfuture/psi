import { faqPageJsonLd, OfferingPrices } from "@psi/ui";
import type { JSX } from "hono/jsx/jsx-runtime";
import { prices } from "../cms";
import { faqEntries } from "../faq-doc";
import { at, base } from "../i18n";
import { visitDoc } from "../own-docs";
import { pairOf } from "../page-doc";
import { m } from "../paraglide/messages.js";
import { OtherBlocks, Rest } from "../sections/blocks";
import { Closing } from "../sections/closing";
import { FaqList } from "../sections/faq-list";
import { PageShell, type ShellProps } from "./shell";

type Props = Omit<ShellProps, "path">;

/** `/prima-vizita`: what happens from the first call to the re-evaluation. */
export function FirstVisitPage(props: Props): JSX.Element {
	const { locale } = props;
	const o = at(locale);
	const b = base(locale);
	const doc = visitDoc(locale);
	const steps = doc.block("pasi");
	return (
		<PageShell
			{...props}
			path="/prima-vizita"
			eyebrow={doc.eyebrow}
			title={doc.title}
			lead={doc.lead}
			seoTitle={doc.seoTitle}
			description={doc.seoDescription}
		>
			<section class="mx-auto grid max-w-6xl gap-14 px-5 py-20 lg:grid-cols-[1.3fr_1fr]">
				<ol class="space-y-10">
					{steps.list.map(pairOf).map((s, i) => (
						<li class="pz-rise grid grid-cols-[3.5rem_1fr] gap-4">
							<span class="font-mono text-body-sm text-glow-1">
								{String(i + 1).padStart(2, "0")}
							</span>
							<div>
								<h2 class="text-title text-ink">{s.title}</h2>
								{s.text === "" ? null : <p class="mt-2 text-body text-ink-muted">{s.text}</p>}
							</div>
						</li>
					))}
				</ol>
				<div class="space-y-8 self-start">
					<OfferingPrices items={prices(locale, ["prima-vizita"])} />
					<p class="text-body text-ink-muted">
						<a
							class="pz-tap font-semibold text-glow-1 hover:underline"
							href={`${b}/intrebari-frecvente`}
						>
							{`${m.nav_faq({}, o)} →`}
						</a>
					</p>
				</div>
			</section>
			<Rest block={steps} shown={["list"]} />
			<OtherBlocks blocks={doc.others(["pasi"])} />
			<Closing locale={locale} />
		</PageShell>
	);
}

/** `/intrebari-frecvente`: short, sourced answers; what no source answers is a placeholder. */
export function FaqPage(props: Props): JSX.Element {
	const o = at(props.locale);
	return (
		<PageShell
			{...props}
			path="/intrebari-frecvente"
			title={m.faq_title({}, o)}
			lead={m.faq_lead({}, o)}
			seoTitle={m.faq_seo_title({}, o)}
			description={m.faq_seo_description({}, o)}
			jsonLd={[
				faqPageJsonLd(
					faqEntries(props.locale).map((e) => ({
						question: e.q[props.locale],
						answer: e.a[props.locale],
					})),
				),
			]}
		>
			<section class="mx-auto max-w-4xl px-5 py-20">
				<FaqList locale={props.locale} entries={faqEntries(props.locale)} />
			</section>
			<Closing locale={props.locale} />
		</PageShell>
	);
}
