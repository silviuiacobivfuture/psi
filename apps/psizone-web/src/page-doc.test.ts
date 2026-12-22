import type { SitePage } from "@psi/cms-client";
import { describe, expect, it } from "vitest";
import { docFrom, pairLine, pairOf } from "./page-doc";

/**
 * A page's words, from its CMS page or its own (page-doc.ts).
 *
 *   PD1  without a CMS page: the page's own words, SEO falling back to title and lead
 *   PD2  with one: its words, and a section it lacks keeps the page's own
 *   PD3  `others` lists the sections the page does not lay out, in order
 *   PD4  a "title — text" line splits on the first spaced dash, en or em; none is a title alone
 */
const own = {
	eyebrow: "Supra",
	title: "Titlu",
	lead: "Intro",
	sections: [
		{ anchor: "a", heading: "A", paras: ["pa"] },
		{ anchor: "b", heading: "B" },
	],
};
const cms: SitePage = {
	path: "/x",
	menu: null,
	eyebrow: "",
	title: "Nou",
	summary: "",
	seoTitle: "Nou",
	seoDescription: "Intro nouă",
	lead: "Intro nouă",
	sections: [
		{
			anchor: "a",
			kind: "more",
			eyebrow: "",
			heading: "A nou",
			paras: [],
			list: ["x"],
			ordered: false,
			photo: null,
		},
		{
			anchor: "z",
			kind: "more",
			eyebrow: "",
			heading: "Z",
			paras: ["pz"],
			list: [],
			ordered: false,
			photo: null,
		},
	],
	faq: [],
	links: [],
	nextStep: "",
};

describe("page words", () => {
	it("PD1 uses the page's own words without a CMS page", () => {
		const d = docFrom(null, own);
		expect([d.eyebrow, d.title, d.lead, d.seoTitle, d.seoDescription, d.fromCms]).toEqual([
			"Supra",
			"Titlu",
			"Intro",
			"Titlu",
			"Intro",
			false,
		]);
		expect(d.block("a")).toMatchObject({ heading: "A", paras: ["pa"], list: [], eyebrow: "" });
		expect(d.block("nimic")).toMatchObject({ anchor: "nimic", heading: "", paras: [] });
	});

	it("PD2 uses the CMS page's words, and the page's own for a section it lacks", () => {
		const d = docFrom(cms, own);
		expect([d.eyebrow, d.title, d.lead, d.fromCms]).toEqual(["", "Nou", "Intro nouă", true]);
		expect(d.block("a")).toMatchObject({ heading: "A nou", paras: [], list: ["x"] });
		expect(d.block("b")).toMatchObject({ heading: "B" });
	});

	it("PD3 lists the sections the page does not lay out, in order", () => {
		expect(
			docFrom(cms, own)
				.others(["a", "b"])
				.map((s) => s.anchor),
		).toEqual(["z"]);
		expect(
			docFrom(null, own)
				.others(["a"])
				.map((s) => s.anchor),
		).toEqual(["b"]);
	});

	it.each([
		["Primul — centru terapeutic", "Primul", "centru terapeutic"],
		["Evaluăm – Discutăm — și observăm", "Evaluăm", "Discutăm — și observăm"],
		["Fără text", "Fără text", ""],
		["Cu-cratimă - nu se taie", "Cu-cratimă - nu se taie", ""],
	])("PD4 reads %s as a title and a text", (line, title, text) => {
		expect(pairOf(line)).toEqual({ title, text });
		if (text !== "") expect(pairOf(pairLine(title, text))).toEqual({ title, text });
	});
});
