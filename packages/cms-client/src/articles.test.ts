import { EDITORIAL_TEAM } from "@psi/content";
import { describe, expect, it } from "vitest";
import { readCmsArticles } from "./articles";
import { articleFromPayload } from "./articles-map";

const CMS = "http://cms.test";
const both = (ro: string, en: string) => ({ ro, en });

/** A Payload REST document (`locale=all`, `depth=1`) as the CMS answers it. */
function doc(patch: Record<string, unknown> = {}): Record<string, unknown> {
	return {
		id: 7,
		slug: "semne-autism",
		brand: "psizone",
		topic: "autism",
		kind: "health",
		backlogNo: 1,
		aiDrafted: false,
		provenance: [],
		title: both("Semne", "Signs"),
		standfirst: both("Pe scurt.", "In short."),
		body: [
			{ blockType: "p", text: both("Text.", "Text.") },
			{ blockType: "list", items: [{ text: both("a", "a") }, { text: both("b", "b") }] },
		],
		sources: [{ label: both("OMS", "WHO"), href: "https://who.int" }],
		cover: { url: "/api/media/file/c.png", alt: both("Copil", "Child"), width: 800, height: 600 },
		authorTeam: null,
		author: { name: "Ana P.", credentials: both("Psiholog", "Psychologist") },
		reviewer: { name: "Dr. R", credentials: both("Medic", "Doctor") },
		reviewedAt: "2026-11-10T09:00:00.000Z",
		publishedAt: "2026-11-11T08:00:00.000Z",
		createdAt: "2026-11-01T08:00:00.000Z",
		_status: "published",
		...patch,
	};
}

