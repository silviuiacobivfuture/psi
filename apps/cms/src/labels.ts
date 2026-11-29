/**
 * The admin's field labels and the messages the server returns, in both admin languages (Payload
 * picks one per editor). Content locales (ro/en of an article) are a separate axis.
 * Ported from the stopped CMS slice; the workflow messages are new.
 */
export type Label = { ro: string; en: string };

export const L = {
	reviewEvents: {
		singular: { ro: "Eveniment de revizuire", en: "Review event" },
		plural: { ro: "Jurnal editorial", en: "Editorial log" },
	},
	knowledge: {
		singular: { ro: "Intrare de cunoștințe", en: "Knowledge entry" },
		plural: { ro: "Cunoștințe (ghid)", en: "Knowledge (guide)" },
	},
	analytics: {
		singular: { ro: "Contor zilnic", en: "Daily counter" },
		plural: { ro: "Contoare de lectură", en: "Reading counters" },
	},
	brand: { ro: "Brand", en: "Brand" },
	kind: { ro: "Tip", en: "Kind" },
	title: { ro: "Titlu", en: "Title" },
	slug: { ro: "Adresă (slug)", en: "Slug" },
	standfirst: { ro: "Șapou (max. 60 de cuvinte)", en: "Standfirst (≤ 60 words)" },
	body: { ro: "Conținut", en: "Body" },
	cover: { ro: "Imagine de copertă", en: "Cover image" },
	sources: { ro: "Surse", en: "Sources" },
	question: { ro: "Întrebare", en: "Question" },
	answer: { ro: "Răspuns (80–250 de cuvinte)", en: "Answer (80–250 words)" },
	citePath: { ro: "Pagina citată de ghid", en: "Page the guide cites" },
	aiDrafted: { ro: "Scris cu ajutorul AI", en: "Drafted with AI" },
	provenance: { ro: "Proveniența faptelor", en: "Where the facts come from" },
	provenanceEntry: { ro: "Fișier sau sursă", en: "File or source" },
	seo: { ro: "SEO (căutare și previzualizări)", en: "SEO (search and previews)" },
	seoTitle: { ro: "Titlu SEO (max. 65 de caractere)", en: "SEO title (≤ 65 characters)" },
	seoDescription: {
		ro: "Descriere SEO (70–170 de caractere)",
		en: "SEO description (70–170 characters)",
	},
	seoKeywords: {
		ro: "Cuvinte-cheie (în limba articolului)",
		en: "Keywords (in the article's language)",
	},
	seoKeyword: { ro: "Cuvânt-cheie", en: "Keyword" },
	faq: { ro: "Întrebări frecvente (max. 10)", en: "Frequently asked questions (max. 10)" },
	faqQuestion: { ro: "Întrebare", en: "Question" },
	faqAnswer: { ro: "Răspuns", en: "Answer" },
	related: { ro: "Articole înrudite (max. 8)", en: "Related articles (max. 8)" },
	relatedSlug: { ro: "Adresa (slug) articolului", en: "Article slug" },
	review: { ro: "Revizuire (pe limbă)", en: "Review (per language)" },
	workflow: { ro: "Flux editorial", en: "Editorial workflow" },
	stage: { ro: "Etapă", en: "Stage" },
	authorUser: { ro: "Scris de", en: "Written by" },
	reviewerPerson: { ro: "Revizor (semnează articolul)", en: "Reviewer (signs the article)" },
	reviewedAt: { ro: "Revizuit la", en: "Reviewed on" },
	publishedAt: { ro: "Publicat la", en: "Published on" },
	user: { ro: "Contul din CMS", en: "CMS account" },
	/** The credentials of a profile made for an account the first time it signs a text. */
	teamCredentials: { ro: "Echipa editorială", en: "Editorial team" },
} satisfies Record<string, Label | { singular: Label; plural: Label }>;

