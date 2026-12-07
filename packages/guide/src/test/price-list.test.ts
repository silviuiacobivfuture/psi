import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CatalogItem, EngineEvent } from "@psi/engine";
import { answerText, chatBody, collect, startFakeOpenRouter } from "@psi/engine/testing";
import {
	createKnowledge,
	createLexicalEmbedder,
	type KnowledgeEntryInput,
	SEED,
} from "@psi/knowledge";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PSI_LOOKUPS } from "../catalog";
import { createPsiEngine } from "../index";
import { PRICE_RULE } from "../profiles/concierge";

/** The guide's `priceList` lookup: exactly the published offerings, found by their page, never by text. */
const lookup = PSI_LOOKUPS.find((l) => l.id === "priceList");
const item = (id: string, url: string, kind = "operational"): CatalogItem => ({
	id,
	title: id,
	url,
	kind,
	topic: kind,
	chunks: 1,
});

describe("priceList", () => {
	it("is one of psi's lookups", () => {
		expect(lookup).toBeDefined();
	});

	it("selects every offering at the prices page, in both locales, and nothing else", () => {
		const items = [
			item("cms.of.1.ro", "/servicii-si-preturi"),
			item("cms.of.1.en", "/en/servicii-si-preturi"),
			item("cms.of.2.ro", "/servicii-si-preturi"),
			item("contact", "/contact"),
			item("page", "/servicii-si-preturi/altceva"),
			item("article", "https://blog.psizone.ro/cat-costa-servicii-si-preturi-x"),
		];
		expect(lookup?.select(items)).toEqual(["cms.of.1.ro", "cms.of.1.en", "cms.of.2.ro"]);
	});

	it("selects nothing when nothing is published", () => {
		expect(lookup?.select([])).toEqual([]);
		expect(lookup?.select([item("contact", "/contact")])).toEqual([]);
	});

	it("is not capped: a long price list comes back whole", () => {
		const many = Array.from({ length: 30 }, (_, i) =>
			item(`cms.of.${i}.ro`, "/servicii-si-preturi"),
		);
		expect(lookup?.select(many)).toHaveLength(30);
	});
});

describe("the guide gets priceList once a price is published", () => {
	let dir: string;
	beforeEach(() => {
		vi.stubEnv("OPENROUTER_API_KEY", "");
		vi.stubEnv("CHROMA_URL", "");
		vi.stubEnv("PSI_GUIDE_SETTINGS", "");
		dir = mkdtempSync(join(tmpdir(), "psi-prices-"));
	});
	afterEach(() => {
		vi.unstubAllEnvs();
		rmSync(dir, { recursive: true, force: true });
	});

	/** What the CMS indexes for one published offering (apps/cms, offeringEntries). */
	const offering: KnowledgeEntryInput = {
		id: "cms.of.3.ro",
		brand: "psizone",
		locale: "ro",
		kind: "operational",
		title: "Logopedie",
		url: "/servicii-si-preturi",
		body: "Logopedie. Preț: 130 RON. pe ședință",
		status: "published",
		reviewedBy: null,
		reviewedAt: null,
	};

	async function toolsWith(entries: ReadonlyArray<KnowledgeEntryInput>): Promise<string[]> {
		const store = createKnowledge({
			url: `file:${join(dir, "kb.db")}`,
			embedder: createLexicalEmbedder(),
		});
		await store.ingest([...SEED, ...entries]);
		const engine = createPsiEngine({ knowledge: store, apiKey: "test-key" });
		const tools = Object.keys(await engine.guide("psizone").agent.listTools());
		await store.close();
		return tools;
	}

	it("lists the tool when an offering is indexed at the prices page", async () => {
		expect(await toolsWith([offering])).toContain("priceList");
	});

	it("leaves it out when nothing is published, so the guide never calls an empty list", async () => {
		expect(await toolsWith([])).not.toContain("priceList");
	});
});

describe("a price question on Psizone: the published prices, exactly, and the booking button", () => {
	let dir: string;
	beforeEach(() => {
		vi.stubEnv("OPENROUTER_API_KEY", "");
		vi.stubEnv("CHROMA_URL", "");
		vi.stubEnv("PSI_GUIDE_SETTINGS", "");
		dir = mkdtempSync(join(tmpdir(), "psi-price-q-"));
	});
	afterEach(() => {
		vi.unstubAllEnvs();
		rmSync(dir, { recursive: true, force: true });
	});

	const entry = (id: string, title: string, amount: number): KnowledgeEntryInput => ({
		id,
		brand: "psizone",
		locale: "ro",
		kind: "operational",
		title,
		url: "/servicii-si-preturi",
		body: `${title}. Preț: ${amount} RON. pe ședință`,
		status: "published",
		reviewedBy: null,
		reviewedAt: null,
	});

	it("calls priceList, gives the prices it returned with their page as the source, ends with the booking", async () => {
		const store = createKnowledge({
			url: `file:${join(dir, "kb.db")}`,
			embedder: createLexicalEmbedder(),
		});
		await store.ingest([
			...SEED,
			entry("cms.of.1.ro", "Logopedie", 130),
			entry("cms.of.2.ro", "Neurofeedback", 200),
		]);
		const fake = await startFakeOpenRouter(
			[
				{ kind: "tool", query: "", tool: "priceList", input: {} },
				{ kind: "tool", query: "", tool: "recommendServices", input: { need: "booking-contact" } },
				{
					kind: "text",
					chunks: [
						"Iată prețurile publicate, pe ședință: Logopedie 130 RON [1], Neurofeedback 200 RON [2]. Lista e pe pagina Servicii și prețuri. Dacă vrei, începem programarea aici.",
					],
				},
			],
			undefined,
			{ autoSearch: false },
		);
		try {
			const engine = createPsiEngine({
				knowledge: store,
				apiKey: "test-key",
				baseURL: fake.baseURL,
			});
			const events: ReadonlyArray<EngineEvent> = await collect(
				engine.guide("psizone").ask({ question: "ce prețuri aveți", locale: "ro" }),
			);
			const text = answerText(events);
			expect(text).toContain("130 RON");
			expect(text).toContain("200 RON");
			const actions = events.flatMap((e) => (e.type === "actions" ? e.actions : []));
			expect(actions.map((a) => a.label)).toContain("Începe programarea");
			const sources = events.flatMap((e) => (e.type === "sources" ? e.sources : []));
			expect(sources.some((src) => src.url.endsWith("/servicii-si-preturi"))).toBe(true);
			// The model was told how to answer a price question, and given the tool.
			const first = JSON.stringify(chatBody(fake.requests[0]));
			expect(first).toContain("priceList");
			expect(first).toContain(PRICE_RULE.ro.slice(0, 60));
		} finally {
			await fake.close();
			await store.close();
		}
	});

	it("the price rule is Psizone's alone, in both languages", async () => {
		const { conciergeRules } = await import("../profiles/concierge");
		for (const locale of ["ro", "en"] as const) {
			expect(conciergeRules("psizone", locale)).toContain(PRICE_RULE[locale]);
			for (const brand of ["hemisync", "blog", "eqsync"] as const)
				expect(conciergeRules(brand, locale)).not.toContain(PRICE_RULE[locale]);
		}
	});
});
