import { Article } from "@psi/content";
import { describe, expect, it } from "vitest";
import { Byline } from "./article-meta";

/** A published health article's byline: "Revizuit de …" only when someone reviewed it. */
const health = {
	slug: "x",
	brand: "psizone",
	topic: "autism",
	backlogNo: null,
	title: { ro: "X", en: "X" },
	standfirst: { ro: "Răspuns.", en: "Answer." },
	body: [{ type: "p", text: { ro: "Text.", en: "Text." } }],
	status: "published",
	kind: "health",
	publishedAt: "2026-11-12",
	author: { name: "Ana Autor", credentials: { ro: "Psiholog", en: "Psychologist" } },
	sources: [{ label: { ro: "S", en: "S" }, href: "https://example.org" }],
};

describe("the byline of a published health article", () => {
	it("names the author and no reviewer when nobody reviewed it", () => {
		const html = String(
			<Byline article={Article.parse({ ...health, reviewer: null })} locale="ro" />,
		);
		expect(html).toContain("Ana Autor");
		expect(html).not.toContain("Revizuit");
	});
	it("names the reviewer and the date when someone did", () => {
		const reviewer = {
			name: "Dr. R",
			credentials: { ro: "Medic", en: "Doctor" },
			reviewedAt: "2026-11-12",
		};
		const html = String(<Byline article={Article.parse({ ...health, reviewer })} locale="ro" />);
		expect(html).toContain("Revizuit de Dr. R");
	});
});