describe("articleFromPayload: the CMS → blog contract", () => {
	it("maps a published health article, dates as days, the cover absolute", () => {
		const m = articleFromPayload(doc(), CMS);
		expect(m.ok).toBe(true);
		if (!m.ok || m.article.status !== "published" || m.article.kind !== "health") return;
		expect(m.article.publishedAt).toBe("2026-11-11");
		expect(m.article.reviewer).toEqual({
			name: "Dr. R",
			credentials: both("Medic", "Doctor"),
			reviewedAt: "2026-11-10",
		});
		expect(m.article.cover?.src).toBe("http://cms.test/api/media/file/c.png");
		expect(m.article.body[1]).toEqual({ type: "list", items: [both("a", "a"), both("b", "b")] });
	});

	it("maps a published health article nobody reviewed: no reviewer on the byline", () => {
		const m = articleFromPayload(doc({ reviewer: null, reviewedAt: null }), CMS);
		if (!m.ok) throw new Error(m.reason);
		expect(m.article).toMatchObject({ status: "published", kind: "health", reviewer: null });
	});

	it("publishes a health article without sources, showing none", () => {
		for (const sources of [[], null]) {
			const m = articleFromPayload(doc({ sources }), CMS);
			expect(m.ok && m.article.status === "published" && m.article.sources).toEqual([]);
		}
	});

	it("reads a text not yet translated in Romanian in English too (owner, 1 Dec 2026)", () => {
		const m = articleFromPayload(
			doc({
				title: { ro: "Semne" },
				standfirst: { ro: "Pe scurt.", en: " " },
				body: [{ blockType: "p", text: { ro: "x" } }],
			}),
			CMS,
		);
		if (!m.ok) throw new Error(m.reason);
		expect(m.article.title).toEqual({ ro: "Semne", en: "Semne" });
		expect(m.article.status === "published" && m.article.standfirst).toEqual({
			ro: "Pe scurt.",
			en: "Pe scurt.",
		});
		expect(m.article.status === "published" && m.article.body).toEqual([
			{ type: "p", text: { ro: "x", en: "x" } },
		]);
	});

	it("still refuses an article with no Romanian text (Romanian is the reference)", () => {
		expect(articleFromPayload(doc({ title: { en: "Signs" } }), CMS).ok).toBe(false);
		expect(articleFromPayload(doc({ body: [{ blockType: "p", text: { en: "x" } }] }), CMS).ok).toBe(
			false,
		);
	});

	it("refuses a standfirst over 60 words", () => {
		const long = Array.from({ length: 61 }, () => "cuvânt").join(" ");
		expect(articleFromPayload(doc({ standfirst: both(long, "Short.") }), CMS).ok).toBe(false);
	});

	it("maps a published editorial article to the team byline, no reviewer", () => {
		const m = articleFromPayload(
			doc({ kind: "editorial", authorTeam: both("Echipa", "The team"), reviewer: null }),
			CMS,
		);
		expect(m.ok && m.article.status === "published" && m.article.author).toEqual({
			team: both("Echipa", "The team"),
		});
	});

	it("signs a published editorial article nobody signed as the editors", () => {
		for (const authorTeam of [null, { ro: " " }]) {
			const m = articleFromPayload(doc({ kind: "editorial", authorTeam, reviewer: null }), CMS);
			expect(m.ok && m.article.status === "published" && m.article.author).toEqual({
				team: EDITORIAL_TEAM,
			});
		}
	});

	it("maps any unpublished text to a draft, whatever its workflow stage", () => {
		const m = articleFromPayload(doc({ _status: "draft", reviewer: null }), CMS);
		expect(m.ok && m.article.status).toBe("draft");
		expect(m.ok && m.article.status === "draft" && m.article.draftedAt).toBe("2026-11-01");
	});

	it("maps an unpublished title without a body to an in-review stub", () => {
		const m = articleFromPayload(doc({ _status: "draft", body: [] }), CMS);
		expect(m.ok && m.article.status).toBe("in-review");
	});

	it("requires provenance on an AI-drafted draft", () => {
		expect(articleFromPayload(doc({ _status: "draft", aiDrafted: true }), CMS).ok).toBe(false);
		const ok = articleFromPayload(
			doc({ _status: "draft", aiDrafted: true, provenance: [{ entry: "docs/x.md" }] }),
			CMS,
		);
		expect(ok.ok && ok.article.status === "draft" && ok.article.provenance).toEqual(["docs/x.md"]);
	});

	it("names the missing fields of the branch the document is in", () => {
		const m = articleFromPayload(doc({ _status: "draft", title: { en: "English only" } }), CMS);
		expect(m.ok).toBe(false);
		if (!m.ok) expect(m.reason).toBe("title");
	});

	it("names failing fields only, never the content", () => {
		const m = articleFromPayload(doc({ title: { en: "Secret clinic" } }), CMS);
		expect(m.ok).toBe(false);
		if (!m.ok) expect(m.reason).not.toContain("Secret");
	});
});

