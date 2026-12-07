import { EDITORIAL_TEAM, STANDFIRST_MAX_WORDS } from "@psi/content";
import { z } from "zod";
import type { FillContext } from "../review/spec";

const present = (v: unknown): boolean =>
	v !== undefined && v !== null && !(typeof v === "string" && v.trim() === "");

const Paragraph = z.object({ blockType: z.literal("p"), text: z.string() }).passthrough();

/**
 * A standfirst taken from the article's first paragraph: its whole sentences while they fit in
 * the blog's 60 words, or its first 60 words and an ellipsis when the first sentence alone is
 * longer. Null when the body has no written paragraph.
 */
export function standfirstFrom(body: unknown): string | null {
	const blocks = Array.isArray(body) ? body : [];
	const first = blocks
		.map((b) => Paragraph.safeParse(b))
		.find((p) => p.success && p.data.text.trim() !== "");
	if (first === undefined || !first.success) return null;
	const text = first.data.text.trim().replace(/\s+/gu, " ");
	const sentences = text.match(/[^.!?…]+(?:[.!?…]+|$)/gu) ?? [text];
	let out = "";
	for (const s of sentences) {
		const next = `${out} ${s.trim()}`.trim();
		if (next.split(" ").length > STANDFIRST_MAX_WORDS) break;
		out = next;
	}
	if (out !== "") return out;
	return `${text.split(" ").slice(0, STANDFIRST_MAX_WORDS).join(" ")}…`;
}

/**
 * What publishing an article fills in by itself, so "Publică pe site" never refuses for something
 * the CMS can know (owner, 1 Dec 2026): the kind (health, the field's own default); a health
 * article's author (the writer's People profile, else the person publishing it); an editorial
 * article's team (the editors); and the standfirst, from the first paragraph. Only empty fields
 * are filled; whatever the editor wrote is kept as it is. Returns the fields to write.
 */
export async function articleFill(
	doc: Record<string, unknown>,
	ctx: FillContext,
): Promise<Record<string, unknown>> {
	const fill: Record<string, unknown> = {};
	const kind = present(doc.kind) ? doc.kind : "health";
	if (!present(doc.kind)) fill.kind = kind;
	if (kind === "health" && !present(doc.author)) {
		const author = await ctx.byline();
		if (author !== null) fill.author = author;
	}
	if (kind === "editorial" && !present(doc.authorTeam)) {
		fill.authorTeam = EDITORIAL_TEAM[ctx.locale];
	}
	if (!present(doc.standfirst)) {
		const standfirst = standfirstFrom(doc.body);
		if (standfirst !== null) fill.standfirst = standfirst;
	}
	return fill;
}

/**
 * The first free slug from `base`: itself, else `base-2`, `base-3`… An address derived from the
 * title must never refuse a save because another article already has it.
 */
export async function uniqueSlug(
	base: string,
	taken: (slug: string) => Promise<boolean>,
): Promise<string> {
	if (!(await taken(base))) return base;
	for (let n = 2; ; n++) {
		const suffix = `-${n}`;
		const candidate = `${base.slice(0, 80 - suffix.length).replace(/-+$/g, "")}${suffix}`;
		if (!(await taken(candidate))) return candidate;
	}
}