/** Validation and refusal messages returned to the editor, in the admin's language. */
export const V = {
	slug: {
		ro: "doar litere mici, cifre și cratime simple",
		en: "lowercase letters, digits and single hyphens only",
	},
	slugReserved: {
		ro: "acest slug este rezervat de rutele blogului",
		en: "this slug is reserved by the blog's routes",
	},
	standfirst: { ro: "șapoul are cel mult 60 de cuvinte", en: "the standfirst is at most 60 words" },
	seoTitle: {
		ro: "titlul SEO are cel mult 65 de caractere",
		en: "the SEO title is at most 65 characters",
	},
	seoDescription: {
		ro: "descrierea SEO are între 70 și 170 de caractere",
		en: "the SEO description is 70 to 170 characters",
	},
	answerLength: {
		ro: "un răspuns are între 80 și 250 de cuvinte",
		en: "an answer is 80 to 250 words",
	},
	citePath: {
		ro: "o cale din site, de exemplu /copii/autism",
		en: "a site-relative path such as /copii/autism",
	},
	healthSources: {
		ro: "un articol de sănătate are cel puțin o sursă",
		en: "a health article needs at least one source",
	},
	aiProvenance: {
		ro: "un text scris cu AI spune de unde vin faptele (proveniență)",
		en: "an AI-drafted text names where its facts come from (provenance)",
	},
	oneLocale: {
		ro: "salvați o singură limbă odată (?locale=ro sau ?locale=en)",
		en: "save one locale at a time (?locale=ro or ?locale=en)",
	},
	needsBrand: {
		ro: "o intrare are nevoie de un brand înainte de publicare",
		en: "an entry needs a brand before it is published",
	},
	unknownRoute: { ro: "rută de revizuire necunoscută", en: "unknown review route" },
	notReviewed: { ro: "această colecție nu este revizuită", en: "this collection is not reviewed" },
	signIn: { ro: "autentificați-vă mai întâi", en: "sign in first" },
	notesText: { ro: "notele trebuie să fie text", en: "notes must be text" },
	rejectNeedsNotes: {
		ro: "o respingere are nevoie de note pentru autor",
		en: "a rejection needs notes for the author",
	},
	noClinicalReview: {
		ro: "revizuirea clinică pe acest brand nu v-a fost acordată",
		en: "clinical review on this brand is not granted to you",
	},
	noEditorialReview: {
		ro: "aprobarea editorială (publicare) pe acest brand nu v-a fost acordată",
		en: "editorial approval (publish) on this brand is not granted to you",
	},
	noWrite: {
		ro: "scrierea pe acest brand nu v-a fost acordată",
		en: "writing on this brand is not granted to you",
	},
	noPublish: {
		ro: "publicarea pe acest brand nu v-a fost acordată",
		en: "publishing on this brand is not granted to you",
	},
	authorCannotReview: {
		ro: "autorul nu își poate revizui propriul text",
		en: "the author cannot review their own text",
	},
	notSubmittable: {
		ro: "doar o ciornă sau un text cu modificări cerute se trimite la revizuire",
		en: "only a draft or a text with changes requested goes to review",
	},
	notInReview: {
		ro: "textul nu este trimis la revizuire",
		en: "the text has not been submitted for review",
	},
} satisfies Record<string, Label>;

export type Problem = keyof typeof V;

/**
 * The fields a document may still lack before publishing, as the editor sees them (and where).
 * The reviewer's signature (`reviewer`, `reviewedAt`) is set by the approval, never filled in, so
 * the refusal speaks of the approval instead of naming those two.
 */
export const FIELD_NAMES = {
	kind: { ro: "Tip", en: "Kind" },
	standfirst: { ro: "Șapou", en: "Standfirst" },
	body: { ro: "Conținut", en: "Body" },
	author: { ro: "Autor (fila Semnătură)", en: "Author (Byline tab)" },
	authorTeam: { ro: "Echipa (fila Semnătură)", en: "Team (Byline tab)" },
	sources: { ro: "Surse (fila Surse și proveniență)", en: "Sources (Sources and provenance tab)" },
	provenance: {
		ro: "Proveniența faptelor (fila Surse și proveniență)",
		en: "Where the facts come from (Sources and provenance tab)",
	},
	price: { ro: "Preț", en: "Price" },
	reviewer: { ro: "Revizor", en: "Reviewer" },
	reviewedAt: { ro: "Data revizuirii", en: "Review date" },
} satisfies Record<string, Label>;
export type MissingField = keyof typeof FIELD_NAMES;

