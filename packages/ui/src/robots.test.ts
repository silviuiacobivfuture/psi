import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { applyIndexingPolicy } from "./robots";

/** The indexing switch: only `PSI_ALLOW_INDEXING=true` opens a site to search engines. */
function site(env: Record<string, string>, sitemap?: string): Hono {
	const app = new Hono();
	applyIndexingPolicy(app, env, sitemap === undefined ? {} : { sitemap });
	app.get("/", (c) => c.text("home"));
	return app;
}

const SITEMAP = "https://psizone.ro/sitemap.xml";

describe("applyIndexingPolicy", () => {
	it("allows indexing and names the sitemap when the switch is exactly true", async () => {
		const app = site({ PSI_ALLOW_INDEXING: "true" }, SITEMAP);
		expect(applyIndexingPolicy(new Hono(), { PSI_ALLOW_INDEXING: "true" })).toBe("index");
		expect(await (await app.request("/robots.txt")).text()).toBe(
			`User-agent: *\nAllow: /\nSitemap: ${SITEMAP}\n`,
		);
		expect((await app.request("/")).headers.get("x-robots-tag")).toBeNull();
	});

	it("prints no Sitemap line when the site names none", async () => {
		const app = site({ PSI_ALLOW_INDEXING: "true" });
		expect(await (await app.request("/robots.txt")).text()).toBe("User-agent: *\nAllow: /\n");
	});

	for (const [why, env] of [
		["unset", {}],
		["false", { PSI_ALLOW_INDEXING: "false" }],
		["not lower-case", { PSI_ALLOW_INDEXING: "TRUE" }],
		["empty", { PSI_ALLOW_INDEXING: "" }],
	] as const) {
		it(`keeps search engines out when the switch is ${why}, and never advertises the sitemap`, async () => {
			const app = site(env, SITEMAP);
			expect(applyIndexingPolicy(new Hono(), env)).toBe("noindex");
			const robots = await app.request("/robots.txt");
			expect(await robots.text()).toBe("User-agent: *\nDisallow: /\n");
			expect((await app.request("/")).headers.get("x-robots-tag")).toBe("noindex, nofollow");
		});
	}
});
