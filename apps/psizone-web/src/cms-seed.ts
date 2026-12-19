import { FAQ } from "./content/faq";
import { HUBS } from "./content/hubs";
import type { Localised } from "./content/localised";
import { METHODS } from "./content/methods";
import { RICH_HUBS, RICH_METHODS } from "./content/rich";
import type { RichPage } from "./content/rich/types";
import { VISIT_STEPS } from "./content/visit";
import { at } from "./i18n";
import { m } from "./paraglide/messages.js";

/**
 * The site's own text as CMS pages ("Pagini"), so the clinic edits what is on the site instead of
 * starting from nothing: every method and hub with a full page, the FAQ and the first visit.
 * Written once to apps/cms/src/import/pages/psizone.json (scripts/export-cms-pages.ts); the CMS
 * imports it on boot and never overwrites a page that exists.
 */
export interface SeedSection {
	anchor: string;
	kind: string;
	heading: Localised;
	text: Localised;
	list: Localised;
	ordered: boolean;
	photo?: { src: string; width: number; height: number; alt: Localised };
}

export interface SeedPage {
	path: string;
	title: Localised;
	lead: Localised;
	seoTitle: Localised;
	seoDescription: Localised;
	sections: SeedSection[];
	faq: Array<{ question: Localised; answer: Localised }>;
	links: Array<{ label: Localised; href: string }>;
	nextStep: Localised;
}

const both = (f: (l: "ro" | "en") => string): Localised => ({ ro: f("ro"), en: f("en") });
const empty: Localised = { ro: "", en: "" };

function fromRich(path: string, title: Localised, p: RichPage): SeedPage {
	return {
		path,
		title,
		lead: p.lead,
		seoTitle: p.seoTitle,
		seoDescription: p.seoDescription,
		sections: p.sections.map((s) => ({
			anchor: s.id,
			kind: s.kind,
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

export function seedPages(): SeedPage[] {
	const methods = METHODS.flatMap((x) => {
		const rich = RICH_METHODS[x.id];
		return rich === undefined ? [] : [fromRich(x.path, x.name, rich)];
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
					),
				];
	});
	const faq: SeedPage = {
		path: "/intrebari-frecvente",
		title: both((l) => m.faq_title({}, at(l))),
		lead: both((l) => m.faq_lead({}, at(l))),
		seoTitle: both((l) => m.faq_seo_title({}, at(l))),
		seoDescription: both((l) => m.faq_seo_description({}, at(l))),
		sections: [],
		faq: FAQ.map((e) => ({ question: e.q, answer: e.a })),
		links: [],
		nextStep: empty,
	};
	const visit: SeedPage = {
		path: "/prima-vizita",
		title: both((l) => m.visit_title({}, at(l))),
		lead: both((l) => m.visit_lead({}, at(l))),
		seoTitle: both((l) => m.visit_seo_title({}, at(l))),
		seoDescription: both((l) => m.visit_seo_description({}, at(l))),
		sections: VISIT_STEPS.map((s, i) => ({
			anchor: `pasul-${i + 1}`,
			kind: "more",
			heading: both((l) => `${i + 1}. ${s.title[l]}`),
			text: s.text,
			list: empty,
			ordered: false,
		})),
		faq: [],
		links: [{ label: both((l) => m.nav_faq({}, at(l))), href: "/intrebari-frecvente" }],
		nextStep: empty,
	};
	return [...methods, ...hubs, visit, faq];
}
