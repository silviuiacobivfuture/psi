import { FAQ } from "./content/faq";
import { HUBS } from "./content/hubs";
import type { Localised } from "./content/localised";
import { METHODS, type Method } from "./content/methods";
import { OWN_PAGES } from "./content/own";
import { PRIVACY, PRIVACY_PATH, PRIVACY_TITLE } from "./content/privacy";
import { RICH_HUBS, RICH_METHODS } from "./content/rich";
import type { RichPage } from "./content/rich/types";
import { at } from "./i18n";
import type { PageDefaults } from "./page-doc";
import { m } from "./paraglide/messages.js";

/**
 * The site's own text as CMS pages ("Pagini"), so the clinic edits what is on the site instead of
 * starting from nothing: every page of the site — the home, every method and hub, the
 * programmes, the first visit, the prices, the story, the team, contact, booking, the FAQ,
 * privacy and the photo credits.
 * Written once to apps/cms/src/import/pages/psizone.json (scripts/export-cms-pages.ts); the CMS
 * imports it on boot and never overwrites a page that exists.
 */
export interface SeedSection {
	anchor: string;
	kind: string;
	eyebrow: Localised;
	heading: Localised;
	text: Localised;
	list: Localised;
	ordered: boolean;
	photo?: { src: string; width: number; height: number; alt: Localised };
}

export interface SeedPage {
	path: string;
	eyebrow: Localised;
	title: Localised;
	lead: Localised;
	summary: Localised;
	seoTitle: Localised;
	seoDescription: Localised;
	sections: SeedSection[];
	faq: Array<{ question: Localised; answer: Localised }>;
	links: Array<{ label: Localised; href: string }>;
	nextStep: Localised;
}

const both = (f: (l: "ro" | "en") => string): Localised => ({ ro: f("ro"), en: f("en") });
const empty: Localised = { ro: "", en: "" };

function fromRich(path: string, title: Localised, p: RichPage, summary = empty): SeedPage {
	return {
		path,
		eyebrow: empty,
		title,
		lead: p.lead,
		summary,
		seoTitle: p.seoTitle,
		seoDescription: p.seoDescription,
		sections: p.sections.map((s) => ({
			anchor: s.id,
			kind: s.kind,
			eyebrow: empty,
			heading: s.h2,
			text: both((l) => s.paras.map((x) => x[l]).join("\n\n")),
			list: both((l) => (s.list ?? []).map((x) => x[l]).join("\n")),
			ordered: s.ordered === true,
			...(s.photo === undefined ? {} : { photo: s.photo }),
		})),
		faq: p.faq.map((f) => ({ question: f.q, answer: f.a })),
		links: p.links.map((l) => ({ label: l.label, href: l.href })),
		nextStep: p.nextStep,
	};
}

/** A page the site lays out itself (own-docs.ts), from its own text in both languages. */
export function fromOwn(path: string, defaults: (l: "ro" | "en") => PageDefaults): SeedPage {
	const ro = defaults("ro");
	const en = defaults("en");
	const pair = (f: (d: PageDefaults) => string): Localised => ({ ro: f(ro), en: f(en) });
	return {
		path,
		eyebrow: pair((d) => d.eyebrow ?? ""),
		title: pair((d) => d.title),
		lead: pair((d) => d.lead),
		summary: empty,
		seoTitle: pair((d) => d.seoTitle ?? ""),
		seoDescription: pair((d) => d.seoDescription ?? ""),
		sections: ro.sections.map((s, i) => {
			const sEn = en.sections[i] ?? s;
			const two = (f: (x: typeof s) => string): Localised => ({ ro: f(s), en: f(sEn) });
			return {
				anchor: s.anchor,
				kind: "more",
				eyebrow: two((x) => x.eyebrow ?? ""),
				heading: two((x) => x.heading ?? ""),
				text: two((x) => (x.paras ?? []).join("\n\n")),
				list: two((x) => (x.list ?? []).join("\n")),
				ordered: s.ordered === true,
				...(s.photo == null ? {} : { photo: { ...s.photo, alt: two((x) => x.photo?.alt ?? "") } }),
			};
		}),
		faq: [],
		links: [],
		nextStep: empty,
	};
}

/** A method nobody has written a full page for: what it is and how it is used here. */
function fromDraft(x: Method): SeedPage {
	const section = (anchor: string, heading: Localised, paras: ReadonlyArray<Localised>) => ({
		anchor,
		kind: "more",
		eyebrow: empty,
		heading,
		text: both((l) => paras.map((p) => p[l]).join("\n\n")),
		list: empty,
		ordered: false,
	});
	return {
		path: x.path,
		eyebrow: empty,
		title: x.name,
		lead: x.lead,
		summary: x.lead,
		seoTitle: x.name,
		seoDescription: x.lead,
		sections: [
			...(x.what.length > 0
				? [
						section(
							"ce-este",
							both((l) => m.method_what({}, at(l))),
							x.what,
						),
					]
				: []),
			...(x.atPsizone.length > 0
				? [
						section(
							"la-psizone",
							both((l) => m.method_at_psizone({}, at(l))),
							x.atPsizone,
						),
					]
				: []),
		],
		faq: [],
		links: [],
		nextStep: empty,
	};
}

export function seedPages(): SeedPage[] {
	const methods = METHODS.map((x) => {
		const rich = RICH_METHODS[x.id];
		return rich === undefined ? fromDraft(x) : fromRich(x.path, x.name, rich, x.lead);
	});
	const hubs = HUBS.flatMap((h) => {
		const rich = RICH_HUBS[h.id];
		return rich === undefined
			? []
			: [
					fromRich(
						h.path,
						both((l) => h.title(at(l))),
						rich,
						both((l) => h.text(at(l))),
					),
				];
	});
	const faq: SeedPage = {
		path: "/intrebari-frecvente",
		eyebrow: empty,
		title: both((l) => m.faq_title({}, at(l))),
		lead: both((l) => m.faq_lead({}, at(l))),
		summary: empty,
		seoTitle: both((l) => m.faq_seo_title({}, at(l))),
		seoDescription: both((l) => m.faq_seo_description({}, at(l))),
		sections: [],
		faq: FAQ.map((e) => ({ question: e.q, answer: e.a })),
		links: [],
		nextStep: empty,
	};
	const own = OWN_PAGES.map((p) => fromOwn(p.path, p.defaults));
	const privacy = fromRich(PRIVACY_PATH, PRIVACY_TITLE, PRIVACY);
	return [...own, ...methods, ...hubs, faq, privacy];
}
