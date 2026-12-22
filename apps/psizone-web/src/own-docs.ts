import { cmsPage } from "./cms";
import { HOME_PATH, homeDefaults } from "./content/own/home";
import {
	BOOKING_PATH,
	bookingDefaults,
	CONTACT_PATH,
	contactDefaults,
	creditsDefaults,
	METHODS_PATH,
	methodsDefaults,
	PROGRAMMES_PATH,
	pricesDefaults,
	programmesDefaults,
	VISIT_PATH,
	visitDefaults,
} from "./content/own/pages";
import { STORY_PATH, storyDefaults, TEAM_PATH, teamDefaults } from "./content/own/story-team";
import type { Locale } from "./i18n";
import { docFrom, type PageDefaults, type PageDoc } from "./page-doc";
import { CREDITS_PATH } from "./sections/credits-path";
import { PRICES_PATH } from "./sections/prices-path";

/** A page's words: the CMS page published at `path` over the site's own (page-doc.ts). */
export function pageDoc(path: string, locale: Locale, own: PageDefaults): PageDoc {
	return docFrom(cmsPage(path, locale), own);
}

/**
 * A card that leads to another page (a hub, a method, a programme): its line, title and short
 * text from that page's CMS entry when it is published, else the site's own.
 */
export function cardOf(
	path: string,
	locale: Locale,
	own: { eyebrow: string; title: string; text: string },
): { eyebrow: string; title: string; text: string } {
	const p = cmsPage(path, locale);
	if (p === null) return own;
	return {
		eyebrow: p.eyebrow === "" ? own.eyebrow : p.eyebrow,
		title: p.title === "" ? own.title : p.title,
		text: p.summary === "" ? own.text : p.summary,
	};
}

const doc = (path: string, defaults: (l: Locale) => PageDefaults) => (locale: Locale) =>
	pageDoc(path, locale, defaults(locale));

export const homeDoc: (l: Locale) => PageDoc = doc(HOME_PATH, homeDefaults);
export const methodsDoc = doc(METHODS_PATH, methodsDefaults);
export const programmesDoc = doc(PROGRAMMES_PATH, programmesDefaults);
export const visitDoc = doc(VISIT_PATH, visitDefaults);
export const pricesDoc = doc(PRICES_PATH, pricesDefaults);
export const storyDoc = doc(STORY_PATH, storyDefaults);
export const teamDoc = doc(TEAM_PATH, teamDefaults);
export const contactDoc = doc(CONTACT_PATH, contactDefaults);
export const bookingDoc = doc(BOOKING_PATH, bookingDefaults);
export const creditsDoc = doc(CREDITS_PATH, creditsDefaults);
