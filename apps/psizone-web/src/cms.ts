import {
	type ArticleIndex,
	createArticleIndex,
	createOfferingsClient,
	createPagesClient,
	handleRevalidate,
	type OfferingsClient,
	type PagesClient,
	type PriceItem,
	priceItems,
	REVALIDATE_PATH,
	type SitePage,
} from "@psi/cms-client";
import {
	ARTICLES,
	type ArticleSummary,
	type Locale as ContentLocale,
	INCLUDE_DRAFTS,
	latestFor,
	ORIGINS,
} from "@psi/content";
import type { Hono } from "hono";
import { z } from "zod";
import { aiSettings } from "./ai-settings";
import { at, type Locale } from "./i18n";
import { m } from "./paraglide/messages.js";
import { siteSettings } from "./site-settings";

/**
 * Prices and the latest blog articles from the shared CMS (`offerings`, published only; locally http://localhost:4350). With no
 * CMS_URL, or nothing published, `prices` is empty and every page keeps its placeholder. The
 * CMS's signed webhook (CMS_REVALIDATE_SECRET) refreshes them at once; otherwise every 60 s.
 * Scheduling never reads this.
 */
const Env = z.object({
	CMS_URL: z
		.string()
		.url()
		.transform((u) => u.replace(/\/+$/, ""))
		.optional(),
	CMS_REVALIDATE_SECRET: z.string().min(32).optional(),
	/** `false` retires the repository's catalogue estate-wide: the CMS alone lists articles. */
	CMS_REPO_FALLBACK: z.enum(["true", "false"]).default("true"),
});
const env = Env.parse(
	Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== undefined && v !== "")),
);

const offerings: OfferingsClient | null =
	env.CMS_URL === undefined
		? null
		: createOfferingsClient({
				cmsUrl: env.CMS_URL,
				includeDemo: INCLUDE_DRAFTS,
				onError: (msg) => console.warn(msg),
			});
if (offerings !== null) void offerings.refresh();

/**
 * The site's pages from the CMS ("Pagini"): a published page replaces the text of the page at its
 * address, or is a new page (cms-page.tsx). Re-read every 60 s.
 */
const pages: PagesClient | null =
	env.CMS_URL === undefined
		? null
		: createPagesClient({ cmsUrl: env.CMS_URL, onError: (msg) => console.warn(msg) });
if (pages !== null) void pages.refresh();

/** The CMS's published page at this address (no locale prefix), in one language, if any. */
export function cmsPage(path: string, locale: Locale): SitePage | null {
	return pages?.pageAt("psizone", path, locale) ?? null;
}

/** The CMS's published pages the clinic listed in a menu group, in their order. */
export function cmsMenu(locale: Locale): ReadonlyArray<SitePage> {
	return pages?.menuItems("psizone", locale) ?? [];
}

/** Re-reads the CMS's pages now (otherwise every 60 s). */
export async function refreshCmsPages(): Promise<void> {
	await pages?.refresh();
}

/** Every address the CMS has a published page at (for the sitemap). */
export function cmsPagePaths(): ReadonlyArray<string> {
	return pages?.paths("psizone") ?? [];
}

/**
 * The blog's articles this site lists: the CMS's published ones over the repository's (same rule
 * as the blog), or the repository's alone without a CMS.
 */
const articles: ArticleIndex | null =
	env.CMS_URL === undefined
		? null
		: createArticleIndex({
				cmsUrl: env.CMS_URL,
				blogOrigin: ORIGINS.blog,
				repo: ARTICLES,
				fallback: env.CMS_REPO_FALLBACK === "true",
				includeDrafts: INCLUDE_DRAFTS,
				onError: (msg) => console.warn(msg),
			});
if (articles !== null) void articles.refresh();

/** This brand's newest `n` articles on the blog, in one locale (the home's blog cards). */
export function latestArticles(locale: ContentLocale, n: number): ReadonlyArray<ArticleSummary> {
	return articles === null
		? latestFor("psizone", locale, n)
		: latestFor("psizone", locale, n, articles.index());
}

/** This brand's published prices for the given offering slugs (all of them when none are given). */
export function prices(locale: Locale, slugs?: ReadonlyArray<string>): PriceItem[] {
	if (offerings === null) return [];
	const o = at(locale);
	const all = offerings.offeringsFor("psizone", locale);
	const wanted = slugs === undefined ? all : all.filter((x) => slugs.includes(x.slug));
	return priceItems(wanted, locale, {
		fixed: (amount) => m.price_fixed({ amount }, o),
		range: (from, to) => m.price_range({ from, to }, o),
		from: (amount) => m.price_from({ amount }, o),
		onRequest: m.price_on_request({}, o),
		demo: m.price_demo({}, o),
	});
}

/** POST /__cms/revalidate: the CMS's signed webhook; a change to offerings or site settings re-reads them. */
export function registerCmsRevalidate(app: Hono): void {
	app.post(REVALIDATE_PATH, (c) =>
		handleRevalidate(c.req.raw, env.CMS_REVALIDATE_SECRET, {
			// Answered at once (the CMS waits 3 s and announces only after its save committed); the
			// read is serialized, so it begins after this announcement and lands last.
			offerings: async () => {
				void offerings?.refresh();
			},
			articles: async () => {
				void articles?.refresh();
			},
			// Re-read at once (and again after the CMS's save commits): the guide's next answer and
			// the next page (greeting, chips) use it.
			"ai-settings": async (e) => {
				if (!e.sites.includes("psizone") || aiSettings === null) return;
				await aiSettings.refreshAfterAnnounce();
			},
			"site-settings": async (e) => {
				if (!e.sites.includes("psizone") || siteSettings === null) return;
				siteSettings.invalidate();
				await siteSettings.refresh();
			},
		}),
	);
}

/** A todo list without its price item once the CMS has published that price. */
export function withoutPriceTodo<T extends { en: string }>(
	items: ReadonlyArray<T>,
	priced: boolean,
): ReadonlyArray<T> {
	return priced ? items.filter((x) => !/\bprice\b/i.test(x.en)) : items;
}
