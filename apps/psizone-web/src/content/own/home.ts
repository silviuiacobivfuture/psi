import { at, type Locale } from "../../i18n";
import { type PageDefaults, pairLine } from "../../page-doc";
import { m } from "../../paraglide/messages.js";
import { FAQ, FAQ_HOME } from "../faq";
import { TRUST_MARKS } from "../trust";

/** The home page's address in "Pagini". */
export const HOME_PATH = "/";

/**
 * The home page's own text (page-doc.ts). Besides its own sections it holds two that every page
 * shows: `programare`, the closing band before the footer, and `subsol`, the footer's line.
 */
export function homeDefaults(locale: Locale): PageDefaults {
	const o = at(locale);
	return {
		eyebrow: m.hero_overline({}, o),
		title: m.hero_title({}, o),
		lead: m.hero_lead({}, o),
		seoTitle: m.meta_title({}, o),
		seoDescription: m.meta_description({}, o),
		sections: [
			{
				anchor: "inceput",
				heading: m.hero_stat_label({}, o),
				paras: [m.hero_fact_first({}, o), m.hero_fact_method({}, o)],
				list: [
					m.hero_audience_children({}, o),
					m.hero_audience_adults({}, o),
					m.hero_audience_seniors({}, o),
				],
			},
			{
				anchor: "ghid",
				eyebrow: m.guide_section_overline({}, o),
				heading: m.ask_label({}, o),
				paras: [m.hero_reassure({}, o)],
			},
			{
				anchor: "repere",
				eyebrow: m.trust_overline({}, o),
				heading: m.trust_title({}, o),
				list: TRUST_MARKS.map((t) => pairLine(t.value[locale], t.label[locale])),
			},
			{ anchor: "pentru-cine", eyebrow: m.hubs_overline({}, o), heading: m.hubs_title({}, o) },
			{
				anchor: "cum-lucram",
				eyebrow: m.how_overline({}, o),
				heading: m.how_title({}, o),
				list: [
					pairLine(m.how_step_1_title({}, o), m.how_step_1_text({}, o)),
					pairLine(m.how_step_2_title({}, o), m.how_step_2_text({}, o)),
					pairLine(m.how_step_3_title({}, o), m.how_step_3_text({}, o)),
				],
				ordered: true,
			},
			{ anchor: "metode", eyebrow: m.methods_overline({}, o), heading: m.methods_title({}, o) },
			{
				anchor: "programe",
				eyebrow: m.nav_programmes({}, o),
				heading: m.programmes_section_title({}, o),
			},
			{
				anchor: "preturi",
				eyebrow: m.prices_overline({}, o),
				heading: m.prices_section_title({}, o),
			},
			{
				anchor: "echipa",
				eyebrow: m.team_overline({}, o),
				heading: m.team_title({}, o),
				paras: [m.team_founders({}, o)],
			},
			{
				anchor: "intrebari",
				eyebrow: m.nav_faq({}, o),
				heading: m.faq_teaser_title({}, o),
				list: FAQ_HOME.flatMap((id) => FAQ.filter((e) => e.id === id).map((e) => e.q[locale])),
			},
			{ anchor: "blog", eyebrow: m.blog_overline({}, o), heading: m.blog_title({}, o) },
			{
				anchor: "programare",
				heading: m.cta_title({}, o),
				paras: [m.cta_text({}, o)],
			},
			{ anchor: "subsol", paras: [m.footer_tagline({}, o)] },
		],
	};
}

/** The home's sections the page lays out itself. */
export const HOME_SECTIONS: ReadonlyArray<string> = homeDefaults("ro").sections.map(
	(s) => s.anchor,
);
