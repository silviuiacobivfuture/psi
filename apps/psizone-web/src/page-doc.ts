import type { PageSection, SitePage } from "@psi/cms-client";

/**
 * Every page the site builds itself, as text the clinic edits in the CMS ("Pagini"). A page
 * publishes its title, lead and sections there under its own address; the page keeps its layout
 * (photos, prices, the form, the cards) and reads its words from the CMS page when one is
 * published, else from the site's own text (`PageDefaults`, which is also what the CMS is first
 * filled with, cms-seed.ts). A section is found by its anchor; one the CMS page lacks keeps the
 * site's own text, and a section the clinic adds is shown on the page after its own sections.
 */
export interface Block {
	anchor: string;
	eyebrow: string;
	heading: string;
	paras: ReadonlyArray<string>;
	list: ReadonlyArray<string>;
	ordered: boolean;
	photo: { src: string; width: number; height: number; alt: string } | null;
}

/** A section of a page's own text: only the anchor and what it says. */
export type BlockDefaults = Pick<Block, "anchor"> & Partial<Omit<Block, "anchor">>;

/** A page's own text, in one language. */
export interface PageDefaults {
	eyebrow?: string;
	title: string;
	lead: string;
	seoTitle?: string;
	seoDescription?: string;
	sections: ReadonlyArray<BlockDefaults>;
}

export interface PageDoc {
	eyebrow: string;
	title: string;
	lead: string;
	seoTitle: string;
	seoDescription: string;
	/** Whether the words come from a published CMS page. */
	fromCms: boolean;
	/** The section with this anchor (the site's own when the CMS page has none). */
	block(anchor: string): Block;
	/** The sections whose anchors the page does not lay out itself, in order. */
	others(known: ReadonlyArray<string>): ReadonlyArray<Block>;
}

export const blockOf = (d: BlockDefaults): Block => ({
	anchor: d.anchor,
	eyebrow: d.eyebrow ?? "",
	heading: d.heading ?? "",
	paras: d.paras ?? [],
	list: d.list ?? [],
	ordered: d.ordered ?? false,
	photo: d.photo ?? null,
});

const fromSection = (s: PageSection): Block => ({
	anchor: s.anchor,
	eyebrow: s.eyebrow,
	heading: s.heading,
	paras: s.paras,
	list: s.list,
	ordered: s.ordered,
	photo: s.photo,
});

/** The page's words: the CMS page published at `path` over the site's own. */
export function docFrom(cms: SitePage | null, own: PageDefaults): PageDoc {
	const mine = own.sections.map(blockOf);
	const sections = cms === null ? mine : cms.sections.map(fromSection);
	const empty = blockOf({ anchor: "" });
	return {
		eyebrow: cms?.eyebrow ?? own.eyebrow ?? "",
		title: cms?.title ?? own.title,
		lead: cms?.lead ?? own.lead,
		seoTitle: cms?.seoTitle ?? own.seoTitle ?? own.title,
		seoDescription: cms?.seoDescription ?? own.seoDescription ?? own.lead,
		fromCms: cms !== null,
		block: (anchor) =>
			sections.find((s) => s.anchor === anchor) ??
			mine.find((s) => s.anchor === anchor) ?? { ...empty, anchor },
		others: (known) => sections.filter((s) => !known.includes(s.anchor)),
	};
}

/**
 * A list line read as "title — text" (an em or en dash between spaces); a line without one is a
 * title alone.
 */
export function pairOf(line: string): { title: string; text: string } {
	const m = /\s[—–]\s/.exec(line);
	return m === null
		? { title: line.trim(), text: "" }
		: { title: line.slice(0, m.index).trim(), text: line.slice(m.index + m[0].length).trim() };
}

export const pairLine = (title: string, text: string): string =>
	text === "" ? title : `${title} — ${text}`;