/** The content languages, named in the admin's language. */
export const LOCALE_NAMES = {
	ro: { ro: "română", en: "Romanian" },
	en: { ro: "engleză", en: "English" },
} satisfies Record<string, Label>;

/**
 * The publish refusal (review/refusal.ts), written for Payload's error toast: it shows the text
 * before the FIRST colon as the heading and splits the rest at every comma into a list. So the
 * heading has no colon, and no item holds a comma (lists inside an item are joined with words).
 * `{x}` is replaced by a field, a language list or a list of people.
 */
export const P = {
	head: { ro: "Nu se poate publica încă", en: "Not published yet" },
	fillIn: { ro: "completați câmpul {x}", en: "fill in {x}" },
	awaitsClinical: {
		ro: "lipsește aprobarea unui revizor clinic pentru {x}",
		en: "a clinical reviewer's approval is missing for {x}",
	},
	awaitsEditorial: {
		ro: "lipsește aprobarea unui publicator pentru {x}",
		en: "a publisher's approval is missing for {x}",
	},
	changed: {
		ro: "textul în {x} s-a schimbat după aprobare și trebuie aprobat din nou",
		en: "the {x} text changed after it was approved and needs approving again",
	},
	unsigned: {
		ro: "aprobarea nu a semnat articolul (revizor și dată) și trebuie cerută din nou",
		en: "the approval did not sign the article (reviewer and date) and must be asked for again",
	},
	missingLocale: {
		ro: "lipsește versiunea în {x} (se publică doar texte scrise în ambele limbi)",
		en: "the {x} version is missing (only texts written in both languages are published)",
	},
	noLocale: {
		ro: "nicio limbă nu are titlu (nu există ce publica)",
		en: "no language has a title (there is nothing to publish)",
	},
	stepClinical: {
		ro: "apăsați „Trimite la revizuire” în panoul Revizuire; un revizor clinic aprobă apoi fiecare limbă și semnează articolul",
		en: "press “Submit for review” in the Review panel; a clinical reviewer then approves each language and signs the article",
	},
	stepEditorial: {
		ro: "apăsați „Trimite la revizuire” în panoul Revizuire; un publicator aprobă apoi fiecare limbă",
		en: "press “Submit for review” in the Review panel; a publisher then approves each language",
	},
	inReview: {
		ro: "textul este trimis la revizuire și așteaptă aprobarea",
		en: "the text is submitted for review and awaits approval",
	},
	changesRequested: {
		ro: "revizorul a cerut modificări: corectați textul și trimiteți-l din nou la revizuire",
		en: "the reviewer asked for changes: correct the text and submit it for review again",
	},
	mayApprove: { ro: "pot aproba: {x}", en: "may approve: {x}" },
	nobodyClinical: {
		ro: "nimeni nu are încă dreptul de a aproba pe acest brand: un administrator acordă rolul „Revizor clinic”",
		en: "nobody may approve on this brand yet: an administrator grants the “Clinical reviewer” role",
	},
	nobodyEditorial: {
		ro: "nimeni nu are încă dreptul de a aproba pe acest brand: un administrator acordă rolul „Publicator”",
		en: "nobody may approve on this brand yet: an administrator grants the “Publisher” role",
	},
	and: { ro: " și ", en: " and " },
	or: { ro: " sau ", en: " or " },
} satisfies Record<string, Label>;

/** A label in the admin's language (Romanian unless English). */
export function inLanguage(label: Label, language: string): string {
	return language === "en" ? label.en : label.ro;
}

/** A refusal item in the admin's language, its `{x}` filled. */
export function sentence(key: keyof typeof P, language: string, x = ""): string {
	return inLanguage(P[key], language).replace("{x}", x);
}
/** The message for a problem in the editor's admin language (Romanian unless English). */
export function say(problem: Problem, language: string): string {
	return language === "en" ? V[problem].en : V[problem].ro;
}
