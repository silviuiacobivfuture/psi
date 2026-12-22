import { z } from "zod";
import { serialized } from "./serialized";

/**
 * Site pages from the CMS ("Pagini"): a page's text, by its address on the site. A published page
 * at the address of a page the site already has replaces that page's text; one at a new address
 * is a new page. Public (published only), read like the offerings: kept in memory, re-read every
 * 60 s, the last good list kept when the CMS does not answer.
 */
export type PageLocale = "ro" | "en";

/** A localized text as Payload returns it with `locale=all`: a missing translation is absent. */
const Text = z
	.object({ ro: z.string().nullish(), en: z.string().nullish() })
	.partial()
	.nullish()
	.transform((t) => ({ ro: t?.ro?.trim() ?? "", en: t?.en?.trim() ?? "" }));
type Text = z.infer<typeof Text>;

/** A site address: `/`-led, lowercase letters, digits and dashes, no trailing slash; `/` is the home. */
export const PAGE_PATH = /^(\/|(\/[a-z0-9]+(-[a-z0-9]+)*)+)$/;

const Section = z.object({
	anchor: z.string().nullish(),
	kind: z.string().nullish(),
	eyebrow: Text,
	heading: Text,
	text: Text,
	list: Text,
	ordered: z.boolean().nullish(),
	/** An image from "Fișiere" (read at depth 1: the file's address, size and alt text). */
	image: z
		.union([
			z.object({
				url: z.string().min(1),
				width: z.number().positive(),
				height: z.number().positive(),
				alt: Text,
			}),
			z.number(),
			z.string(),
		])
		.nullish(),
	/** A photograph already on the site (the pages copied from the site's own text). */
	photo: z
		.object({
			src: z.string().nullish(),
			width: z.number().nullish(),
			height: z.number().nullish(),
			alt: Text,
		})
		.nullish(),
});

/** Where a page is listed in the site's menu (the compass): one of its groups, or nowhere. */
export const MENU_GROUPS = ["children", "teens_adults", "methods", "centre"] as const;
export type MenuGroup = (typeof MENU_GROUPS)[number];

const PayloadPage = z.object({
	path: z.string().regex(PAGE_PATH),
	menu: z.enum(MENU_GROUPS).nullish().catch(null),
	menuLabel: Text,
	menuOrder: z.number().nullish(),
	brand: z.string(),
	eyebrow: Text,
	title: Text,
	summary: Text,
	seoTitle: Text,
	seoDescription: Text,
	lead: Text,
	sections: z.array(Section).nullish(),
	faq: z.array(z.object({ question: Text, answer: Text })).nullish(),
	links: z.array(z.object({ label: Text, href: z.string().min(1) })).nullish(),
	nextStep: Text,
});
type PayloadPage = z.infer<typeof PayloadPage>;

export interface PageSection {
	anchor: string;
	kind: string;
	/** The small line above the heading ("" for none). */
	eyebrow: string;
	heading: string;
	paras: ReadonlyArray<string>;
	list: ReadonlyArray<string>;
	ordered: boolean;
	photo: { src: string; width: number; height: number; alt: string } | null;
}

/** A page in one language: an English text not yet written reads in Romanian. */
export interface SitePage {
	path: string;
	/** The menu group it is listed in, with its label there, or null. */
	menu: { group: MenuGroup; label: string; order: number } | null;
	/** The small line above the title ("" for none). */
	eyebrow: string;
	title: string;
	/** The short text on the cards that lead here ("" keeps the site's own). */
	summary: string;
	seoTitle: string;
	seoDescription: string;
	lead: string;
	sections: ReadonlyArray<PageSection>;
	faq: ReadonlyArray<{ q: string; a: string }>;
	links: ReadonlyArray<{ label: string; href: string }>;
	nextStep: string;
}

const pick = (t: Text, locale: PageLocale): string =>
	locale === "en" && t.en !== "" ? t.en : t.ro;
const paragraphs = (s: string): string[] =>
	s
		.split(/\n\s*\n/)
		.map((p) => p.replace(/\s*\n\s*/g, " ").trim())
		.filter((p) => p !== "");
const lines = (s: string): string[] =>
	s
		.split("\n")
		.map((l) => l.replace(/^\s*[-•*]\s*/, "").trim())
		// "{}" is what an empty list was stored as by an outside writer; it is never a list item.
		.filter((l) => l !== "" && l !== "{}");

