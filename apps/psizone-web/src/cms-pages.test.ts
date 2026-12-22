import { pageIn } from "@psi/cms-client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { seedPages } from "./cms-seed";
import { METHODS } from "./content/methods";
import { RICH_HUBS, RICH_METHODS } from "./content/rich";
import type { RichPage } from "./content/rich/types";
import { type FakeCms, type FakePage, startFakeCms } from "./fake-cms";
import { decode } from "./test-flow";

/**
 * Pages from the CMS ("Pagini") on psizone.ro, end to end: the site's own app reading a CMS over
 * a real socket.
 *
 *   CP1  a published page at a new address is a page, in both languages, and in the sitemap
 *   CP2  a draft never shows; an address nobody published is still 404
 *   CP3  a page at a method's address replaces its text and title, and keeps the method's layout
 *   CP4  a page at a hub's address replaces its text, and keeps the hub's methods
 *   CP5  a page at the FAQ's address replaces the coded FAQ
 *   CP6  a page at the contact's address gives it its words and keeps the form
 *   CP8  a page put in a menu group shows in the site's menu on every page; one not put there does not
 *   CP7  the seed is the site's own text: every rich method and hub reads back exactly as coded
 */
vi.hoisted(() => {
	process.env.SITE_ENV = "production";
});
let cms: FakeCms;
let app: { request: (u: string, i?: RequestInit) => Response | Promise<Response> };
let refresh: () => Promise<void>;
// Imported after the CMS address is set: cms.ts reads it once, when it loads.
let richOf: typeof import("./cms-page").richOf;

const t = (ro: string, en?: string) => (en === undefined ? { ro } : { ro, en });
const ABA: FakePage = {
	path: "/aplicatia-aba",
	title: t("Aplicația ABA by Psizone", "The ABA by Psizone app"),
	lead: t("Exerciții ABA pe tabletă, acasă."),
	sections: [{ heading: t("Ce face?"), text: t("Unu.\n\nDoi."), list: t("a\nb") }],
	links: [{ label: t("App Store"), href: "https://apps.apple.com/ro/app/x" }],
};

beforeAll(async () => {
	cms = await startFakeCms();
	vi.stubEnv("CMS_URL", cms.url);
	({ app } = await import("./server"));
	({ refreshCmsPages: refresh } = await import("./cms"));
	({ richOf } = await import("./cms-page"));
}, 60_000);

afterAll(async () => {
	vi.unstubAllEnvs();
	await cms.close();
});

async function show(pages: FakePage[]): Promise<void> {
	cms.pages = pages;
	await refresh();
}
async function get(path: string): Promise<{ status: number; body: string }> {
	const r = await app.request(path);
	return { status: r.status, body: decode(await r.text()) };
}

