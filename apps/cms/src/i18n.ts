import { en } from "@payloadcms/translations/languages/en";
import { ro } from "@payloadcms/translations/languages/ro";
import { knowledgeEn, knowledgeRo } from "./i18n-knowledge";
import { platformEn, platformRo } from "./i18n-platform";
import { schedulingEn, schedulingRo } from "./i18n-scheduling";
import { studioEn, studioRo } from "./i18n-studio";

/** cms's own interface strings, beside Payload's (which come in Romanian and English). */
const roStrings = {
	signInWithDirectory: "Intră cu contul Psi",
	signOut: "Ieși din contul Psi",
	navReview: "Coada de revizuire",
	navAnalytics: "Lectură și ghid",
	brandAll: "Toate aplicațiile",
	brandFilter: "Aplicație",
	reviewTitle: "Revizuire",
	stage_draft: "Ciornă",
	stage_in_review: "În revizuire",
	stage_changes_requested: "Modificări cerute",
	stage_approved: "Aprobat",
	state_pending: "în așteptare",
	state_changes_requested: "modificări cerute",
	state_approved: "aprobat",
	stale: "textul s-a schimbat după aprobare",
	clinicalGate: "Sănătate: aprobă un revizor clinic",
	editorialGate: "Editorial: aprobă un publicator",
	submit: "Trimite la revizuire",
	approve: "Aprobă",
	reject: "Cere modificări",
	notes: "Note pentru autor",
	notesRequired: "O respingere are nevoie de note.",
	publishHint:
		"Aprobat în ambele limbi: îl poate publica un publicator (butonul „Publică pe site”).",
	saveDraft: "Salvează ciorna",
	draftSaved: "Ciorna este salvată.",
	publishAction: "Publică pe site",
	publishedDone: "Publicat pe site.",
	draftKept:
		"Ciorna este salvată. Doar publicarea a fost refuzată; motivul este în mesajul de mai sus.",
	fieldToFill:
		"Ciorna este salvată. Completați câmpul marcat cu roșu, apoi apăsați din nou „Publică pe site”.",
	goToField: "Arată câmpul",
	approvers: "Pot aproba",
	noApprovers: "Nimeni nu are încă dreptul de a aproba acest text.",
	authorHint: "Textul tău: îl revizuiește altcineva.",
	saveFirst: "Salvează documentul o dată, apoi îl poți trimite la revizuire.",
	history: "Jurnal",
	action_submit: "trimis la revizuire",
	action_approve: "aprobat",
	action_reject: "modificări cerute",
	action_publish: "publicat",
	action_unpublish: "retras",
	action_invalidate: "aprobare anulată",
	action_delete: "șters",
	failed: "Acțiunea a fost refuzată",
	queueTitle: "Coada de revizuire",
	queueIntro:
		"Textele trimise la revizuire, cele cu modificări cerute și cele aprobate, încă nepublicate. Vezi doar brandurile la care ai acces.",
	queueEmpty: "Nimic de revizuit acum.",
	colTitle: "Titlu",
	colBrand: "Brand",
	colKind: "Tip",
	colStage: "Etapă",
	colLocales: "Limbi",
	colSubmitted: "Trimis",
	colPreview: "Previzualizare",
	openPreview: "Deschide",
	kind_health: "sănătate",
	kind_editorial: "editorial",
	kind_knowledge: "cunoștințe",
	analyticsTitle: "Lectură și ghid",
	analyticsIntro:
		"Contoare zilnice, fără cookie-uri și fără date personale: nicio adresă IP, niciun identificator, nimic despre cititor. Cititorii cu Do-Not-Track sau GPC nu sunt numărați.",
	analyticsEmpty: "Nicio citire numărată în această perioadă.",
	period: "Ultimele 30 de zile",
	views: "Citiri",
	readThrough: "Citit până la capăt",
	byArticle: "Pe articol",
	byBrand: "Pe brand",
	topTopics: "Teme",
	perDay: "Citiri pe zi",
	depth: "Adâncimea lecturii",
	guide: "Ghidul",
	guideAsked: "Întrebări puse",
	guideUnanswered: "Fără răspuns (nimic în cunoștințe)",
	guideUptake: "Invitația ghidului",
	guideOpened: "Deschideri",
	guideNudgeShown: "Invitații afișate",
	guideNudgeClicked: "Invitații accesate",
	guideNote:
		"Textul întrebărilor nu se păstrează: poate conține date de sănătate. Se numără doar câte au rămas fără răspuns.",
	noData: "—",
};