describe("articleFromPayload: seo, faq and related", () => {
	const seo = {
		title: both("Somnul copilului", "Child sleep"),
		description: {
			ro: "Cum se odihnește un copil și ce poți face seara, pas cu pas, fără presiune.",
			en: "How a child rests and what you can do in the evening, step by step, without pressure.",
		},
		keywords: {
			ro: [{ id: "k1", keyword: "somn copil" }],
			en: [
				{ id: "k2", keyword: "child sleep" },
				{ id: "k3", keyword: " " },
			],
		},
	};
	const faq = [
		{ q: both("De ce?", "Why?"), a: both("Pentru că.", "Because.") },
		{ q: { en: "Only English" }, a: both("x", "y") },
	];

	it("carries them to a published and to a draft article", () => {
		const extra = {
			seo,
			faq,
			related: [{ slug: "alt-articol" }, { slug: "alt-articol" }, { slug: "Bad Slug" }],
		};
		for (const patch of [
			extra,
			{ ...extra, _status: "draft", aiDrafted: true, provenance: [{ entry: "f.md" }] },
		]) {
			const m = articleFromPayload(doc(patch), CMS);
			expect(m.ok).toBe(true);
			if (!m.ok || m.article.status === "in-review") return;
			expect(m.article.seo).toEqual({
				title: seo.title,
				description: seo.description,
				keywords: { ro: ["somn copil"], en: ["child sleep"] },
			});
			expect(m.article.faq).toEqual([
				{ q: both("De ce?", "Why?"), a: both("Pentru că.", "Because.") },
			]);
			expect(m.article.related).toEqual(["alt-articol"]);
		}
	});

	it("shortens an over-long SEO title or description at a whole word, in each language", () => {
		const long = `${"cuvânt ".repeat(30)}final`;
		const m = articleFromPayload(
			doc({
				seo: {
					...seo,
					title: both(long, "Short"),
					description: both(long, long),
				},
			}),
			CMS,
		);
		const s = m.ok && m.article.status === "published" ? m.article.seo : null;
		expect(s?.title.en).toBe("Short");
		expect(s?.title.ro.length).toBeLessThanOrEqual(65);
		expect(s?.title.ro.endsWith("cuvânt…")).toBe(true);
		expect(s?.description.ro.length).toBeLessThanOrEqual(170);
		expect(s?.description.en.endsWith("…")).toBe(true);
	});

	it("an older document has none, and an incomplete seo or a too-short description does not drop the article", () => {
		const old = articleFromPayload(doc(), CMS);
		expect(old.ok && old.article.status === "published" && old.article.seo).toBeNull();
		expect(old.ok && old.article.status === "published" && old.article.faq).toEqual([]);
		for (const bad of [
			{ ...seo, keywords: { ro: [], en: [] } },
			{ ...seo, description: both("scurt", "scurt") },
			{ title: seo.title },
		]) {
			const m = articleFromPayload(doc({ seo: bad }), CMS);
			expect(m.ok && m.article.status === "published" && m.article.seo).toBeNull();
		}
	});

	it("keeps ten questions and eight related slugs at most", () => {
		const many = Array.from({ length: 12 }, (_, i) => ({
			q: both(`q${i}`, `q${i}`),
			a: both("a", "a"),
		}));
		const slugs = Array.from({ length: 10 }, (_, i) => ({ slug: `a-${i}` }));
		const m = articleFromPayload(doc({ faq: many, related: slugs }), CMS);
		expect(
			m.ok && m.article.status === "published" && [m.article.faq.length, m.article.related.length],
		).toEqual([10, 8]);
	});
});

describe("readCmsArticles", () => {
	it("asks anonymously for published versions only, pages, and keeps the rejects apart", async () => {
		const urls: string[] = [];
		const fake: typeof fetch = async (input, init) => {
			const url = String(input);
			urls.push(url);
			expect(new Headers(init?.headers).get("authorization")).toBeNull();
			const page = new URL(url).searchParams.get("page");
			const body =
				page === "1"
					? { docs: [doc()], hasNextPage: true, nextPage: 2 }
					: {
							docs: [doc({ id: 8, slug: "x", title: { en: "No Romanian" } })],
							hasNextPage: false,
						};
			return new Response(JSON.stringify(body), { status: 200 });
		};
		const r = await readCmsArticles({ cmsUrl: CMS, drafts: false, fetch: fake });
		expect(r.articles.map((a) => a.slug)).toEqual(["semne-autism"]);
		expect(r.rejected.map((x) => x.id)).toEqual(["8"]);
		expect(new URL(urls[0] ?? "").searchParams.get("where[_status][equals]")).toBe("published");
		expect(urls).toHaveLength(2);
	});

	it("sends the API key and asks for drafts on staging", async () => {
		const fake: typeof fetch = async (input, init) => {
			expect(new URL(String(input)).searchParams.get("draft")).toBe("true");
			expect(new Headers(init?.headers).get("authorization")).toBe("users API-Key k");
			return new Response(JSON.stringify({ docs: [], hasNextPage: false }), { status: 200 });
		};
		await readCmsArticles({ cmsUrl: CMS, drafts: true, apiKey: "k", fetch: fake });
	});

	it("throws on a CMS error, so the caller keeps its last good snapshot", async () => {
		const fake: typeof fetch = async () => new Response("no", { status: 503 });
		await expect(readCmsArticles({ cmsUrl: CMS, drafts: false, fetch: fake })).rejects.toThrow(
			"503",
		);
	});
});
