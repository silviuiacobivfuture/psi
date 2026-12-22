import { slugOf } from "@psi/cms-client";
import { at, type Locale } from "../../i18n";
import type { PageDefaults } from "../../page-doc";
import { m } from "../../paraglide/messages.js";
import { ROOMS } from "../rooms";
import { STORY_CHAPTERS, STORY_PARAGRAPHS, STORY_PULL_QUOTE } from "../story";
import { TEAM } from "../team";

export const STORY_PATH = "/povestea";
export const TEAM_PATH = "/echipa";

/** /povestea's own sections; every other section is a chapter of the timeline. */
export const STORY_SECTIONS: ReadonlyArray<string> = ["istoric", "povestea", "citat"];

/**
 * /povestea: `istoric` heads the timeline, each other section is a chapter (line, title, text,
 * list of marks), `povestea` is the story in full and `citat` its turning line.
 */
export function storyDefaults(locale: Locale): PageDefaults {
	const o = at(locale);
	return {
		eyebrow: m.story_overline({}, o),
		title: m.story_title({}, o),
		lead: m.story_lead({}, o),
		seoTitle: m.story_seo_title({}, o),
		seoDescription: m.story_seo_description({}, o),
		sections: [
			{
				anchor: "istoric",
				eyebrow: m.story_timeline_overline({}, o),
				heading: m.story_timeline_title({}, o),
			},
			...STORY_CHAPTERS.map((c) => ({
				anchor: c.id,
				eyebrow: c.eyebrow[locale],
				heading: c.title[locale],
				paras: [c.text[locale]],
				list: c.marks.map((x) => x[locale]),
			})),
			{
				anchor: "povestea",
				eyebrow: m.story_full_overline({}, o),
				paras: STORY_PARAGRAPHS.map((p) => p[locale]),
			},
			{ anchor: "citat", paras: [STORY_PULL_QUOTE[locale]] },
		],
	};
}

/** The section whose image is /echipa's large photograph (its heading is not printed). */
export const TEAM_PHOTO = "fotografia-echipei";

/** What that section is called in the CMS. */
const TEAM_PHOTO_LABEL = { ro: "Fotografia echipei", en: "Team photograph" } as const;

/** /echipa's own sections; the others are the team's members, or texts (member-card.tsx). */
export const TEAM_SECTIONS: ReadonlyArray<string> = [TEAM_PHOTO, "formare", "spatii"];

/**
 * /echipa: each member is a section (the name as its heading, the role as the first paragraph,
 * the rest as the bio, the trainings as the list); `formare` heads the bios, `spatii` the rooms.
 */
export function teamDefaults(locale: Locale): PageDefaults {
	const o = at(locale);
	return {
		title: m.team_title({}, o),
		lead: m.team_page_lead({}, o),
		seoTitle: m.team_seo_title({}, o),
		seoDescription: m.team_seo_description({}, o),
		sections: [
			{ anchor: TEAM_PHOTO, heading: TEAM_PHOTO_LABEL[locale] },
			...TEAM.map((p) => ({
				anchor: slugOf(p.name),
				heading: p.name,
				paras: [p.role(o), ...(p.bio === undefined ? [] : [p.bio[locale]])],
				list: (p.trainings ?? []).map((t) => t[locale]),
			})),
			{
				anchor: "formare",
				heading: m.team_bios_title({}, o),
				paras: [m.team_bios_note({}, o)],
			},
			{
				anchor: "spatii",
				heading: m.team_spaces_title({}, o),
				paras: [m.team_spaces_lead({}, o)],
				list: ROOMS.map((r) => r[locale]),
			},
		],
	};
}