const enStrings: typeof roStrings = {
	signInWithDirectory: "Sign in with your Psi account",
	signOut: "Sign out of your Psi account",
	navReview: "Review queue",
	navAnalytics: "Reading and guide",
	brandAll: "All apps",
	brandFilter: "App",
	reviewTitle: "Review",
	stage_draft: "Draft",
	stage_in_review: "In review",
	stage_changes_requested: "Changes requested",
	stage_approved: "Approved",
	state_pending: "pending",
	state_changes_requested: "changes requested",
	state_approved: "approved",
	stale: "the text changed after it was approved",
	clinicalGate: "Health: a clinical reviewer approves",
	editorialGate: "Editorial: a publisher approves",
	submit: "Submit for review",
	approve: "Approve",
	reject: "Request changes",
	notes: "Notes for the author",
	notesRequired: "A rejection needs notes.",
	publishHint:
		"Approved in both languages: a publisher can publish it (the “Publish on the site” button).",
	saveDraft: "Save draft",
	draftSaved: "The draft is saved.",
	publishAction: "Publish on the site",
	publishedDone: "Published on the site.",
	draftKept: "The draft is saved. Only publishing was refused; the reason is in the message above.",
	fieldToFill:
		"The draft is saved. Fill in the field marked in red, then press “Publish on the site” again.",
	goToField: "Show the field",
	approvers: "May approve",
	noApprovers: "Nobody may approve this text yet.",
	authorHint: "Your text: someone else reviews it.",
	saveFirst: "Save the document once, then you can submit it for review.",
	history: "Log",
	action_submit: "submitted for review",
	action_approve: "approved",
	action_reject: "changes requested",
	action_publish: "published",
	action_unpublish: "withdrawn",
	action_invalidate: "approval withdrawn",
	action_delete: "deleted",
	failed: "The action was refused",
	queueTitle: "Review queue",
	queueIntro:
		"Texts submitted for review, with changes requested, or approved and not yet published. You see only the brands you have access to.",
	queueEmpty: "Nothing to review right now.",
	colTitle: "Title",
	colBrand: "Brand",
	colKind: "Kind",
	colStage: "Stage",
	colLocales: "Languages",
	colSubmitted: "Submitted",
	colPreview: "Preview",
	openPreview: "Open",
	kind_health: "health",
	kind_editorial: "editorial",
	kind_knowledge: "knowledge",
	analyticsTitle: "Reading and guide",
	analyticsIntro:
		"Daily counters, no cookies and no personal data: no IP address, no identifier, nothing about the reader. Readers with Do-Not-Track or GPC are not counted.",
	analyticsEmpty: "No reading counted in this period.",
	period: "Last 30 days",
	views: "Views",
	readThrough: "Read to the end",
	byArticle: "By article",
	byBrand: "By brand",
	topTopics: "Topics",
	perDay: "Views per day",
	depth: "Read depth",
	guide: "The guide",
	guideAsked: "Questions asked",
	guideUnanswered: "Unanswered (nothing in the knowledge)",
	guideUptake: "The guide's invitation",
	guideOpened: "Opens",
	guideNudgeShown: "Nudges shown",
	guideNudgeClicked: "Nudges clicked",
	guideNote:
		"The questions' text is not kept: it may hold health data. Only how many went unanswered is counted.",
	noData: "—",
};

export const custom = {
	ro: { psi: { ...roStrings, ...platformRo, ...knowledgeRo, ...studioRo, ...schedulingRo } },
	en: { psi: { ...enStrings, ...platformEn, ...knowledgeEn, ...studioEn, ...schedulingEn } },
} as const;
export type PsiKey =
	| keyof typeof roStrings
	| keyof typeof platformRo
	| keyof typeof knowledgeRo
	| keyof typeof studioRo
	| keyof typeof schedulingRo;
export type CustomKey = `psi:${PsiKey}`;

export const i18n = {
	fallbackLanguage: "ro" as const,
	supportedLanguages: { ro, en },
	translations: custom,
};

/** A flash key from a URL is a message only if the admin knows it (checked, not cast). */
export function isPsiKey(k: string): k is PsiKey {
	return Object.hasOwn(custom.ro.psi, k);
}
