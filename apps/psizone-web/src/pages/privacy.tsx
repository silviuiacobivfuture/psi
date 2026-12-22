import type { JSX } from "hono/jsx/jsx-runtime";
import { PRIVACY, PRIVACY_PATH, PRIVACY_TITLE } from "../content/privacy";
import type { Locale } from "../i18n";
import { richJsonLd } from "../rich-seo";
import { Closing } from "../sections/closing";
import { RichBody } from "../sections/rich-body";
import type { Theme } from "../theme";
import { PageShell } from "./shell";

/** `/confidentialitate` as the site writes it, when the CMS has no published page there. */
export function PrivacyPage(props: { locale: Locale; theme: Theme; origin: string }): JSX.Element {
	const { locale } = props;
	return (
		<PageShell
			{...props}
			path={PRIVACY_PATH}
			title={PRIVACY_TITLE[locale]}
			lead={PRIVACY.lead[locale]}
			seoTitle={PRIVACY.seoTitle[locale]}
			description={PRIVACY.seoDescription[locale]}
			jsonLd={richJsonLd(
				locale,
				PRIVACY_PATH,
				PRIVACY.seoTitle[locale],
				PRIVACY.seoDescription[locale],
				PRIVACY,
			)}
		>
			<RichBody locale={locale} page={PRIVACY} />
			<Closing locale={locale} />
		</PageShell>
	);
}
