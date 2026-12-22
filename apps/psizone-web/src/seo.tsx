import {
	breadcrumbJsonLd,
	type JsonLdNode,
	localisedPage,
	OG_LOCALE,
	type OrganizationFacts,
	organizationJsonLd,
	pageName,
	pagePaths,
	SeoHead,
	servedEntries,
	sitemapXml,
	themeColor,
	webSiteJsonLd,
} from "@psi/ui";
import type { Hono } from "hono";
import type { JSX } from "hono/jsx/jsx-runtime";
import { cmsPagePaths } from "./cms";
import { ESTATE, SITE, siteNames } from "./estate";
import { at, type Locale } from "./i18n";
import { m } from "./paraglide/messages.js";
import { phones, postalAddress, socialLinks } from "./site-settings";
import type { Theme } from "./theme";

const ORIGIN = ESTATE[SITE];

/** The preview image of every page (1200×630, the Psizone lockup), absolute for link previews. */
export const OG_IMAGE_PATH = "/assets/brand/psizone-og.png";

/** Where the centre is on the map (LANSARE-8). */
const GEO = { "@type": "GeoCoordinates", latitude: 45.4332335, longitude: 28.0405876 } as const;

/**
 * Psizone's public facts, exactly as the live psizone.ro/contact published them (read 2026-11-11,
 * docs/plans/psizone-web.md §0.5), with the phones, address and social profiles the owners set in
 * the CMS (site-settings.ts; unset = these), the map point and the name people search it by
 * (LANSARE-8). No postal code, hours or legal name exist yet.
 */
function organization(): JsonLdNode {
	const facts: OrganizationFacts = {
		type: "MedicalClinic",
		name: "Psizone",
		url: `${ORIGIN}/`,
		telephones: phones().map((p) => p.tel),
		address: postalAddress(),
		taxID: "39469941",
	};
	// `organizationJsonLd` has no social, map or image field yet; schema.org's are these.
	const sameAs = socialLinks().map((s) => s.url);
	const org = {
		...organizationJsonLd(facts),
		alternateName: "Centrul PsiZone Galați",
		image: `${ORIGIN}${OG_IMAGE_PATH}`,
		geo: GEO,
	};
	return sameAs.length === 0 ? org : { ...org, sameAs };
}

/** canonical, hreflang, Open Graph, Twitter, theme-color and JSON-LD for one page. */
export function SiteHead({
	locale,
	theme,
	title,
	description,
	alternate,
	extraJsonLd = [],
}: {
	locale: Locale;
	theme: Theme;
	title: string;
	description: string;
	alternate: { locale: Locale; href: string };
	/** Page-specific structured data (FAQPage, MedicalWebPage), after the breadcrumb. */
	extraJsonLd?: ReadonlyArray<JsonLdNode>;
}): JSX.Element {
	const page = localisedPage(ORIGIN, locale, alternate);
	const name = siteNames(locale)[SITE];
	const org = organization();
	const crumbs = breadcrumbJsonLd([
		{ name, url: page.home },
		{ name: pageName(title, name), url: page.canonical },
	]);
	const jsonLd: JsonLdNode[] = page.isHome
		? [webSiteJsonLd({ name, url: `${ORIGIN}/`, inLanguage: ["ro", "en"] }), org]
		: page.path.endsWith("/contact")
			? [org, crumbs]
			: [crumbs, ...extraJsonLd];
	return (
		<SeoHead
			title={title}
			description={description}
			canonical={page.canonical}
			alternates={page.alternates}
			siteName={name}
			ogLocale={OG_LOCALE[locale] ?? locale}
			ogLocaleAlternates={[OG_LOCALE[alternate.locale] ?? alternate.locale]}
			themeColor={themeColor(theme)}
			image={{ url: `${ORIGIN}${OG_IMAGE_PATH}`, alt: m.launch_og_image_alt({}, at(locale)) }}
			jsonLd={jsonLd}
		/>
	);
}

/**
 * `/sitemap.xml`: every page the app serves, in both languages, as each page's own head
 * describes it (canonical + hreflang, so translated slugs pair exactly); redirects, 404s and
 * noindex pages are left out.
 */
export async function sitemap(app: Hono): Promise<string> {
	// The CMS's new pages too, in both languages (the coded ones are among the routes already).
	const cms = cmsPagePaths().flatMap((p) => [p, p === "/" ? "/en" : `/en${p}`]);
	return sitemapXml(await servedEntries(app, [...new Set([...pagePaths(app), ...cms])]));
}
