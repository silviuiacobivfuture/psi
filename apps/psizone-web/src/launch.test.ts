import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { OLD_SITE_GONE, OLD_SITE_PREFIXES, OLD_SITE_REDIRECTS, targetUrl } from "./old-site";

/**
 * psizone.ro's launch items, through the site's own app (every route), as production runs it:
 *
 *  1. LANSARE-1 indexing: robots.txt allows and names the absolute sitemap; no page carries a
 *     noindex header or meta; the deployment sets the switch.
 *  2. LANSARE-3 preview: every page in the sitemap has the 1200×630 Psizone image, absolute, with
 *     its alt text, and a large Twitter card; the image is served as a 1200×630 PNG.
 *  3. LANSARE-6 WhatsApp: every page has the button, labelled in its language, opening the
 *     centre's number with the first message written.
 *  4. LANSARE-10 Facebook: every page's footer links to the centre's Facebook page.
 *  5. LANSARE-8 structured data: the MedicalClinic carries the map point, the social profiles,
 *     the name people search and an absolute image.
 *  6. LANSARE-5 old site: every old address answers 301 to a successor that exists (or 410 when
 *     there is none), with or without its trailing slash; an unknown address stays 404.
 */

// Before any import reads them: the production switches and origins.
vi.hoisted(() => {
	process.env.SITE_ENV = "production";
	process.env.PSI_ALLOW_INDEXING = "true";
	process.env.PSIZONE_URL = "https://psizone.ro";
	process.env.HEMISYNC_URL = "https://hemisync.psizone.ro";
	process.env.BLOG_URL = "https://blog.psizone.ro";
});

let app: { request: (u: string, i?: RequestInit) => Response | Promise<Response> };
let pages: ReadonlyArray<string> = [];

const OG_IMAGE = "https://psizone.ro/assets/brand/psizone-og.png";

beforeAll(async () => {
	({ app } = await import("./server"));
	const xml = await (await app.request("/sitemap.xml")).text();
	pages = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1] ?? "").pathname);
}, 60_000);

async function html(path: string): Promise<string> {
	const res = await app.request(path);
	expect(res.status, path).toBe(200);
	return res.text();
}

const meta = (page: string, attr: string, key: string): string | undefined =>
	new RegExp(`<meta ${attr}="${key}" content="([^"]*)"`).exec(page)?.[1];

describe("LANSARE-1: search engines may index psizone.ro", () => {
	it("robots.txt allows everything and names the absolute sitemap", async () => {
		const res = await app.request("/robots.txt");
		expect(res.status).toBe(200);
		const body = await res.text();
		expect(body).toContain("User-agent: *\nAllow: /\n");
		expect(body).toContain("Sitemap: https://psizone.ro/sitemap.xml");
		expect(body).not.toContain("Disallow");
	});

	it("no public page says noindex, by header or by meta", async () => {
		expect(pages.length).toBeGreaterThan(10);
		for (const path of ["/", "/en", "/contact", "/programe"]) {
			const res = await app.request(path);
			expect(res.headers.get("x-robots-tag"), path).toBeNull();
			expect(await res.text(), path).not.toMatch(/name="robots"[^>]*noindex/);
		}
	});

	it("the production deployment turns indexing on", () => {
		const deployment = readFileSync(
			join(import.meta.dirname, "../../../gitops/services/psizone-web/base/deployment.yaml"),
			"utf8",
		);
		expect(deployment).toMatch(/- \{ name: PSI_ALLOW_INDEXING, value: "true" \}/);
	});
});

describe("LANSARE-3, LANSARE-6, LANSARE-10: on every page", () => {
	it("a large preview with the Psizone image, absolute, with its alt text", async () => {
		for (const path of pages) {
			const page = await html(path);
			expect(meta(page, "property", "og:image"), path).toBe(OG_IMAGE);
			expect(meta(page, "property", "og:image:alt")?.length ?? 0, path).toBeGreaterThan(0);
			expect(meta(page, "name", "twitter:card"), path).toBe("summary_large_image");
			expect(meta(page, "name", "twitter:image"), path).toBe(OG_IMAGE);
		}
	});

	it("the WhatsApp button, labelled, opening the centre's number with the message written", async () => {
		for (const path of pages) {
			const page = await html(path);
			const button =
				/<a class="pz-whatsapp" href="([^"]+)"[^>]*><span class="sr-only">([^<]+)<\/span>/.exec(
					page,
				);
			expect(button, path).not.toBeNull();
			const href = new URL((button?.[1] ?? "").replaceAll("&amp;", "&"));
			expect(`${href.origin}${href.pathname}`).toBe("https://wa.me/40748017752");
			const en = path === "/en" || path.startsWith("/en/");
			expect(href.searchParams.get("text"), path).toBe(
				en ? "Hello! I would like information about…" : "Bună ziua! Aș dori informații despre…",
			);
			expect(button?.[2], path).toBe(en ? "Message us on WhatsApp" : "Scrie-ne pe WhatsApp");
			expect(page.match(/class="pz-whatsapp"/g), path).toHaveLength(1);
		}
	});

	it("the footer's link to the centre's Facebook page", async () => {
		for (const path of pages) {
			const page = await html(path);
			const en = path === "/en" || path.startsWith("/en/");
			expect(page, path).toContain(
				`href="https://www.facebook.com/centrulpsizone" rel="me noopener">${en ? "Follow us on Facebook" : "Urmărește-ne pe Facebook"}</a>`,
			);
		}
	});

	it("serves the preview image as a 1200×630 PNG", async () => {
		const res = await app.request("/assets/brand/psizone-og.png");
		expect(res.status).toBe(200);
		expect(res.headers.get("content-type")).toContain("image/png");
		const png = Buffer.from(await res.arrayBuffer());
		expect(png.subarray(1, 4).toString("ascii")).toBe("PNG");
		expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
	});
});

