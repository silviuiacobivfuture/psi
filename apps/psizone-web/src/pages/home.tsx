import type { JSX } from "hono/jsx/jsx-runtime";
import { HOME_SECTIONS } from "../content/own/home";
import type { Locale } from "../i18n";
import { Layout } from "../layout";
import { homeDoc } from "../own-docs";
import { OtherBlocks } from "../sections/blocks";
import { FromTheBlog } from "../sections/blog";
import { Closing, Footer } from "../sections/closing";
import { Header } from "../sections/header";
import { GuideSection, Hero } from "../sections/hero";
import { FaqTeaser, Programmes, Trust } from "../sections/home-extras";
import { How } from "../sections/how";
import { Hubs } from "../sections/hubs";
import { Methods, Team } from "../sections/methods-team";
import { PricesTeaser } from "../sections/prices";
import type { Theme } from "../theme";

export function HomePage({
	locale,
	theme,
	origin,
}: {
	locale: Locale;
	theme: Theme;
	origin: string;
}): JSX.Element {
	const doc = homeDoc(locale);
	const other: Locale = locale === "ro" ? "en" : "ro";
	const otherHref = other === "ro" ? "/" : "/en";
	return (
		<Layout
			locale={locale}
			theme={theme}
			title={doc.seoTitle}
			description={doc.seoDescription}
			alternate={{ locale: other, href: `${origin}${otherHref}` }}
		>
			<Header locale={locale} otherHref={otherHref} theme={theme} />
			<main id="continut">
				<Hero locale={locale} doc={doc} />
				<GuideSection locale={locale} doc={doc} />
				<Trust locale={locale} doc={doc} />
				<Hubs locale={locale} doc={doc} />
				<How locale={locale} doc={doc} />
				<Methods locale={locale} doc={doc} />
				<Programmes locale={locale} doc={doc} />
				<PricesTeaser locale={locale} doc={doc} />
				<Team locale={locale} doc={doc} />
				<FaqTeaser locale={locale} doc={doc} />
				<FromTheBlog locale={locale} doc={doc} />
				<OtherBlocks blocks={doc.others(HOME_SECTIONS)} />
				<Closing locale={locale} />
			</main>
			<Footer locale={locale} />
		</Layout>
	);
}
