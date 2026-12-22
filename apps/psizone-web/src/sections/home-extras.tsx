import { Button } from "@psi/ui";
import type { JSX } from "hono/jsx/jsx-runtime";
import { faqEntries } from "../faq-doc";
import { at, base, type Locale } from "../i18n";
import { type PageDoc, pairOf } from "../page-doc";
import { m } from "../paraglide/messages.js";
import { Rest } from "./blocks";
import { FaqList } from "./faq-list";
import { ProgrammeCards } from "./programme-cards";

/** The documented milestones (owners' story), with the way to the whole story. */
export function Trust({ locale, doc }: { locale: Locale; doc: PageDoc }): JSX.Element {
	const o = at(locale);
	const t = doc.block("repere");
	return (
		<section class="gold-band" aria-labelledby="repere">
			<div class="mx-auto max-w-6xl px-5 py-20 md:py-28">
				<div class="flex flex-wrap items-end justify-between gap-6">
					<div>
						<p class="text-overline uppercase">{t.eyebrow}</p>
						<h2 id="repere" class="display pz-rise mt-4 max-w-3xl text-display-lg">
							{t.heading}
						</h2>
					</div>
					<Button variant="outline" arrow href={`${base(locale)}/povestea`}>
						{m.trust_link({}, o)}
					</Button>
				</div>
				<ul class="gold-band__grid mt-12 grid sm:grid-cols-2 lg:grid-cols-4">
					{t.list.map(pairOf).map((x) => (
						<li class="pz-rise flex flex-col gap-3 p-6">
							<span class="display text-display-md">{x.title}</span>
							<span class="text-body">{x.text}</span>
						</li>
					))}
				</ul>
			</div>
			<Rest block={t} shown={["eyebrow", "heading", "list"]} />
		</section>
	);
}

/** Sport psychology and Race Me Up. */
export function Programmes({ locale, doc }: { locale: Locale; doc: PageDoc }): JSX.Element {
	const t = doc.block("programe");
	return (
		<section id="programe" class="border-y border-line bg-surface-1">
			<div class="mx-auto max-w-6xl px-5 py-24 md:py-32">
				<p class="text-overline uppercase text-ink-muted">{t.eyebrow}</p>
				<h2 class="display pz-rise mt-4 max-w-3xl text-display-lg text-ink">{t.heading}</h2>
				<div class="mt-12">
					<ProgrammeCards locale={locale} />
				</div>
			</div>
			<Rest block={t} shown={["eyebrow", "heading"]} />
		</section>
	);
}

/** Three questions people ask before the first call, and the way to all of them. */
export function FaqTeaser({ locale, doc }: { locale: Locale; doc: PageDoc }): JSX.Element {
	const o = at(locale);
	const t = doc.block("intrebari");
	// The questions the clinic named here, as the FAQ page words them (the CMS's or the site's).
	const all = faqEntries(locale);
	const named = t.list.flatMap((q) => all.filter((e) => e.q[locale].trim() === q.trim()));
	// A question since reworded on the FAQ page matches nothing: the page's next ones take its place.
	const entries = [...named, ...all.filter((e) => !named.includes(e))].slice(
		0,
		Math.max(named.length, t.list.length),
	);
	return (
		<section class="mx-auto max-w-6xl px-5 pb-24 md:pb-32">
			<div class="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
				<div>
					<p class="text-overline uppercase text-ink-muted">{t.eyebrow}</p>
					<h2 class="display pz-rise mt-4 text-display-lg text-ink">{t.heading}</h2>
					<div class="mt-8">
						<Button variant="glass" arrow href={`${base(locale)}/intrebari-frecvente`}>
							{m.faq_all({}, o)}
						</Button>
					</div>
				</div>
				<FaqList locale={locale} entries={entries} />
			</div>
			<Rest bare block={t} shown={["eyebrow", "heading", "list"]} />
		</section>
	);
}
