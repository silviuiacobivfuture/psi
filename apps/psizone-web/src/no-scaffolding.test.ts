import { beforeAll, describe, expect, it, vi } from "vitest";

/**
 * The public site shows no launch scaffolding (owner and Daniela, 2026-12-22): no "in clinical
 * review" or "draft" badge, no "to be completed by the team" box, no example chart, no "page in
 * preparation"; the privacy page the request form points to says what the site really keeps.
 * Every page in the sitemap, as production serves it.
 */
vi.hoisted(() => {
	process.env.SITE_ENV = "production";
	process.env.PSIZONE_URL = "https://psizone.ro";
	process.env.HEMISYNC_URL = "https://hemisync.psizone.ro";
	process.env.BLOG_URL = "https://blog.psizone.ro";
});

let app: { request: (u: string) => Response | Promise<Response> };
let pages: ReadonlyArray<string> = [];

beforeAll(async () => {
	({ app } = await import("./server"));
	const xml = await (await app.request("/sitemap.xml")).text();
	pages = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1] ?? "").pathname);
}, 60_000);

const SCAFFOLDING = [
	"În revizuire clinică",
	"Ciornă · în revizuirea echipei",
	"De completat de echipă",
	"Aceste informații nu sunt încă publicate",
	"Pagina e în pregătire",
	"Exemplu: activitate măsurată",
	"Ilustrație, nu date reale",
	"In clinical review",
	"Draft · in team review",
	"Example: measured activity",
	"To be completed by the team",
	"This page is being prepared",
];

describe("no launch scaffolding on the public site", () => {
	it("no page in the sitemap shows a placeholder badge, box or example", async () => {
		expect(pages.length).toBeGreaterThan(20);
		for (const path of pages) {
			const res = await app.request(path);
			if (res.status !== 200) continue;
			const body = await res.text();
			for (const s of SCAFFOLDING) expect(body.includes(s), `${path}: ${s}`).toBe(false);
		}
	}, 120_000);
});

describe("the privacy page", () => {
	it("is served in both languages with the controller and the visitor's rights", async () => {
		const ro = await app.request("/confidentialitate");
		expect(ro.status).toBe(200);
		const text = await ro.text();
		expect(text).toContain("CUI 39469941");
		expect(text).toContain("contact@psizone.ro");
		expect(text).toContain("Drepturile tale");
		expect(text).toContain("dataprotection.ro");
		const en = await app.request("/en/confidentialitate");
		expect(en.status).toBe(200);
		expect(await en.text()).toContain("Your rights");
	});

	it("the footer links the privacy page, and the editorial policy only once the CMS has it", async () => {
		const home = await (await app.request("/")).text();
		expect(home).toContain('href="/confidentialitate"');
		expect(home).not.toContain('href="/politica-editoriala"');
		expect((await app.request("/politica-editoriala")).status).toBe(404);
	});
});
