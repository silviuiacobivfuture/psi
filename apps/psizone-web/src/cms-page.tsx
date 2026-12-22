import type { SitePage } from "@psi/cms-client";
import type { Context, Hono } from "hono";
import { getCookie } from "hono/cookie";
import type { JSX } from "hono/jsx/jsx-runtime";
import { cmsPage } from "./cms";
import type { RichKind, RichPage } from "./content/rich/types";
import type { Locale } from "./i18n";
import { PageShell } from "./pages/shell";
import { richJsonLd } from "./rich-seo";
import { Closing } from "./sections/closing";
import { RichBody } from "./sections/rich-body";
import { type Theme, themeFrom } from "./theme";

/**
 * Pages from the CMS ("Pagini"). A published page at the address of a method or hub replaces that
 * page's text in its own layout (pages/method.tsx, content-routes.tsx); at the address of another
 * content page (first visit, FAQ…) or at a new address it is shown here, as a plain page.
 */
const KINDS = new Set<string>([
	"what",
	"session",
	"measured",
	"for",
	"not-for",
	"duration",
	"where",
	"more",
]);
const isKind = (k: string): k is RichKind => KINDS.has(k);
const same = (s: string) => ({ ro: s, en: s });

/** A CMS page as the rich layout reads it: the page is already in one language, so both are it. */
export function richOf(p: SitePage): RichPage {
	return {
		seoTitle: same(p.seoTitle),
		seoDescription: same(p.seoDescription),
		lead: same(p.lead),
		sections: p.sections.map((s) => ({
			kind: isKind(s.kind) ? s.kind : "more",
			id: s.anchor,
			...(s.eyebrow === "" ? {} : { eyebrow: same(s.eyebrow) }),
			h2: same(s.heading),
			paras: s.paras.map(same),
			...(s.list.length > 0 ? { list: s.list.map(same), ordered: s.ordered } : {}),
			...(s.photo === null
				? {}
				: {
						photo: {
							src: s.photo.src,
							width: s.photo.width,
							height: s.photo.height,
							alt: same(s.photo.alt),
						},
					}),
		})),
		faq: p.faq.map((f) => ({ q: same(f.q), a: same(f.a) })),
		links: p.links.map((l) => ({ label: same(l.label), href: l.href })),
		nextStep: same(p.nextStep),
	};
}

/** The CMS's page at this address as the rich layout reads it, if one is published. */
export function cmsRich(
	path: string,
	locale: Locale,
): { title: string; eyebrow: string; page: RichPage } | null {
	const p = cmsPage(path, locale);
	return p === null ? null : { title: p.title, eyebrow: p.eyebrow, page: richOf(p) };
}

export function CmsPageView(props: {
	locale: Locale;
	theme: Theme;
	origin: string;
	page: SitePage;
}): JSX.Element {
	const { locale, page } = props;
	const rich = richOf(page);
	return (
		<PageShell
			{...props}
			path={page.path}
			title={page.title}
			eyebrow={page.eyebrow}
			lead={page.lead}
			seoTitle={page.seoTitle}
			description={page.seoDescription}
			jsonLd={richJsonLd(locale, page.path, page.seoTitle, page.seoDescription, rich)}
		>
			<RichBody locale={locale} page={rich} />
			<Closing locale={locale} />
		</PageShell>
	);
}

/** The CMS's page at the request's address in this language, rendered, or null. */
export function cmsResponse(
	c: Context,
	locale: Locale,
	path: string,
): Response | Promise<Response> | null {
	const page = cmsPage(path, locale);
	if (page === null) return null;
	return c.html(
		<CmsPageView
			locale={locale}
			theme={themeFrom(getCookie(c, "theme"))}
			origin={new URL(c.req.url).origin}
			page={page}
		/>,
	);
}

/**
 * New pages: any address the site does not serve itself, under this language's prefix. Registered
 * after every other route, so it never shadows one; the Romanian prefix leaves `/en/…` alone.
 */
export function registerCmsPages(app: Hono, locale: Locale, prefix: string): void {
	app.get(`${prefix}/*`, async (c, next) => {
		const path = c.req.path.slice(prefix.length);
		if (prefix === "" && (path === "/en" || path.startsWith("/en/"))) return next();
		return cmsResponse(c, locale, path) ?? next();
	});
}
