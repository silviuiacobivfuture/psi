import { EDITORIAL_POLICY } from "@psi/content";
import type { Locale } from "../i18n";
import { routes } from "../routes";
import { findArticle } from "./articles";

/** How we write and review: the article lives in `@psi/content`, with every other article. */
export { EDITORIAL_POLICY };

/**
 * The link to how we write and review, while that page is one this site serves. A draft is 404 on
 * a public host, so no link points at it until it is published.
 */
export function editorialPolicyLink(locale: Locale): { label: string; href: string } | undefined {
	if (findArticle(EDITORIAL_POLICY.slug) === undefined) return undefined;
	return {
		label: EDITORIAL_POLICY.title[locale],
		href: routes.article(locale, EDITORIAL_POLICY.slug),
	};
}
