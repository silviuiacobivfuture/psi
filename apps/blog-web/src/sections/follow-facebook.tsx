import { PSIZONE_FACEBOOK } from "@psi/content";
import { Button } from "@psi/ui";
import type { JSX } from "hono/jsx/jsx-runtime";
import { at, type Locale } from "../i18n";
import { m } from "../paraglide/messages.js";

/** „Urmărește-ne pe Facebook”: the centre's page, at the top of the blog and after every article. */
export function FollowFacebook({ locale }: { locale: Locale }): JSX.Element {
	return (
		<Button
			variant="outline"
			size="sm"
			arrow
			href={PSIZONE_FACEBOOK}
			attrs={{ rel: "me noopener" }}
		>
			{m.follow_facebook({}, at(locale))}
		</Button>
	);
}
