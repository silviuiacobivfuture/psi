import { at, type Locale } from "../../i18n";
import { type PageDefaults, pairLine } from "../../page-doc";
import { m } from "../../paraglide/messages.js";
import { VISIT_STEPS } from "../visit";
import { methodsDifference } from "./methods-difference";

/** The other pages the site lays out itself, with their own text (page-doc.ts). */
export const METHODS_PATH = "/metode";
export const PROGRAMMES_PATH = "/programe";
export const VISIT_PATH = "/prima-vizita";
export const CONTACT_PATH = "/contact";
export const BOOKING_PATH = "/programare";

/** /metode's own sections; any other is shown after them. */
export const METHODS_SECTIONS: ReadonlyArray<string> = ["metode-clinice", "proprii"];

export function methodsDefaults(locale: Locale): PageDefaults {
	const o = at(locale);
	return {
		eyebrow: m.methods_overline({}, o),
		title: m.methods_page_title({}, o),
		lead: m.methods_page_lead({}, o),
		sections: [
			{ anchor: "metode-clinice", heading: m.methods_clinical_overline({}, o) },
			{
				anchor: "proprii",
				eyebrow: m.methods_own_overline({}, o),
				heading: m.methods_own_title({}, o),
				paras: [m.methods_own_text({}, o)],
			},
			methodsDifference(locale),
		],
	};
}

export function programmesDefaults(locale: Locale): PageDefaults {
	const o = at(locale);
	return {
		eyebrow: m.nav_programmes({}, o),
		title: m.programmes_title({}, o),
		lead: m.programmes_lead({}, o),
		seoTitle: m.programmes_seo_title({}, o),
		seoDescription: m.programmes_seo_description({}, o),
		sections: [],
	};
}

/** /prima-vizita: `pasi` lists the steps, one "title — text" a line. */
export function visitDefaults(locale: Locale): PageDefaults {
	const o = at(locale);
	return {
		eyebrow: m.visit_overline({}, o),
		title: m.visit_title({}, o),
		lead: m.visit_lead({}, o),
		seoTitle: m.visit_seo_title({}, o),
		seoDescription: m.visit_seo_description({}, o),
		sections: [
			{
				anchor: "pasi",
				list: VISIT_STEPS.map((s) => pairLine(s.title[locale], s.text[locale])),
				ordered: true,
			},
		],
	};
}

export function pricesDefaults(locale: Locale): PageDefaults {
	const o = at(locale);
	return {
		eyebrow: m.prices_overline({}, o),
		title: m.prices_title({}, o),
		lead: m.prices_lead({}, o),
		seoDescription: m.prices_seo_description({}, o),
		sections: [
			{
				anchor: "lista-preturi",
				heading: m.prices_list_title({}, o),
				paras: [m.prices_note({}, o)],
			},
		],
	};
}

export function contactDefaults(locale: Locale): PageDefaults {
	const o = at(locale);
	return {
		title: m.contact_title({}, o),
		lead: m.contact_lead({}, o),
		seoTitle: m.cta_book({}, o),
		sections: [
			{ anchor: "telefon", heading: m.contact_direct({}, o) },
			{ anchor: "program", heading: m.contact_hours({}, o) },
			{ anchor: "retele", heading: m.contact_social({}, o) },
			{ anchor: "date-personale", paras: [m.contact_privacy({}, o)] },
		],
	};
}

export function bookingDefaults(locale: Locale): PageDefaults {
	const o = at(locale);
	return {
		title: m.book_title({}, o),
		lead: m.book_lead({}, o),
		seoTitle: m.book_meta_title({}, o),
		sections: [],
	};
}

export function creditsDefaults(locale: Locale): PageDefaults {
	const o = at(locale);
	return {
		title: m.credits_title({}, o),
		lead: m.credits_lead({}, o),
		sections: [{ anchor: "nota", paras: [m.credits_note({}, o)] }],
	};
}