describe("LANSARE-8: the MedicalClinic's structured data", () => {
	const clinicOf = (page: string): Record<string, unknown> | undefined =>
		[...page.matchAll(/<script type="application\/ld\+json">([^<]+)<\/script>/g)]
			.map((m): unknown => JSON.parse(m[1] ?? "null"))
			.find(
				(n): n is Record<string, unknown> =>
					typeof n === "object" && n !== null && "@type" in n && n["@type"] === "MedicalClinic",
			);

	for (const path of ["/", "/contact", "/en"]) {
		it(`on ${path}: map point, social profiles, searched name, image`, async () => {
			const clinic = clinicOf(await html(path));
			expect(clinic).toBeDefined();
			expect(clinic?.geo).toEqual({
				"@type": "GeoCoordinates",
				latitude: 45.4332335,
				longitude: 28.0405876,
			});
			expect(clinic?.sameAs).toEqual([
				"https://www.facebook.com/centrulpsizone",
				"https://www.tiktok.com/@psizone",
			]);
			expect(clinic?.name).toBe("Psizone");
			expect(clinic?.alternateName).toBe("Centrul PsiZone Galați");
			expect(clinic?.image).toBe(OG_IMAGE);
			expect(clinic?.telephone).toEqual(["+40748017752", "+40752466792"]);
			// No hours are known yet (none in the CMS, none on the item): none are printed.
			expect(clinic).not.toHaveProperty("openingHoursSpecification");
		});
	}

	it("a page that is not the home or contact carries no MedicalClinic", async () => {
		expect(clinicOf(await html("/programe"))).toBeUndefined();
	});
});

describe("LANSARE-5: the old site's addresses", () => {
	const redirects = Object.entries(OLD_SITE_REDIRECTS);

	it("covers the three Google still lists", () => {
		expect(OLD_SITE_REDIRECTS["/landing-metoda-hemi-sync"]).toBeDefined(); // „Workshop Excursie, 28–29…”
		expect(OLD_SITE_REDIRECTS["/workshop-excursie-avansata"]).toBeDefined();
		expect(OLD_SITE_PREFIXES["/product-category"]).toBeDefined(); // „Arhive All Products”
	});

	it("each answers 301 to its successor, with and without the trailing slash", async () => {
		expect(redirects.length).toBeGreaterThan(90);
		for (const [path, target] of redirects) {
			for (const url of [path, `${path}/`]) {
				const res = await app.request(url);
				expect(res.status, url).toBe(301);
				expect(res.headers.get("location"), url).toBe(targetUrl(target));
			}
		}
	});

	it("every successor on this site is a page it serves", async () => {
		const here = new Set(redirects.filter(([, t]) => t.site === "psizone").map(([, t]) => t.path));
		expect(here.size).toBeGreaterThan(10);
		for (const path of here) expect((await app.request(path)).status, path).toBe(200);
	});

	it("WooCommerce listings („Arhive All Products”) lead to Hemi-Sync's site", async () => {
		for (const url of [
			"/product-category/all-products/",
			"/product-category/all-products/page/2/",
			"/product/gateway-experience/",
			"/product-tag/meditatie",
		]) {
			const res = await app.request(url);
			expect(res.status, url).toBe(301);
			expect(res.headers.get("location"), url).toBe("https://hemisync.psizone.ro/");
		}
	});

	it("an address nothing replaced is 410, pointing at the new site", async () => {
		for (const path of OLD_SITE_GONE) {
			const res = await app.request(`${path}/`);
			expect(res.status, path).toBe(410);
			expect(await res.text(), path).toContain("https://psizone.ro/");
		}
	});

	it("an unknown address is still 404, and today's pages are untouched", async () => {
		expect((await app.request("/nu-a-existat-niciodata")).status).toBe(404);
		for (const path of ["/copii/autism", "/metode/tms", "/contact"]) {
			expect((await app.request(path)).status, path).toBe(200);
		}
	});
});