/** One stored page in one language; an anchor is derived from the heading when none was set. */
export function pageIn(p: PayloadPage, locale: PageLocale): SitePage {
	const used = new Set<string>();
	const sections = (p.sections ?? []).map((s, i): PageSection => {
		const heading = pick(s.heading, locale);
		let anchor = s.anchor?.trim() || slugOf(pick(s.heading, "ro")) || `sectiunea-${i + 1}`;
		while (used.has(anchor)) anchor = `${anchor}-${i + 1}`;
		used.add(anchor);
		const ph = s.photo;
		const img = typeof s.image === "object" && s.image !== null ? s.image : null;
		return {
			anchor,
			kind: s.kind ?? "more",
			eyebrow: pick(s.eyebrow, locale),
			heading,
			paras: paragraphs(pick(s.text, locale)),
			list: lines(pick(s.list, locale)),
			ordered: s.ordered === true,
			photo: img
				? { src: img.url, width: img.width, height: img.height, alt: pick(img.alt, locale) }
				: ph?.src && ph.width && ph.height
					? { src: ph.src, width: ph.width, height: ph.height, alt: pick(ph.alt, locale) }
					: null,
		};
	});
	return {
		path: p.path,
		menu:
			p.menu == null
				? null
				: {
						group: p.menu,
						label: pick(p.menuLabel, locale) || pick(p.title, locale),
						order: p.menuOrder ?? 0,
					},
		eyebrow: pick(p.eyebrow, locale),
		title: pick(p.title, locale),
		summary: pick(p.summary, locale),
		seoTitle: pick(p.seoTitle, locale) || pick(p.title, locale),
		seoDescription: pick(p.seoDescription, locale) || pick(p.lead, locale),
		lead: pick(p.lead, locale),
		sections,
		faq: (p.faq ?? [])
			.map((f) => ({ q: pick(f.question, locale), a: pick(f.answer, locale) }))
			.filter((f) => f.q !== "" && f.a !== ""),
		links: (p.links ?? [])
			.map((l) => ({ label: pick(l.label, locale), href: l.href }))
			.filter((l) => l.label !== ""),
		nextStep: pick(p.nextStep, locale),
	};
}

/** Romanian text to an ASCII anchor: "Cum arată o ședință?" → "cum-arata-o-sedinta". */
export function slugOf(s: string): string {
	return s
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

export interface PagesClientOptions {
	cmsUrl: string;
	ttlMs?: number;
	fetch?: typeof fetch;
	now?: () => number;
	onError?: (message: string) => void;
}

export interface PagesClient {
	/** The brand's published page at this address, in one language, from memory (never waits). */
	pageAt(brand: string, path: string, locale: PageLocale): SitePage | null;
	/** Every published address of the brand. */
	paths(brand: string): ReadonlyArray<string>;
	/** The brand's published pages listed in a menu group, in their order (then by address). */
	menuItems(brand: string, locale: PageLocale): ReadonlyArray<SitePage>;
	/** Re-reads now; keeps the last good list on failure. Never throws. */
	refresh(): Promise<void>;
}

const List = z.object({ docs: z.array(z.unknown()) });

export function createPagesClient(o: PagesClientOptions): PagesClient {
	const ttl = o.ttlMs ?? 60_000;
	const now = o.now ?? Date.now;
	const f = o.fetch ?? fetch;
	let pages: ReadonlyArray<PayloadPage> = [];
	let fetchedAt = Number.NEGATIVE_INFINITY;

	async function load(): Promise<void> {
		try {
			const q = new URLSearchParams({
				locale: "all",
				depth: "1",
				limit: "1000",
				"where[_status][equals]": "published",
			});
			const r = await f(`${o.cmsUrl}/api/pages?${q}`, {
				headers: { accept: "application/json" },
				signal: AbortSignal.timeout(5000),
			});
			if (!r.ok) throw new Error(`cms answered ${r.status}`);
			pages = List.parse(await r.json()).docs.flatMap((d) => {
				const p = PayloadPage.safeParse(d);
				if (!p.success) o.onError?.(`pages: one page skipped (${p.error.issues[0]?.message})`);
				return p.success ? [p.data] : [];
			});
		} catch (err) {
			o.onError?.(`pages: ${err instanceof Error ? err.message : String(err)}`);
		} finally {
			fetchedAt = now();
		}
	}
	const refresh: () => Promise<void> = serialized(load);
	const fresh = (): void => {
		if (now() - fetchedAt >= ttl) void refresh();
	};

	return {
		pageAt(brand, path, locale) {
			fresh();
			const p = pages.find((x) => x.brand === brand && x.path === path);
			return p === undefined ? null : pageIn(p, locale);
		},
		paths(brand) {
			fresh();
			return pages.filter((x) => x.brand === brand).map((x) => x.path);
		},
		menuItems(brand, locale) {
			fresh();
			return pages
				.filter((x) => x.brand === brand && x.menu != null)
				.map((x) => pageIn(x, locale))
				.sort(
					(a, b) => (a.menu?.order ?? 0) - (b.menu?.order ?? 0) || a.path.localeCompare(b.path),
				);
		},
		refresh,
	};
}
