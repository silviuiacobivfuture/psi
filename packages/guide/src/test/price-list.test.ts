import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CatalogItem } from "@psi/engine";
import {
	createKnowledge,
	createLexicalEmbedder,
	type KnowledgeEntryInput,
	SEED,
} from "@psi/knowledge";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PSI_LOOKUPS } from "../catalog";
import { createPsiEngine } from "../index";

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
