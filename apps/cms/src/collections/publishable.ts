import { z } from "zod";
import type { MissingField } from "../labels";

/** The parts of an article (one locale) the publishing rule reads. */
export interface ArticleDraft {
	kind?: "editorial" | "health" | null;
	standfirst?: string | null;
	body?: ReadonlyArray<unknown> | null;
	authorTeam?: string | null;
	author?: unknown;
}

const present = (v: unknown): boolean =>
	v !== undefined && v !== null && !(typeof v === "string" && v.trim() === "");

/**
 * What an article still lacks before it may be published: only what the blog cannot show it
 * without (@psi/content's schema). Every published article has a standfirst and a body; a health
 * article a named author, an editorial one a team. Publishing fills the kind, the author, the team
 * and the standfirst (from the first paragraph) by itself before asking (article-fill.ts), so in
 * the normal path only an empty body is left to refuse. Sources, a clinical reviewer and an
 * AI-drafted text's provenance are information, never conditions (owner, 29 Nov and 1 Dec 2026).
 * Returns the missing fields' names; empty = publishable. The publication date is stamped on
 * first publication.
 */
export function missingForPublish(a: ArticleDraft): MissingField[] {
	const out: MissingField[] = [];
	if (!present(a.kind)) out.push("kind");
	if (!present(a.standfirst)) out.push("standfirst");
	if (!a.body || a.body.length === 0) out.push("body");
	if (a.kind === "health" && !present(a.author)) out.push("author");
	if (a.kind === "editorial" && !present(a.authorTeam)) out.push("authorTeam");
	return out;
}

const Draft = z
	.object({
		kind: z.enum(["editorial", "health"]).nullish(),
		standfirst: z.string().nullish(),
		body: z.array(z.unknown()).nullish(),
		authorTeam: z.string().nullish(),
		author: z.unknown(),
	})
	.passthrough();

/** A stored single-locale document as the rule reads it; anything malformed lacks everything. */
export function asArticleDraft(doc: unknown): ArticleDraft {
	const r = Draft.safeParse(doc);
	return r.success ? r.data : {};
}
