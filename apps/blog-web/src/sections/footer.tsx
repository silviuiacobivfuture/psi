import { EstateRow } from "@psi/ui";
import type { JSX } from "hono/jsx/jsx-runtime";
import { editorialPolicyLink } from "../content/editorial-policy";
import { estateRow } from "../estate";
import { at, type Locale } from "../i18n";
import { m } from "../paraglide/messages.js";
import { routes } from "../routes";

export function Footer({ locale }: { locale: Locale }): JSX.Element {
	const o = at(locale);
	const policy = editorialPolicyLink(locale);
	return (
		<footer class="mt-24 border-t border-line-strong">
			<div class="mx-auto max-w-[1200px] px-4 py-14 sm:px-6">
				<div class="space-y-4">
					<p class="bl-wordmark text-ink">{m.masthead_title({}, o)}</p>
					<p class="max-w-sm text-body-sm text-ink-muted">{m.footer_tagline({}, o)}</p>
					<p class="flex flex-wrap gap-x-6 gap-y-2 text-body-sm text-ink-muted">
						{policy === undefined ? null : (
							<a
								class="underline decoration-line-strong underline-offset-4 hover:text-ink hover:decoration-glow-1"
								href={policy.href}
							>
								{m.footer_policy({}, o)}
							</a>
						)}
						<a
							class="underline decoration-line-strong underline-offset-4 hover:text-ink hover:decoration-glow-1"
							href={routes.rss(locale)}
						>
							{m.footer_rss({}, o)}
						</a>
					</p>
				</div>
			</div>
			<EstateRow
				class="mx-auto max-w-[1200px] px-4 pb-6 sm:px-6"
				label={m.estate_label({}, o)}
				links={estateRow(locale)}
			/>
			<p class="mx-auto max-w-[1200px] px-4 pb-10 font-mono text-[12px] text-ink-muted sm:px-6">
				{m.footer_rights({ year: String(new Date().getFullYear()) }, o)}
			</p>
		</footer>
	);
}
