import type { Locale } from "../../i18n";
import type { PageDefaults } from "../../page-doc";
import { CREDITS_PATH } from "../../sections/credits-path";
import { PRICES_PATH } from "../../sections/prices-path";
import { HOME_PATH, homeDefaults } from "./home";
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
} from "./pages";
import { STORY_PATH, storyDefaults, TEAM_PATH, teamDefaults } from "./story-team";

/**
 * Every page the site lays out itself, by its address, with its own text: what the page shows
 * without a CMS page there, and what the CMS's "Pagini" are first filled with (cms-seed.ts).
 */
export const OWN_PAGES: ReadonlyArray<{ path: string; defaults: (l: Locale) => PageDefaults }> = [
	{ path: HOME_PATH, defaults: homeDefaults },
	{ path: METHODS_PATH, defaults: methodsDefaults },
	{ path: PROGRAMMES_PATH, defaults: programmesDefaults },
	{ path: VISIT_PATH, defaults: visitDefaults },
	{ path: PRICES_PATH, defaults: pricesDefaults },
	{ path: STORY_PATH, defaults: storyDefaults },
	{ path: TEAM_PATH, defaults: teamDefaults },
	{ path: CONTACT_PATH, defaults: contactDefaults },
	{ path: BOOKING_PATH, defaults: bookingDefaults },
	{ path: CREDITS_PATH, defaults: creditsDefaults },
];