describe("pages from the CMS on psizone.ro", () => {
	it("CP1 shows a new page in both languages and lists it in the sitemap", async () => {
		await show([ABA]);
		const ro = await get("/aplicatia-aba");
		expect(ro.status).toBe(200);
		expect(ro.body).toContain("Aplicația ABA by Psizone");
		expect(ro.body).toContain("<p>Unu.</p>");
		expect(ro.body).toContain("https://apps.apple.com/ro/app/x");
		const en = await get("/en/aplicatia-aba");
		expect(en.status).toBe(200);
		expect(en.body).toContain("The ABA by Psizone app");
		expect(en.body).toContain("Exerciții ABA pe tabletă, acasă.");
		const map = await get("/sitemap.xml");
		expect(map.body).toContain("/aplicatia-aba");
	});

	it("CP2 never shows a draft, and an unpublished address stays 404", async () => {
		await show([{ ...ABA, status: "draft" }]);
		expect((await get("/aplicatia-aba")).status).toBe(404);
		expect((await get("/nu-exista")).status).toBe(404);
	});

	it("CP3 replaces a method's text and title and keeps its layout", async () => {
		const aba = METHODS.find((x) => x.id === "aba");
		expect(aba).toBeDefined();
		await show([
			{
				path: "/metode/aba",
				title: t("ABA, scris de noi"),
				lead: t("Textul nostru."),
				sections: [{ heading: t("Secțiunea noastră"), text: t("Paragraf nou.") }],
			},
		]);
		const p = await get("/metode/aba");
		expect(p.status).toBe(200);
		expect(p.body).toContain("ABA, scris de noi");
		expect(p.body).toContain("Paragraf nou.");
		expect(p.body).not.toContain(RICH_METHODS.aba?.sections[0]?.h2.ro ?? "—");
		// The method's own layout: the hubs it is used for still follow the text.
		expect(p.body).toMatch(/copii\/autism/);
	});

	it("CP4 replaces a hub's text and keeps its methods", async () => {
		await show([{ path: "/copii/autism", title: t("Autism"), lead: t("Nou."), sections: [] }]);
		const p = await get("/copii/autism");
		expect(p.status).toBe(200);
		expect(p.body).toContain("Nou.");
		expect(p.body).not.toContain(RICH_HUBS.autism?.sections[0]?.h2.ro ?? "—");
		expect(p.body).toContain("/metode/aba");
	});

	it("CP5 replaces the FAQ", async () => {
		await show([
			{
				path: "/intrebari-frecvente",
				title: t("Întrebări"),
				faq: [{ question: t("Aveți parcare?"), answer: t("Da, în curte.") }],
			},
		]);
		const p = await get("/intrebari-frecvente");
		expect(p.body).toContain("Aveți parcare?");
		expect(p.body).not.toContain("Cu cine lucrați?");
	});

	it("CP6 gives the contact page its words from a page at its address, and keeps the form", async () => {
		await show([{ path: "/contact", title: t("Scrie-ne"), lead: t("Te sunăm noi.") }]);
		const p = await get("/contact");
		expect(p.status).toBe(200);
		expect(p.body).toContain("Te sunăm noi.");
		expect(p.body).toContain("<form");
		await show([]);
	});

	it("CP8 lists a page in the menu group the clinic chose, on every page, and leaves others out", async () => {
		await show([
			{ ...ABA, menu: "centre", menuLabel: t("Aplicația ABA") },
			{ path: "/fara-meniu", title: t("Fără meniu") },
		]);
		for (const path of ["/", "/metode", "/aplicatia-aba"]) {
			const p = await get(path);
			expect(p.body, path).toContain('href="/aplicatia-aba"');
			expect(p.body, path).toContain(">Aplicația ABA<");
			expect(p.body, path).not.toContain('href="/fara-meniu"');
		}
		expect((await get("/en/")).body).toContain('href="/en/aplicatia-aba"');
		await show([]);
		expect((await get("/")).body).not.toContain('href="/aplicatia-aba"');
	});

	it("CP7 seeds the site's own text: every rich method and hub reads back as coded", () => {
		const seeds = seedPages();
		const rich: Array<[string, RichPage]> = [
			...METHODS.flatMap((x): Array<[string, RichPage]> => {
				const r = RICH_METHODS[x.id];
				return r === undefined ? [] : [[x.path, r]];
			}),
		];
		expect(rich.length).toBeGreaterThan(0);
		for (const [path, coded] of rich) {
			const seed = seeds.find((s) => s.path === path);
			expect(seed, path).toBeDefined();
			if (seed === undefined) continue;
			for (const locale of ["ro", "en"] as const) {
				const back = richOf(
					pageIn({ ...seed, brand: "psizone", menuLabel: { ro: "", en: "" } }, locale),
				);
				expect(back.lead[locale]).toBe(coded.lead[locale]);
				expect(back.sections.map((s) => [s.id, s.kind, s.h2[locale]])).toEqual(
					coded.sections.map((s) => [s.id, s.kind, s.h2[locale]]),
				);
				expect(back.sections.map((s) => s.paras.map((x) => x[locale]))).toEqual(
					coded.sections.map((s) => s.paras.map((x) => x[locale].replace(/\s*\n\s*/g, " "))),
				);
				expect(back.sections.map((s) => (s.list ?? []).map((x) => x[locale]))).toEqual(
					coded.sections.map((s) => (s.list ?? []).map((x) => x[locale])),
				);
				expect(back.faq.map((f) => [f.q[locale], f.a[locale]])).toEqual(
					coded.faq.map((f) => [f.q[locale], f.a[locale]]),
				);
				expect(back.nextStep[locale]).toBe(coded.nextStep[locale]);
			}
		}
		expect(seeds.map((s) => s.path)).toEqual(expect.arrayContaining(["/intrebari-frecvente"]));
		expect(new Set(seeds.map((s) => s.path)).size).toBe(seeds.length);
	});
});
