import type { GuideLabels } from "@psi/ui";
import { editorialPolicyLink } from "./content/editorial-policy";
import { ESTATE } from "./estate";
import { guideCopy } from "./guide-copy";
import { at, type Locale } from "./i18n";
import { m } from "./paraglide/messages.js";

/**
 * The Blog's words for the guide's answer region. A refusal points to how articles are written
 * and reviewed. The crisis copy is fixed and factual, never generated: 112.
 */
export function guideLabels(locale: Locale): GuideLabels {
	const o = at(locale);
	const copy = guideCopy(locale);
	return {
		thinking: m.guide_thinking({}, o),
		stages: {
			searching: m.guide_stage_searching({}, o),
			checking: m.guide_stage_checking({}, o),
		},
		retry: m.guide_retry({}, o),
		dropped: m.guide_dropped({}, o),
		unanswered: m.guide_unanswered({}, o),
		footer: m.guide_footer({}, o),
		// How we write and review while it is published; until then, the clinic's contact page.
		contact: editorialPolicyLink(locale) ?? {
			label: m.guide_contact({}, o),
			href: `${ESTATE.psizone}${locale === "en" ? "/en" : ""}/contact`,
		},
		reviewedBy: (name, date) => m.guide_reviewed_by({ name, date }, o),
		refusals: {
			crisis: <p class="font-semibold">{m.guide_refusal_crisis({}, o)}</p>,
			out_of_scope: copy.outOfScope,
			injection: m.guide_refusal_injection({}, o),
			abuse: m.guide_refusal_abuse({}, o),
			rate_limited: m.guide_refusal_rate_limited({}, o),
			exchange_limit: copy.exchangeLimit,
			no_content: m.guide_refusal_no_content({}, o),
			unavailable: m.guide_refusal_unavailable({}, o),
		},
	};
}
