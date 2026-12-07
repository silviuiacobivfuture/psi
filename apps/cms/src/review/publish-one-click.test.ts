import { describe, expect, it } from "vitest";
import { interimAuthorizer } from "../authz/interim";
import type { Subject } from "../authz/types";
import { articleReview } from "../collections/articles";
import { offeringReview } from "../collections/offerings";
import { publishRefusals } from "./decide";
import { publishRefusalMessage } from "./refusal";
import { flattenLocale, LOCALES, type Locale } from "./spec";

/**
 * Publishing is one click (owner, 29 Nov 2026): whoever holds `publish` on the brand publishes an
 * article — a health article included — with no review, no approval and no "someone else
 * approves your text" rule; whoever does not hold it is still refused (gate.ts asks `publish`
 * before anything else). These are the gate's own decisions: the rule (articleReview: required,
 * missing), the per-language refusals, and the manifest's roles through the interim adapter.
 */

/** A health article in both languages, never submitted, never approved, nobody's reviewer. */
const stored = (patch: Record<string, unknown> = {}): Record<string, unknown> => ({
	id: 77,
	brand: "psizone",
	kind: "health",
	topic: "autism",
	slug: "un-articol",
	title: { ro: "Un articol", en: "An article" },
	standfirst: { ro: "Pe scurt.", en: "In short." },
	body: [{ id: "b1", blockType: "paragraph", text: { ro: "Text.", en: "Text." } }],
	sources: [{ id: "s1", label: { ro: "Sursă", en: "Source" }, href: "https://example.test" }],
	author: 9,
	authorUser: 1,
	reviewer: null,
	reviewedAt: null,
	workflow: { stage: "draft", submittedBy: 1 },
	review: { ro: { state: "pending" }, en: { state: "pending" } },
	...patch,
});

const inLocales = (doc: Record<string, unknown>) =>
	LOCALES.map((locale: Locale) => {
		const flat = flattenLocale(doc, locale);
		return { locale, doc: typeof flat === "object" && flat !== null ? { ...flat } : {} };
	});

/** What the gate weighs once `publish` is held: missing fields and per-language refusals. */
function verdict(doc: Record<string, unknown>) {
	const ro = inLocales(doc)[0]?.doc ?? {};
	return {
		missing: articleReview.missing(ro),
		refusals: publishRefusals(articleReview, inLocales(doc)),
	};
}

describe("an article needs no review to be published", () => {
	it("a health article nobody reviewed or approved is publishable", () => {
		expect(articleReview.required(stored())).toBe(false);
		expect(verdict(stored())).toEqual({ missing: [], refusals: [] });
	});
	it("so is one sent to review and half approved (a stale approval refuses nothing)", () => {
		const doc = stored({
			workflow: { stage: "in_review", submittedBy: 1 },
			review: {
				ro: { state: "approved", approvedHash: "stale" },
				en: { state: "changes_requested" },
			},
		});
		expect(verdict(doc)).toEqual({ missing: [], refusals: [] });
	});
	it("an editorial article and a price need no review either", () => {
		expect(articleReview.required(stored({ kind: "editorial" }))).toBe(false);
		expect(offeringReview.required({})).toBe(false);
	});
});

describe("what the blog needs is still checked, and said without any review", () => {
	it("a health article without sources is publishable (sources are information, 1 Dec 2026)", () => {
		expect(verdict(stored({ sources: [] }))).toEqual({ missing: [], refusals: [] });
	});
	it("an article not yet translated into English is publishable (it reads in Romanian)", () => {
		expect(verdict(stored({ title: { ro: "Un articol" } })).refusals).toEqual([]);
	});
	it("an article with no Romanian text is still refused: Romanian is the reference", () => {
		const doc = stored({ title: { en: "An article" } });
		const refusals = publishRefusals(articleReview, inLocales(doc));
		expect(refusals).toEqual([{ locale: "ro", reason: "missing-locale" }]);
		const message = publishRefusalMessage(
			{ missing: [], refusals, clinical: true, stage: "draft", approvers: ["Cineva"] },
			"ro",
		);
		expect(message).not.toMatch(/revizor|aprob|revizuire/i);
	});
});

describe("only whoever holds publish on the brand may publish", () => {
	const auth = interimAuthorizer(
		[
			"admin@psi.test=cms:admin",
			"publisher@psi.test=cms:publisher@psizone",
			"editor@psi.test=cms:editor@psizone",
			"reader@psi.test=cms:reader@psizone",
			"reviewer@psi.test=cms:clinical_reviewer@psizone",
			"elsewhere@psi.test=cms:publisher@hemisync",
		].join(";"),
		() => undefined,
	);
	const person = (email: string): Subject => ({ userId: "1", sub: "s", email, groups: [] });
	const mayPublish = async (email: string) =>
		(await auth.brands(person(email), "publish")).includes("psizone");

	it.each([
		["the administrator (every psi account)", "admin@psi.test"],
		["a publisher of the brand", "publisher@psi.test"],
	])("%s may", async (_who, email) => {
		expect(await mayPublish(email)).toBe(true);
	});
	it.each([
		["an editor (writes drafts, does not publish)", "editor@psi.test"],
		["a reader", "reader@psi.test"],
		["a clinical reviewer without publish", "reviewer@psi.test"],
		["a publisher of another brand only", "elsewhere@psi.test"],
		["someone with no role", "nobody@psi.test"],
	])("%s may not", async (_who, email) => {
		expect(await mayPublish(email)).toBe(false);
	});
});
