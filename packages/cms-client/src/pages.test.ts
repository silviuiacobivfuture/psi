import { describe, expect, it } from "vitest";
import { createPagesClient, PAGE_PATH, slugOf } from "./pages";

/**
 * The CMS → site contract of "Pagini".
 *
 *   PG1  a page in Romanian: paragraphs split on blank lines, list one item per line
 *   PG2  English falls back to Romanian per text, never per page
 *   PG3  anchors: set, derived from the Romanian heading, unique
 *   PG4  an incomplete photo, an empty question or link is left out
 *   PG5  SEO texts fall back to the title and the lead
 *   PG6  addresses: what is accepted and what is refused
 *   PG7  the client: published only, by brand and address; a bad page skipped, the rest kept
 *   PG8  the client keeps the last good list when the CMS fails, and re-reads after the TTL
 *   PG9  menu pages: ordered by position, named by menu label or title; an unknown group is none
 *   PG10 the line above a title (page and section) and the card summary, per language; absent is ""
 *   PG11 the home page lives at "/"
 */
const both = (ro: string, en?: string) => (en === undefined ? { ro } : { ro, en });
const raw = (patch: Record<string, unknown> = {}) => ({
	path: "/aplicatia-aba",
	brand: "psizone",
	title: both("Aplicația ABA", "The ABA app"),
	seoTitle: null,
	seoDescription: null,
	lead: both("Pe scurt."),
	sections: [
		{
			heading: both("Ce face aplicația?", "What does it do?"),
			text: both("Primul paragraf\ncontinuat.\n\nAl doilea.", "First.\n\n\nSecond."),
			list: both("- unu\n• doi\n\n trei "),
			ordered: true,
		},
	],
	faq: [{ question: both("Cât costă?"), answer: both("Nimic.") }],
	links: [{ label: both("App Store"), href: "https://apps.apple.com/x" }],
	nextStep: both("Descarc-o."),
	...patch,
});
const parse = (patch: Record<string, unknown> = {}) => {
	const client = createPagesClient({
		cmsUrl: "http://cms",
		fetch: async () => Response.json({ docs: [raw(patch)] }),
	});
	return client;
};

