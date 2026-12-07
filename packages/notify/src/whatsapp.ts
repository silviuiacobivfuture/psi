import type { EventId } from "./apps";
import type { Meta } from "./render";
import type { Params } from "./words";

/**
 * WhatsApp lets a business START a conversation only with a message template Meta has approved (category UTILITY for a
 * reminder); free text is refused outside the 24 hours after the person last wrote. So every event that offers the
 * `whatsapp` channel names its template here, and what it sends is only the template's name, language and the values of
 * its numbered parameters, in order. The template's wording lives in Meta's WhatsApp Manager, registered exactly as
 * `apps/scheduling-api/README.md` ("WhatsApp") gives it; a change of wording is a new template there and a new `name` here.
 *
 * No parameter is ever the therapist (INBUNATATI-2): the reminder names the clinic, the date, the time and the address.
 */
export interface WhatsAppTemplate {
	/** The template's name as registered with Meta (lowercase, digits and `_`). */
	readonly name: string;
	/** The template's language code as registered (`ro`). */
	readonly language: "ro";
	/** The values of `{{1}}`, `{{2}}`, … in order. */
	readonly parameters: (params: Params, meta: Meta) => ReadonlyArray<string>;
}

export const WHATSAPP_TEMPLATES: Readonly<Partial<Record<EventId, WhatsAppTemplate>>> = {
	"reminder.day_before": {
		name: "programare_reminder_24h",
		language: "ro",
		// „Bună ziua! Vă reamintim programarea la {{1}}: {{2}}, ora {{3}}, la adresa {{4}}. …"
		parameters: (params, meta) => [meta.brandName, params.date, params.time, meta.place.address],
	},
};

/** A WhatsApp Cloud API template parameter is one line of plain text (no line breaks, tabs or runs of spaces). */
const clean = (value: string): string => value.replace(/\s+/g, " ").trim();

/**
 * What Novu's `whatsapp-business` provider is given for one message: the Cloud API's `template` body. The provider
 * merges it over its own payload, so the message is the template and never the step's text.
 */
export function whatsappTemplateBody(
	template: WhatsAppTemplate,
	params: Params,
	meta: Meta,
): {
	type: "template";
	template: {
		name: string;
		language: { code: string };
		components: Array<{ type: "body"; parameters: Array<{ type: "text"; text: string }> }>;
	};
} {
	return {
		type: "template",
		template: {
			name: template.name,
			language: { code: template.language },
			components: [
				{
					type: "body",
					parameters: template
						.parameters(params, meta)
						.map((text) => ({ type: "text", text: clean(text) })),
				},
			],
		},
	};
}
