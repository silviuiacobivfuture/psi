import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { announceOfferings, type FakeCms, type FakeOffering, startFakeCms } from "./fake-cms";
import { decode } from "./test-flow";

/**
 * "Servicii și prețuri", end to end: the site's own app (every route), reading a CMS over a real
 * socket, refreshed by the CMS's signed webhook exactly as in production.
 *
 * Cases:
 *  1. the page lists every published Psizone price, in the CMS's order, with its note, both locales;
 *  2. drafts, demo entries and other brands' prices never show;
 *  3. nothing published: the page says so, and keeps its booking button; the home shows no block;
 *  4. a price changed in the CMS shows on the next load after the webhook, which answers at once
 *     even while the CMS is slow;
 *  5. a webhook with a bad signature is refused and changes nothing;
 *  6. the page is reachable from the home, the compass and the footer, and is in the sitemap;
 *  7. one h1, its own title and description, the hreflang alternate.
 */

// Before any import reads it: @psi/content decides at import whether drafts and demos show.
vi.hoisted(() => {
	process.env.SITE_ENV = "production";
});
const SECRET = "s".repeat(40);
let cms: FakeCms;
let app: { request: (u: string, i?: RequestInit) => Response | Promise<Response> };

const LOGOPEDIE: FakeOffering = {
	brand: "psizone",
	slug: "logopedie",
	title: { ro: "Logopedie", en: "Speech therapy" },
	price: { mode: "fixed", amount: 130 },
	priceNote: { ro: "pe ședință", en: "per session" },
	sortOrder: 20,
};
const THERAPY: FakeOffering = {
	brand: "psizone",
	slug: "psihoterapie",
	title: { ro: "Psihoterapie" },
	price: { mode: "fixed", amount: 200 },
	priceNote: { ro: "pe ședință", en: "per session" },
	sortOrder: 10,
};

beforeAll(async () => {
	cms = await startFakeCms();
	vi.stubEnv("CMS_URL", cms.url);
	vi.stubEnv("CMS_REVALIDATE_SECRET", SECRET);
	({ app } = await import("./server"));
}, 60_000);

afterAll(async () => {
	vi.unstubAllEnvs();
	await cms.close();
});

beforeEach(() => {
	cms.delayMs = 0;
});

async function html(path: string): Promise<string> {
	const res = await app.request(path);
	expect(res.status).toBe(200);
	return decode(await res.text());
}

/** Publishes in the fake CMS, announces it, and waits until the page shows `expect` (or fails). */
async function publish(
	offerings: FakeOffering[],
	until: (page: string) => boolean,
): Promise<number> {
	cms.offerings = offerings;
	const started = Date.now();
	const res = await app.request("/__cms/revalidate", announceOfferings(SECRET));
	expect(res.status).toBe(204);
	for (;;) {
		if (until(await html("/servicii-si-preturi"))) return Date.now() - started;
		if (Date.now() - started > 5000) throw new Error("the page did not update within 5 s");
		await new Promise((r) => setTimeout(r, 50));
	}
}

/** The price list's rows as text: title, then price and note. */
const rows = (page: string): string[] =>
	[...page.matchAll(/<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/g)].map((m) =>
		`${m[1] ?? ""} | ${m[2] ?? ""}`
			.replace(/<[^>]+>/g, " ")
			.replace(/\s+/g, " ")
			.trim(),
	);

