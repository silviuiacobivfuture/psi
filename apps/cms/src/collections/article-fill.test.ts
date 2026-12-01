import { EDITORIAL_TEAM } from "@psi/content";
import { describe, expect, it } from "vitest";
import type { FillContext } from "../review/spec";
import { articleFill, standfirstFrom, uniqueSlug } from "./article-fill";

/**
 * What publishing fills in by itself (owner, 1 Dec 2026: "stop with the validations"): only empty
 * fields, only with what the CMS can know, and nothing else touched.
 */
function ctx(locale: "ro" | "en" = "ro", profile: string | number | null = 5) {
	const calls: string[] = [];
	const c: FillContext = {
		locale,
		async byline() {
			calls.push("byline");
			return profile;
		},
	};
	return { c, calls };
}

const p = (text: string) => ({ id: "b", blockType: "p", text });
const words = (n: number, w = "cuvânt") => Array.from({ length: n }, () => w).join(" ");

describe("standfirstFrom: the first paragraph's whole sentences, within 60 words", () => {
	it("takes the first paragraph's sentences while they fit", () => {
		const body = [
			{ blockType: "h2", text: "Titlu" },
			p(`${words(30)}. ${words(25)}. ${words(10)}.`),
		];
		expect(standfirstFrom(body)).toBe(`${words(30)}. ${words(25)}.`);
	});
	it("a paragraph of 60 words or fewer is taken whole", () => {
		expect(standfirstFrom([p(`Prima frază. A doua?  A  treia!`)])).toBe(
			"Prima frază. A doua? A treia!",
		);
		expect(standfirstFrom([p(words(60))])).toBe(words(60));
	});
	it("a first sentence over 60 words is cut at 60, with an ellipsis", () => {
		const s = standfirstFrom([p(`${words(80)}.`)]);
		expect(s).toBe(`${words(60)}…`);
	});
	it("skips empty paragraphs and non-paragraph blocks", () => {
		expect(standfirstFrom([{ blockType: "quote", text: "Citat." }, p("  "), p("Asta.")])).toBe(
			"Asta.",
		);
	});
	it.each([
		[[]],
		[null],
		[undefined],
		["text"],
		[[{ blockType: "list", items: [] }]],
	])("nothing to take from %j: null", (body) => {
		expect(standfirstFrom(body)).toBeNull();
	});
	it("keeps diacritics and unicode punctuation as written", () => {
		expect(standfirstFrom([p("Știi ce înseamnă? Așa…")])).toBe("Știi ce înseamnă? Așa…");
	});
});

describe("articleFill: an empty field is filled, a written one is left alone", () => {
	const health = {
		kind: "health",
		standfirst: "Scurt.",
		body: [p("Text.")],
		author: 9,
	};

	it("a complete health article: nothing filled, the byline never looked up", async () => {
		const { c, calls } = ctx();
		expect(await articleFill(health, c)).toEqual({});
		expect(calls).toEqual([]);
	});

	it.each([
		[null],
		[undefined],
		[""],
	])("a health article whose author is %j gets the byline's profile", async (author) => {
		const { c, calls } = ctx("ro", 5);
		expect(await articleFill({ ...health, author }, c)).toEqual({ author: 5 });
		expect(calls).toEqual(["byline"]);
	});

	it("no byline known (nobody signed in): the author stays empty, nothing invented", async () => {
		const { c } = ctx("ro", null);
		expect(await articleFill({ ...health, author: null }, c)).toEqual({});
	});

	it("an editorial article without a team is signed by the editors, in the language published", async () => {
		const editorial = { ...health, kind: "editorial", author: null };
		expect(await articleFill({ ...editorial, authorTeam: " " }, ctx("ro").c)).toEqual({
			authorTeam: EDITORIAL_TEAM.ro,
		});
		expect(await articleFill(editorial, ctx("en").c)).toEqual({
			authorTeam: EDITORIAL_TEAM.en,
		});
	});

	it("an editorial article never gets a person as author", async () => {
		const { c, calls } = ctx();
		const out = await articleFill(
			{ ...health, kind: "editorial", author: null, authorTeam: "Noi" },
			c,
		);
		expect(out).toEqual({});
		expect(calls).toEqual([]);
	});

	it("a team that is written is kept", async () => {
		const out = await articleFill(
			{ ...health, kind: "editorial", authorTeam: "Echipa Psizone" },
			ctx().c,
		);
		expect(out).toEqual({});
	});

	it("an empty standfirst is taken from the first paragraph", async () => {
		const out = await articleFill(
			{ ...health, standfirst: null, body: [p("Primul. Al doilea.")] },
			ctx().c,
		);
		expect(out).toEqual({ standfirst: "Primul. Al doilea." });
	});

	it("an empty standfirst with no paragraph stays empty (the body refusal says what to do)", async () => {
		expect(await articleFill({ ...health, standfirst: "", body: [] }, ctx().c)).toEqual({});
	});

	it("an empty kind becomes health (the field's own default), and a health author follows", async () => {
		expect(await articleFill({ ...health, kind: null, author: null }, ctx().c)).toEqual({
			kind: "health",
			author: 5,
		});
	});

	it("never touches anything else: sources, reviewer, provenance, title stay as they are", async () => {
		const doc = {
			kind: "health",
			title: "T",
			standfirst: null,
			body: [p("Unu.")],
			author: null,
			sources: [],
			reviewer: null,
			provenance: [],
			aiDrafted: true,
		};
		const out = await articleFill(doc, ctx().c);
		expect(Object.keys(out).sort()).toEqual(["author", "standfirst"]);
	});
});

describe("uniqueSlug: a slug made from the title never collides", () => {
	const takenOf = (taken: string[]) => {
		const asked: string[] = [];
		return {
			asked,
			taken: async (s: string) => {
				asked.push(s);
				return taken.includes(s);
			},
		};
	};
	it("a free slug is kept, asked once", async () => {
		const t = takenOf([]);
		expect(await uniqueSlug("semne-de-dislexie", t.taken)).toBe("semne-de-dislexie");
		expect(t.asked).toEqual(["semne-de-dislexie"]);
	});
	it("a taken one gets the next free number", async () => {
		const t = takenOf(["semne", "semne-2", "semne-3"]);
		expect(await uniqueSlug("semne", t.taken)).toBe("semne-4");
	});
	it("stays within the 80 characters of a slug, without a double dash", async () => {
		const base = `${"a".repeat(77)}-bc`;
		const t = takenOf([base]);
		const s = await uniqueSlug(base, t.taken);
		expect(s.length).toBeLessThanOrEqual(80);
		expect(s).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
		expect(s.endsWith("-2")).toBe(true);
	});
});
