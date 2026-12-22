import { MENU_GROUPS, PAGE_PATH } from "@psi/cms-client";
import { ORIGINS } from "@psi/content";
import type { CollectionConfig, TextareaField, TextField } from "payload";
import { z } from "zod";
import { brandAccess } from "../authz/access";

/**
 * Site pages ("Pagini"), psizone.ro first. A page is published at its address: at the address of a
 * page the site already has (a method, a hub) it replaces that page's text; at a new address it is
 * a new page. The site reads published pages within a minute (@psi/cms-client `createPagesClient`).
 * No clinical review: whoever may write on the brand edits, whoever may publish there publishes.
 */
export const PAGE_BRANDS = ["psizone"] as const;

const text = (name: string, ro: string, en: string, required = false): TextField => ({
	name,
	type: "text",
	localized: true,
	required,
	label: { ro, en },
});
const area = (
	name: string,
	ro: string,
	en: string,
	description?: { ro: string; en: string },
): TextareaField => ({
	name,
	type: "textarea",
	localized: true,
	label: { ro, en },
	...(description === undefined ? {} : { admin: { description } }),
});
const HasMenu = z.object({ menu: z.enum(MENU_GROUPS) });
const MENU_LABELS: Readonly<Record<(typeof MENU_GROUPS)[number], { ro: string; en: string }>> = {
	children: { ro: "Copii", en: "Children" },
	teens_adults: { ro: "Adolescenți și adulți", en: "Teenagers and adults" },
	methods: { ro: "Metode și programe", en: "Methods and programmes" },
	centre: { ro: "Centrul", en: "The centre" },
};
const HasPhoto = z.object({ photo: z.object({ src: z.string().min(1) }) });

export function validPagePath(value: unknown): true | string {
	if (typeof value !== "string" || !PAGE_PATH.test(value))
		return "Adresa începe cu / și are doar litere mici, cifre și cratime, de ex. /aplicatia-aba (prima pagină: /)";
	if (value === "/en" || value.startsWith("/en/"))
		return "Adresa nu poate începe cu /en: aceeași adresă servește și varianta în engleză.";
	return true;
}

