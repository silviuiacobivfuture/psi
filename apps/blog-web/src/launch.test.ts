import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";

/**
 * blog.psizone.ro's launch items, through the blog's own app, as production runs it:
 *
 *  1. LANSARE-1 indexing: robots.txt allows and names the absolute sitemap; published pages carry
 *     no noindex; the deployment sets the switch.
 *  2. LANSARE-3 preview: every article's own cover as og:image (absolute, a file the blog serves),
 *     every other page the Psizone image; a large Twitter card everywhere.
 *  3. LANSARE-4: og:site_name is „Blog PSIZONE” in both languages.
 *  4. LANSARE-10: no page says „revizuit”; the front page and the footer name the two authors; the
 *     editorial page is „Cum scriem articolele”; „Urmărește-ne pe Facebook” at the top of the blog
 *     and after every article.
 */

vi.hoisted(() => {
	process.env.SITE_ENV = "production";
	process.env.PSI_ALLOW_INDEXING = "true";
	process.env.PSIZONE_URL = "https://psizone.ro";
	process.env.HEMISYNC_URL = "https://hemisync.psizone.ro";
	process.env.BLOG_URL = "https://blog.psizone.ro";
});

let app: { request: (u: string, i?: RequestInit) => Response | Promise<Response> };
let pages: ReadonlyArray<string> = [];
const PUBLIC = join(import.meta.dirname, "..", "public");
const DEFAULT_IMAGE = "https://psizone.ro/assets/brand/psizone-og.png";
const FACEBOOK = 'href="https://www.facebook.com/centrulpsizone" rel="me noopener"';

beforeAll(async () => {
	({ app } = await import("./server"));
	const xml = await (await app.request("/sitemap.xml")).text();
	pages = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1] ?? "").pathname);
}, 60_000);

async function html(path: string): Promise<string> {
	const res = await app.request(path);
	expect(res.status, path).toBe(200);
	expect(res.headers.get("x-robots-tag"), path).toBeNull();
	return res.text();
}

const meta = (page: string, attr: string, key: string): string | undefined =>
	new RegExp(`<meta ${attr}="${key}" content="([^"]*)"`).exec(page)?.[1];
const isArticle = (path: string): boolean => /^\/(en\/articles|articole)\//.test(path);
const isEn = (path: string): boolean => path === "/en" || path.startsWith("/en/");

describe("LANSARE-1: search engines may index the blog", () => {
	it("robots.txt allows everything and names the absolute sitemap", async () => {
		const body = await (await app.request("/robots.txt")).text();
		expect(body).toBe("User-agent: *\nAllow: /\nSitemap: https://blog.psizone.ro/sitemap.xml\n");
	});

	it("the production deployment turns indexing on", () => {
		const deployment = readFileSync(
			join(import.meta.dirname, "../../../gitops/services/blog-web/base/deployment.yaml"),
			"utf8",
		);
		expect(deployment).toMatch(/- \{ name: PSI_ALLOW_INDEXING, value: "true" \}/);
	});
});

describe("on every page in the sitemap", () => {
	it("lists the front pages and the published articles, in both languages", () => {
		expect(pages).toContain("/");
		expect(pages).toContain("/en");
		expect(pages.filter(isArticle).length).toBeGreaterThan(1);
	});

	it("LANSARE-1: no noindex; LANSARE-4: the site is „Blog PSIZONE”", async () => {
		for (const path of pages) {
			const page = await html(path);
			expect(page, path).not.toMatch(/name="robots"[^>]*noindex/);
			expect(meta(page, "property", "og:site_name"), path).toBe("Blog PSIZONE");
		}
	});

	it("LANSARE-3: an absolute picture with its alt text, and a large card", async () => {
		for (const path of pages) {
			const page = await html(path);
			const image = meta(page, "property", "og:image") ?? "";
			expect(meta(page, "property", "og:image:alt")?.length ?? 0, path).toBeGreaterThan(0);
			expect(meta(page, "name", "twitter:card"), path).toBe("summary_large_image");
			expect(meta(page, "name", "twitter:image"), path).toBe(image);
			if (isArticle(path)) {
				// The article's own cover: the widest WebP of its photo, a file this blog serves.
				expect(image, path).toMatch(/^https:\/\/blog\.psizone\.ro\/assets\/images\/.+\.webp$/);
				expect(existsSync(join(PUBLIC, new URL(image).pathname)), image).toBe(true);
			} else {
				expect(image, path).toBe(DEFAULT_IMAGE);
			}
		}
	});

	it("LANSARE-10: says nowhere that the articles are „revizuite” (the old slug aside)", async () => {
		for (const path of pages) {
			const text = (await html(path)).replaceAll("cum-scriem-si-revizuim-articolele", "");
			expect(text.toLowerCase(), path).not.toMatch(/revizui|reviewed/);
		}
	});

	it("LANSARE-10: the footer names the two authors", async () => {
		for (const path of pages) {
			expect(await html(path), path).toContain(
				isEn(path)
					? "Written by psychologists Daniela Turcu and Adrian Turcu, for parents, children, adults and seniors."
					: "Scris de psih. Daniela Turcu și psih. Adrian Turcu, pentru părinți, copii, adulți și seniori.",
			);
		}
	});

	it("LANSARE-10: „Urmărește-ne pe Facebook” on the front page and after every article, once", async () => {
		for (const path of pages.filter((p) => isArticle(p) || p === "/" || p === "/en")) {
			const page = await html(path);
			expect(page.split(FACEBOOK), path).toHaveLength(2);
			expect(page, path).toContain(
				isEn(path) ? "Follow us on Facebook" : "Urmărește-ne pe Facebook",
			);
		}
	});
});

describe("LANSARE-10: the front page and the editorial page", () => {
	it("the front page says who created the blog", async () => {
		expect(await html("/")).toContain("Creat de psih. Daniela Turcu și psih. Adrian Turcu");
		expect(await html("/en")).toContain("Created by psychologists Daniela Turcu and Adrian Turcu");
	});

	it("the editorial page is „Cum scriem articolele”, by the two of us, sources at the end", async () => {
		const page = await html("/articole/cum-scriem-si-revizuim-articolele");
		expect(page).toContain("<h1");
		expect(page).toMatch(/<h1[^>]*>Cum scriem articolele<\/h1>/);
		expect(page).toContain("psih. Daniela Turcu și psih. Adrian Turcu");
		expect(page).toContain("Sursele sunt trecute la finalul fiecărui articol.");
		const en = await html("/en/articles/cum-scriem-si-revizuim-articolele");
		expect(en).toMatch(/<h1[^>]*>How we write our articles<\/h1>/);
	});
});
