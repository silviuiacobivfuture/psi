import { Button } from "@psi/ui";
import type { JSX } from "hono/jsx/jsx-runtime";
import { METHODS } from "../content/methods";
import { TEAM_SECTIONS } from "../content/own/story-team";
import { at, base, type Locale } from "../i18n";
import { cardOf, methodsDoc, teamDoc } from "../own-docs";
import type { PageDoc } from "../page-doc";
import { m } from "../paraglide/messages.js";
import { Rest } from "./blocks";
import { isMember, MemberCard, memberOf } from "./member-card";

/** The clinical methods as doors to their pages; the own methods named only on `/metode`. */
export function Methods({ locale, doc }: { locale: Locale; doc: PageDoc }): JSX.Element {
	const o = at(locale);
	const b = base(locale);
	const t = doc.block("metode");
	const own = methodsDoc(locale).block("proprii");
	return (
		<section id="metode" class="mx-auto max-w-6xl px-5 py-24 md:py-36">
			<p class="text-overline uppercase text-ink-muted">{t.eyebrow}</p>
			<h2 class="display pz-rise mt-4 max-w-3xl text-display-lg text-ink">{t.heading}</h2>
			<ul class="mt-12 flex flex-wrap gap-3">
				{METHODS.filter((x) => !x.own).map((x) => (
					<li>
						<a
							class="pz-rise inline-block rounded-pill border border-line-control px-6 py-3 text-title text-ink hover:border-accent hover:text-glow-1"
							href={`${b}${x.path}`}
						>
							{cardOf(x.path, locale, { eyebrow: "", title: x.name[locale], text: "" }).title}
						</a>
					</li>
				))}
			</ul>
			<div class="mt-10 flex flex-wrap items-center gap-x-6 gap-y-4">
				<p class="text-body-lg text-ink-muted">
					<a class="font-semibold text-glow-1 hover:underline" href={`${b}/metode#proprii`}>
						{own.heading}
					</a>
					{own.paras.length === 0 ? null : ` ${own.paras.join(" ")}`}
				</p>
				<Button variant="glass" arrow href={`${b}/metode`}>
					{m.nav_all_methods({}, o)}
				</Button>
			</div>
			<Rest bare block={t} shown={["eyebrow", "heading"]} />
		</section>
	);
}

export function Team({ locale, doc }: { locale: Locale; doc: PageDoc }): JSX.Element {
	const t = doc.block("echipa");
	const members = teamDoc(locale).others(TEAM_SECTIONS).filter(isMember).map(memberOf);
	return (
		<section id="echipa" class="mx-auto max-w-6xl px-5 py-24 md:py-36">
			<div class="flex flex-wrap items-end justify-between gap-6">
				<div>
					<p class="text-overline uppercase text-ink-muted">{t.eyebrow}</p>
					<h2 class="display pz-rise mt-4 text-display-lg text-ink">{t.heading}</h2>
					{t.paras.map((p) => (
						<p class="mt-6 max-w-2xl text-body-lg text-ink-muted">{p}</p>
					))}
				</div>
				<Button variant="glass" arrow href={`${base(locale)}/echipa`}>
					{m.team_cta({}, at(locale))}
				</Button>
			</div>
			<div class="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
				{members.slice(0, 4).map((p) => (
					<MemberCard member={p} locale={locale} />
				))}
			</div>
			<Rest bare block={t} shown={["eyebrow", "heading", "paras"]} />
		</section>
	);
}