describe("Servicii și prețuri", () => {
	it("3. nothing published: says so, keeps the booking button; the home shows no prices block", async () => {
		await publish([], (p) => p.includes("Lista de prețuri nu e publicată încă"));
		const page = await html("/servicii-si-preturi");
		expect(rows(page)).toEqual([]);
		expect(page).toContain('href="/programare"');
		expect(await html("/")).not.toContain('id="preturi"');
	});

	it("1. lists every published price in the CMS's order, with its note, in Romanian and English", async () => {
		await publish([LOGOPEDIE, THERAPY], (p) => rows(p).length === 2);
		expect(rows(await html("/servicii-si-preturi"))).toEqual([
			"Psihoterapie | 200 lei pe ședință",
			"Logopedie | 130 lei pe ședință",
		]);
		// An untranslated title reads in Romanian on the English site.
		expect(rows(await html("/en/servicii-si-preturi"))).toEqual([
			"Psihoterapie | RON 200 per session",
			"Speech therapy | RON 130 per session",
		]);
		// The site asks the CMS for published offerings only.
		expect(cms.queries.at(-1)).toContain("where%5B_status%5D%5Bequals%5D=published");
	});

	it("2. drafts, demo entries and other brands' prices never show", async () => {
		await publish(
			[
				LOGOPEDIE,
				{ ...THERAPY, status: "draft" },
				{ ...THERAPY, slug: "demo", title: { ro: "Demo" }, demo: true },
				{ ...THERAPY, brand: "hemisync", slug: "gateway", title: { ro: "Gateway" } },
			],
			(p) => rows(p).length === 1,
		);
		expect(rows(await html("/servicii-si-preturi"))).toEqual(["Logopedie | 130 lei pe ședință"]);
		expect(rows(await html("/en/servicii-si-preturi"))).toEqual([
			"Speech therapy | RON 130 per session",
		]);
	});

	it("4. a price changed in the CMS shows within seconds; the webhook answers at once while the CMS is slow", async () => {
		await publish([LOGOPEDIE], (p) => rows(p).length === 1);
		cms.delayMs = 1500;
		const before = Date.now();
		const took = await publish([{ ...LOGOPEDIE, price: { mode: "fixed", amount: 145 } }], (p) =>
			rows(p).includes("Logopedie | 145 lei pe ședință"),
		);
		// The read itself takes 1.5 s here; the page has it on the first load after it lands.
		expect(took).toBeLessThan(3000);
		expect(Date.now() - before).toBeLessThan(3500);
	});

	it("4b. the webhook's answer does not wait for the CMS", async () => {
		cms.delayMs = 2000;
		const started = Date.now();
		const res = await app.request("/__cms/revalidate", announceOfferings(SECRET));
		expect(res.status).toBe(204);
		expect(Date.now() - started).toBeLessThan(500);
	});

	it("5. a webhook with a bad signature is refused and changes nothing", async () => {
		await publish([LOGOPEDIE], (p) => rows(p).includes("Logopedie | 130 lei pe ședință"));
		cms.offerings = [{ ...LOGOPEDIE, price: { mode: "fixed", amount: 999 } }];
		await new Promise((r) => setTimeout(r, 300));
		const queries = cms.queries.length;
		const res = await app.request("/__cms/revalidate", announceOfferings("x".repeat(40)));
		expect(res.status).toBe(401);
		await new Promise((r) => setTimeout(r, 200));
		expect(cms.queries.length).toBe(queries);
		expect(rows(await html("/servicii-si-preturi"))).toEqual(["Logopedie | 130 lei pe ședință"]);
		cms.offerings = [LOGOPEDIE];
	});

	it("6. reachable from the home (block and link), the compass and the footer; listed in the sitemap", async () => {
		await publish([LOGOPEDIE, THERAPY], (p) => rows(p).length === 2);
		const home = await html("/");
		const block = home.slice(home.indexOf('id="preturi"'));
		expect(home).toContain('id="preturi"');
		expect(rows(block.slice(0, block.indexOf("</section>")))).toEqual([
			"Psihoterapie | 200 lei pe ședință",
			"Logopedie | 130 lei pe ședință",
		]);
		expect(home).toContain('href="/servicii-si-preturi"');
		expect(home).toContain("Toate serviciile și prețurile");
		// The FAQ's "Cât costă?" lists them too, with the way to the page.
		const faq = await html("/intrebari-frecvente");
		expect(faq).toContain("130 lei");
		expect(faq).not.toContain("[Prețurile sau intervalele de preț, dacă le publicăm.]");
		const en = await html("/en");
		expect(en).toContain('href="/en/servicii-si-preturi"');
		const page = await html("/servicii-si-preturi");
		// The compass (Centrul) and the footer both name it.
		expect(page.match(/href="\/servicii-si-preturi"/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
		expect(await html("/sitemap.xml")).toContain("/servicii-si-preturi");
	});

	it("7. one h1, its own title and description, and the English alternate", async () => {
		const page = await html("/servicii-si-preturi");
		expect(page.match(/<h1[ >]/g)).toHaveLength(1);
		expect(page).toMatch(/<h1[^>]*>Servicii și prețuri<\/h1>/);
		expect(page).toContain("<title>Servicii și prețuri — Psizone</title>");
		expect(page).toContain("Prețurile serviciilor centrului Psizone din Galați");
		expect(page).toMatch(
			/hreflang="en"[^>]*href="[^"]*\/en\/servicii-si-preturi"|href="[^"]*\/en\/servicii-si-preturi"[^>]*hreflang="en"/,
		);
		expect(page).toMatch(/<section[^>]*aria-labelledby="lista-preturi"/);
	});
});