export const Pages: CollectionConfig = {
	slug: "pages",
	labels: {
		singular: { ro: "Pagină", en: "Page" },
		plural: { ro: "Pagini", en: "Pages" },
	},
	admin: {
		useAsTitle: "title",
		defaultColumns: ["title", "path", "menu", "_status", "updatedAt"],
		// „Vezi pe site”: the page at its address on psizone.ro (published text; a draft shows once published).
		preview: (doc) => (typeof doc.path === "string" ? `${ORIGINS.psizone}${doc.path}` : null),
		description: {
			ro: "Paginile site-ului psizone.ro. O pagină publicată apare pe site în cel mult un minut, la adresa ei.",
			en: "The psizone.ro site's pages. A published page shows on the site within a minute, at its address.",
		},
	},
	versions: { drafts: true, maxPerDoc: 50 },
	access: brandAccess(PAGE_BRANDS),
	indexes: [{ fields: ["brand", "path"], unique: true }],
	fields: [
		{
			name: "brand",
			type: "select",
			required: true,
			defaultValue: "psizone",
			index: true,
			label: { ro: "Site", en: "Site" },
			options: PAGE_BRANDS.map((b) => ({ label: b, value: b })),
			admin: { position: "sidebar" },
		},
		{
			name: "path",
			type: "text",
			required: true,
			index: true,
			label: { ro: "Adresa pe site", en: "Address on the site" },
			admin: {
				position: "sidebar",
				description: {
					ro: "De ex. /aplicatia-aba sau /metode/aba; prima pagină este /. Aceeași adresă ca o pagină existentă îi înlocuiește textul.",
					en: "E.g. /aplicatia-aba or /metode/aba. The address of an existing page replaces its text.",
				},
			},
			validate: validPagePath,
		},
		{
			name: "menu",
			type: "select",
			label: { ro: "Arată în meniu", en: "Show in the menu" },
			options: MENU_GROUPS.map((g) => ({ value: g, label: MENU_LABELS[g] })),
			admin: {
				position: "sidebar",
				description: {
					ro: "Gol: pagina nu apare în meniu (se ajunge la ea prin adresă, din Google sau din linkuri).",
					en: "Empty: not in the menu (reached by its address, from Google or from links).",
				},
			},
		},
		{
			name: "menuLabel",
			type: "text",
			localized: true,
			label: { ro: "Numele în meniu (opțional)", en: "Name in the menu (optional)" },
			admin: {
				position: "sidebar",
				condition: (_: unknown, sibling: unknown) => HasMenu.safeParse(sibling).success,
				description: { ro: "Gol: titlul paginii.", en: "Empty: the page's title." },
			},
		},
		{
			name: "menuOrder",
			type: "number",
			label: { ro: "Poziția în grup", en: "Position in the group" },
			admin: {
				position: "sidebar",
				condition: (_: unknown, sibling: unknown) => HasMenu.safeParse(sibling).success,
				description: {
					ro: "Paginile voastre apar la finalul grupului, de la numărul mic la cel mare.",
					en: "Your pages come at the end of the group, lowest number first.",
				},
			},
		},
		{
			...text("eyebrow", "Supratitlu (opțional)", "Eyebrow (optional)"),
			admin: {
				description: {
					ro: "Rândul mic de deasupra titlului, de ex. „Cum începem”.",
					en: "The small line above the title.",
				},
			},
		},
		text("title", "Titlu", "Title", true),
		area("lead", "Introducere", "Lead"),
		area("summary", "Rezumat pe carduri (opțional)", "Card summary (optional)", {
			ro: "Textul scurt de pe cardurile care duc la pagină (de ex. pe prima pagină). Gol: textul de acum.",
			en: "The short text on the cards that lead to the page. Empty: today's text.",
		}),
		{
			name: "sections",
			type: "array",
			label: { ro: "Secțiuni", en: "Sections" },
			labels: {
				singular: { ro: "Secțiune", en: "Section" },
				plural: { ro: "Secțiuni", en: "Sections" },
			},
			admin: { initCollapsed: true },
			fields: [
				text("eyebrow", "Supratitlu (opțional)", "Eyebrow (optional)"),
				text("heading", "Subtitlu", "Heading"),
				area("text", "Text", "Text", {
					ro: "Un rând liber între paragrafe.",
					en: "A blank line between paragraphs.",
				}),
				area("list", "Listă", "List", {
					ro: "Câte un punct pe rând (opțional). Un titlu cu text: „Titlu — text”.",
					en: "One item per line (optional). A title with text: „Title — text”.",
				}),
				{
					name: "ordered",
					type: "checkbox",
					label: { ro: "Listă numerotată", en: "Numbered list" },
				},
				{
					name: "image",
					type: "upload",
					relationTo: "media",
					label: { ro: "Imagine", en: "Image" },
				},
				{
					name: "photo",
					type: "group",
					label: { ro: "Fotografie existentă pe site", en: "Photograph already on the site" },
					admin: {
						condition: (_: unknown, sibling: unknown) => HasPhoto.safeParse(sibling).success,
					},
					fields: [
						{ name: "src", type: "text", label: { ro: "Adresă", en: "Address" } },
						{ name: "width", type: "number", label: { ro: "Lățime", en: "Width" } },
						{ name: "height", type: "number", label: { ro: "Înălțime", en: "Height" } },
						text("alt", "Text alternativ", "Alt text"),
					],
				},
				{
					name: "anchor",
					type: "text",
					label: { ro: "Ancoră (opțional)", en: "Anchor (optional)" },
					admin: { hidden: true },
				},
				{ name: "kind", type: "text", admin: { hidden: true } },
			],
		},
		{
			name: "faq",
			type: "array",
			label: { ro: "Întrebări frecvente", en: "FAQ" },
			labels: {
				singular: { ro: "Întrebare", en: "Question" },
				plural: { ro: "Întrebări", en: "Questions" },
			},
			admin: { initCollapsed: true },
			fields: [text("question", "Întrebare", "Question"), area("answer", "Răspuns", "Answer")],
		},
		{
			name: "links",
			type: "array",
			label: { ro: "Citește mai departe (linkuri)", en: "Read on (links)" },
			labels: {
				singular: { ro: "Link", en: "Link" },
				plural: { ro: "Linkuri", en: "Links" },
			},
			admin: { initCollapsed: true },
			fields: [
				text("label", "Text", "Label"),
				{
					name: "href",
					type: "text",
					required: true,
					label: { ro: "Adresă (/metode sau https://…)", en: "Address (/metode or https://…)" },
				},
			],
		},
		area("nextStep", "Pasul următor (înainte de butonul de programare)", "Next step"),
		{
			type: "collapsible",
			label: { ro: "Căutare (Google)", en: "Search (Google)" },
			admin: { initCollapsed: true },
			fields: [
				text("seoTitle", "Titlu în Google", "Search title"),
				area("seoDescription", "Descriere în Google", "Search description"),
			],
		},
	],
};
