import { describe, expect, it } from "vitest";
import { validPagePath } from "../collections/pages";
import { PAGE_FILES, type PagesFile, pageData, pagesToImport } from "./pages";

/**
 * The "Pagini" import and the address rule.
 *
 *   PI1  only pages neither imported before nor already in the CMS are written
 *   PI2  each language gets its own text; the English write keeps the Romanian rows (by id)
 *   PI3  the committed file parses and has no address twice
 *   PA   an address: accepted and refused shapes, /en refused
 */
const L = (ro: string, en = `${ro} (en)`) => ({ ro, en });
const page = (path: string) => ({
	path,
	title: L("T"),
	lead: L("L"),
	seoTitle: L("S"),
	seoDescription: L("D"),
	sections: [
		{
			anchor: "a",
			kind: "what",
			heading: L("H"),
			text: L("P1\n\nP2"),
			list: L("x\ny"),
			ordered: true,
			photo: { src: "/i.webp", width: 4, height: 3, alt: L("alt") },
		},
	],
	faq: [{ question: L("Q"), answer: L("A") }],
	links: [{ label: L("Link"), href: "/metode" }],
	nextStep: L("N"),
});
const FILE: PagesFile = { brand: "psizone", pages: [page("/a"), page("/b"), page("/c")] };

describe("pages import", () => {
	it("PI1 writes only pages neither imported before nor already in the CMS", () => {
		expect(pagesToImport(FILE, new Set(["/a"]), new Set(["/b"])).map((p) => p.path)).toEqual([
			"/c",
		]);
		expect(pagesToImport(FILE, new Set(), new Set()).map((p) => p.path)).toEqual([
			"/a",
			"/b",
			"/c",
		]);
		expect(pagesToImport(FILE, new Set(["/a", "/b", "/c"]), new Set())).toEqual([]);
	});

	it("PI2 writes each language's text, the English one onto the Romanian rows", () => {
		const p = page("/a");
		expect(pageData(p, "psizone", "ro")).toMatchObject({
			brand: "psizone",
			path: "/a",
			title: "T",
			_status: "published",
			sections: [
				{
					heading: "H",
					text: "P1\n\nP2",
					list: "x\ny",
					ordered: true,
					photo: { src: "/i.webp", alt: "alt" },
				},
			],
			faq: [{ question: "Q", answer: "A" }],
			links: [{ label: "Link", href: "/metode" }],
		});
		const en = pageData(p, "psizone", "en", { sections: ["s1"], faq: ["f1"], links: ["l1"] });
		expect(en).toMatchObject({
			title: "T (en)",
			sections: [{ id: "s1", heading: "H (en)", photo: { alt: "alt (en)" } }],
			faq: [{ id: "f1", question: "Q (en)" }],
			links: [{ id: "l1", label: "Link (en)" }],
		});
		expect(pageData(p, "psizone", "ro").sections).toEqual([
			expect.not.objectContaining({ id: expect.anything() }),
		]);
	});

	it("PI3 the committed file parses and has every address once", () => {
		for (const f of PAGE_FILES) {
			const paths = f.pages.map((p) => p.path);
			expect(new Set(paths).size).toBe(paths.length);
			for (const p of paths) expect(validPagePath(p), p).toBe(true);
		}
	});

	it.each([
		["/aplicatia-aba", true],
		["/metode/aba", true],
		["/", false],
		["aplicatia-aba", false],
		["/Aplicatia", false],
		["/aplicatia/", false],
		["/en", false],
		["/en/aba", false],
		["/english", true],
		[42, false],
	])("PA address %s accepted: %s", (value, ok) => {
		expect(validPagePath(value) === true).toBe(ok);
	});
});
