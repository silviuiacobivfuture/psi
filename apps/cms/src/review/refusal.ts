import { FIELD_NAMES, inLanguage, LOCALE_NAMES, type MissingField, P, sentence } from "../labels";
import type { Refusal } from "./decide";
import type { Locale, Stage } from "./spec";

/** What the gate knows when it refuses to publish, to explain it. */
export interface RefusalContext {
	/** The fields the document still lacks (spec.missing). */
	missing: ReadonlyArray<MissingField>;
	/** Every per-locale reason (publishRefusals). */
	refusals: ReadonlyArray<Refusal>;
	/** A clinical reviewer approves (otherwise a publisher). */
	clinical: boolean;
	/** Where the document is in the editorial workflow. */
	stage: Stage;
	/** The people who may approve it (never its author or submitter), by name. */
	approvers: ReadonlyArray<string>;
}

/** The reviewer's signature: set by the clinical approval, never filled in by hand. */
const SIGNATURE: ReadonlyArray<MissingField> = ["reviewer", "reviewedAt"];

/** Joins without a comma (Payload's toast splits at commas): "a și b", "a sau b sau c". */
function joined(items: ReadonlyArray<string>, word: keyof typeof P, language: string): string {
	return items.join(inLanguage(P[word], language));
}

const localesOf = (rs: ReadonlyArray<Refusal>, reason: Refusal["reason"], language: string) =>
	rs
		.filter((r) => r.reason === reason)
		.flatMap((r): Locale[] => (r.locale === null ? [] : [r.locale]))
		.map((l) => inLanguage(LOCALE_NAMES[l], language));

/**
 * The publish refusal as the editor reads it, in the admin's language: a heading, then one item
 * per problem — each missing field by its visible name, which languages await whose approval, the
 * next step, and who may approve. Shaped for Payload's error toast (labels.ts `P`): the heading
 * before the only leading colon, items separated by commas, none holding a comma. It never reads
 * as a failed save — the draft is kept whether or not publishing is allowed — and never names a
 * field by its code.
 */
export function publishRefusalMessage(c: RefusalContext, language: string): string {
	return `${sentence("head", language)}: ${refusalItems(c, language).join(", ")}`;
}

/** The refusal's items, in order (each one bullet of the toast). */
export function refusalItems(c: RefusalContext, language: string): string[] {
	const items = c.missing
		.filter((f) => !SIGNATURE.includes(f))
		.map((f) => sentence("fillIn", language, inLanguage(FIELD_NAMES[f], language)));
	if (c.refusals.some((r) => r.reason === "no-locale")) items.push(sentence("noLocale", language));
	const absent = localesOf(c.refusals, "missing-locale", language);
	if (absent.length > 0)
		items.push(sentence("missingLocale", language, joined(absent, "and", language)));

	const unapproved = localesOf(c.refusals, "not-approved", language);
	const changed = localesOf(c.refusals, "changed-since-approval", language);
	const unsigned =
		unapproved.length === 0 && changed.length === 0 && c.missing.some((f) => SIGNATURE.includes(f));
	if (unapproved.length > 0) {
		const key = c.clinical ? "awaitsClinical" : "awaitsEditorial";
		items.push(sentence(key, language, joined(unapproved, "and", language)));
	}
	if (changed.length > 0)
		items.push(sentence("changed", language, joined(changed, "and", language)));
	if (unsigned) items.push(sentence("unsigned", language));
	if (unapproved.length === 0 && changed.length === 0 && !unsigned) return items;

	items.push(nextStep(c, language));
	items.push(
		c.approvers.length > 0
			? sentence("mayApprove", language, joined(c.approvers, "or", language))
			: sentence(c.clinical ? "nobodyClinical" : "nobodyEditorial", language),
	);
	return items;
}

function nextStep(c: RefusalContext, language: string): string {
	switch (c.stage) {
		case "in_review":
			return sentence("inReview", language);
		case "changes_requested":
			return sentence("changesRequested", language);
		case "draft":
		case "approved":
			return sentence(c.clinical ? "stepClinical" : "stepEditorial", language);
		default: {
			const never: never = c.stage;
			return never;
		}
	}
}

/** One refused field as Payload's form marks it: its path and what to do there. */
export interface FieldError {
	path: string;
	message: string;
}

/**
 * The refusal's fields, for Payload's form (`errors` with a `path` each): every missing field the
 * editor fills in, and the title of a language that must exist. The form marks each one (and the
 * tab holding it), and the editor is taken to the first (components/go-to-field.ts). The approval
 * refusals have no field: they are said in the message only.
 */
export function refusalFieldErrors(
	c: Pick<RefusalContext, "missing" | "refusals">,
	language: string,
): FieldError[] {
	const fields: FieldError[] = c.missing
		.filter((f) => !SIGNATURE.includes(f))
		.map((f) => ({
			path: f,
			message: sentence("fillIn", language, inLanguage(FIELD_NAMES[f], language)),
		}));
	if (c.refusals.some((r) => r.reason === "no-locale")) {
		fields.push({ path: "title", message: sentence("noLocale", language) });
	}
	const absent = localesOf(c.refusals, "missing-locale", language);
	if (absent.length > 0) {
		fields.push({
			path: "title",
			message: sentence("missingLocale", language, joined(absent, "and", language)),
		});
	}
	return fields;
}
