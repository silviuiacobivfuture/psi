import { cmsPage } from "./cms";
import { FAQ, type FaqEntry } from "./content/faq";
import type { Locale } from "./i18n";

export const FAQ_PATH = "/intrebari-frecvente";

/**
 * The FAQ as the site shows it: the CMS page's questions when one is published at the FAQ's
 * address, else the site's own. A question worded as one of the site's keeps that entry's id
 * and link (so "Cât costă?" still lists the published prices).
 */
export function faqEntries(locale: Locale): ReadonlyArray<FaqEntry> {
	const page = cmsPage(FAQ_PATH, locale);
	if (page === null) return FAQ;
	return page.faq.map((f, i) => {
		const own = FAQ.find((e) => e.q[locale].trim() === f.q.trim());
		return {
			id: own?.id ?? `r${i + 1}`,
			q: { ro: f.q, en: f.q },
			a: { ro: f.a, en: f.a },
			...(own?.link === undefined ? {} : { link: own.link }),
		};
	});
}