describe("pages: the CMS → site contract", () => {
	it("PG1 reads a page in Romanian", async () => {
		const c = parse();
		await c.refresh();
		const p = c.pageAt("psizone", "/aplicatia-aba", "ro");
		expect(p).toMatchObject({
			title: "Aplicația ABA",
			lead: "Pe scurt.",
			nextStep: "Descarc-o.",
			faq: [{ q: "Cât costă?", a: "Nimic." }],
			links: [{ label: "App Store", href: "https://apps.apple.com/x" }],
		});
		expect(p?.sections[0]).toMatchObject({
			heading: "Ce face aplicația?",
			paras: ["Primul paragraf continuat.", "Al doilea."],
			list: ["unu", "doi", "trei"],
			ordered: true,
			photo: null,
		});
	});

	it("PG2 reads English where written and Romanian where not", async () => {
		const c = parse();
		await c.refresh();
		const p = c.pageAt("psizone", "/aplicatia-aba", "en");
		expect(p?.title).toBe("The ABA app");
		expect(p?.lead).toBe("Pe scurt.");
		expect(p?.sections[0]?.paras).toEqual(["First.", "Second."]);
		expect(p?.sections[0]?.list).toEqual(["unu", "doi", "trei"]);
	});

	it("PG3 gives every section a unique anchor", async () => {
		const c = parse({
			sections: [
				{ anchor: "aici", heading: both("A") },
				{ heading: both("Cum arată o ședință?") },
				{ heading: both("Cum arată o ședință?") },
				{ heading: both("?!") },
			],
		});
		await c.refresh();
		expect(c.pageAt("psizone", "/aplicatia-aba", "ro")?.sections.map((s) => s.anchor)).toEqual([
			"aici",
			"cum-arata-o-sedinta",
			"cum-arata-o-sedinta-3",
			"sectiunea-4",
		]);
	});

	it("PG4 leaves out an incomplete photo, an empty question and an empty link", async () => {
		const c = parse({
			sections: [{ heading: both("H"), photo: { src: "/a.webp", width: 10, alt: both("x") } }],
			faq: [{ question: both("Q?"), answer: null }],
			links: [{ label: null, href: "/metode" }],
		});
		await c.refresh();
		const p = c.pageAt("psizone", "/aplicatia-aba", "ro");
		expect(p?.sections[0]?.photo).toBeNull();
		expect(p?.faq).toEqual([]);
		expect(p?.links).toEqual([]);
	});

	it("PG4b shows an uploaded image, before a photograph of the site, with its alt text", async () => {
		const c = parse({
			sections: [
				{
					heading: both("H"),
					image: {
						url: "https://cms/x.jpg",
						width: 1600,
						height: 1067,
						alt: both("Tabletă", "Tablet"),
					},
					photo: { src: "/images/old.webp", width: 10, height: 10, alt: both("vechi") },
				},
				{ heading: both("I"), image: 181 },
			],
		});
		await c.refresh();
		const p = c.pageAt("psizone", "/aplicatia-aba", "en");
		expect(p?.sections[0]?.photo).toEqual({
			src: "https://cms/x.jpg",
			width: 1600,
			height: 1067,
			alt: "Tablet",
		});
		expect(p?.sections[1]?.photo).toBeNull();
	});

	it("PG5 takes the title and the lead for search when no SEO text is set", async () => {
		const c = parse();
		await c.refresh();
		expect(c.pageAt("psizone", "/aplicatia-aba", "ro")).toMatchObject({
			seoTitle: "Aplicația ABA",
			seoDescription: "Pe scurt.",
		});
	});

	it.each([
		["/aba", true],
		["/metode/aba", true],
		["/a-b/c1", true],
		["/", true],
		["//", false],
		["aba", false],
		["/aba/", false],
		["/Aba", false],
		["/ab--a", false],
		["/ăba", false],
		["/../x", false],
	])("PG6 address %s accepted: %s", (path, ok) => {
		expect(PAGE_PATH.test(path)).toBe(ok);
	});

	it("PG7 asks for published pages only, finds them by brand and address, skips a bad one", async () => {
		let asked = "";
		const errors: string[] = [];
		const c = createPagesClient({
			cmsUrl: "http://cms",
			onError: (m) => errors.push(m),
			fetch: async (url) => {
				asked = String(url);
				return Response.json({
					docs: [raw(), raw({ path: "/Bad/" }), raw({ brand: "eqsync", path: "/alta" })],
				});
			},
		});
		await c.refresh();
		expect(new URL(asked).searchParams.get("where[_status][equals]")).toBe("published");
		expect(c.paths("psizone")).toEqual(["/aplicatia-aba"]);
		expect(c.pageAt("psizone", "/alta", "ro")).toBeNull();
		expect(c.pageAt("eqsync", "/alta", "ro")).not.toBeNull();
		expect(c.pageAt("psizone", "/nu-exista", "ro")).toBeNull();
		expect(errors).toHaveLength(1);
	});

	it("PG8 keeps the last good list on failure and re-reads after the TTL", async () => {
		let t = 0;
		let calls = 0;
		let fail = false;
		const c = createPagesClient({
			cmsUrl: "http://cms",
			now: () => t,
			ttlMs: 1000,
			onError: () => {},
			fetch: async () => {
				calls++;
				if (fail) return new Response("down", { status: 502 });
				return Response.json({ docs: [raw()] });
			},
		});
		await c.refresh();
		fail = true;
		await c.refresh();
		expect(c.paths("psizone")).toEqual(["/aplicatia-aba"]);
		const before = calls;
		c.paths("psizone");
		expect(calls).toBe(before);
		t = 5000;
		c.paths("psizone");
		expect(calls).toBe(before + 1);
	});

	it("PG9 lists menu pages by position, named by their menu label or title; an unknown group is no menu", async () => {
		const c = createPagesClient({
			cmsUrl: "http://cms",
			onError: () => {},
			fetch: async () =>
				Response.json({
					docs: [
						raw({ path: "/b", menu: "centre", menuOrder: 2, menuLabel: both("Bé", "Bee") }),
						raw({ path: "/a", menu: "centre", menuOrder: 1 }),
						raw({ path: "/c", menu: "nowhere" }),
						raw({ path: "/d" }),
					],
				}),
		});
		await c.refresh();
		expect(c.menuItems("psizone", "en").map((p) => [p.path, p.menu?.group, p.menu?.label])).toEqual(
			[
				["/a", "centre", "The ABA app"],
				["/b", "centre", "Bee"],
			],
		);
		expect(c.pageAt("psizone", "/c", "ro")?.menu).toBeNull();
		expect(c.menuItems("eqsync", "ro")).toEqual([]);
	});

	it("PG10 reads the line above a title and the card summary per language; absent is empty", async () => {
		const c = createPagesClient({
			cmsUrl: "http://cms",
			fetch: async () =>
				Response.json({
					docs: [
						raw({
							path: "/cu",
							eyebrow: both("Cum începem", "How we start"),
							summary: both("Pe card."),
							sections: [{ eyebrow: both("Mic"), heading: both("Mare") }],
						}),
						raw({ path: "/fara" }),
					],
				}),
		});
		await c.refresh();
		const en = c.pageAt("psizone", "/cu", "en");
		expect([en?.eyebrow, en?.summary, en?.sections[0]?.eyebrow]).toEqual([
			"How we start",
			"Pe card.",
			"Mic",
		]);
		const bare = c.pageAt("psizone", "/fara", "ro");
		expect([bare?.eyebrow, bare?.summary, bare?.sections[0]?.eyebrow]).toEqual(["", "", ""]);
	});

	it("PG11 serves the home page at /", async () => {
		const c = createPagesClient({
			cmsUrl: "http://cms",
			fetch: async () => Response.json({ docs: [raw({ path: "/", title: both("Acasă") })] }),
		});
		await c.refresh();
		expect(c.pageAt("psizone", "/", "ro")?.title).toBe("Acasă");
		expect(c.paths("psizone")).toEqual(["/"]);
	});

	it("slugOf strips Romanian marks", () => {
		expect(slugOf("Ședință și țară — ÎNCEPUT")).toBe("sedinta-si-tara-inceput");
	});
});
