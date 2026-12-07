import type { AddressInfo } from "node:net";
import { serve } from "@hono/node-server";
import { AXE_RUN, AXE_SOURCE, launch, ViolationsSchema } from "@psi/ui/browser-testing";
import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { announceOfferings, type FakeCms, startFakeCms } from "./fake-cms";

/**
 * "Servicii și prețuri" in a real Chromium, styled by the app's compiled app.css: axe WCAG 2.2 AA
 * (contrast included) in both themes, with prices and without; the booking button by keyboard;
 * no sideways scroll on a phone.
 */

vi.hoisted(() => {
	process.env.SITE_ENV = "production";
});
const SECRET = "k".repeat(40);
let cms: FakeCms;
let browser: Browser;
let base: string;
let close: () => void;
let request: (u: string, i?: RequestInit) => Response | Promise<Response>;

beforeAll(async () => {
	cms = await startFakeCms();
	vi.stubEnv("CMS_URL", cms.url);
	vi.stubEnv("CMS_REVALIDATE_SECRET", SECRET);
	const { app } = await import("./server");
	request = (u, i) => app.request(u, i);
	const server = serve({ fetch: app.fetch, port: 0, hostname: "127.0.0.1" });
	await new Promise<void>((resolve) => server.once("listening", () => resolve()));
	base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	close = () => server.close();
	browser = await launch();
}, 60_000);

afterAll(async () => {
	await browser?.close();
	close?.();
	await cms?.close();
	vi.unstubAllEnvs();
});

async function setPrices(published: boolean): Promise<void> {
	cms.offerings = published
		? [
				{
					brand: "psizone",
					slug: "logopedie",
					title: { ro: "Logopedie", en: "Speech therapy" },
					price: { mode: "fixed", amount: 130 },
					priceNote: { ro: "pe ședință", en: "per session" },
					sortOrder: 10,
				},
			]
		: [];
	await request("/__cms/revalidate", announceOfferings(SECRET));
	const want = published ? "130 lei" : "Lista de prețuri nu e publicată";
	for (let i = 0; i < 100; i++) {
		if ((await (await request("/servicii-si-preturi")).text()).includes(want)) return;
		await new Promise((r) => setTimeout(r, 50));
	}
	throw new Error("prices did not reach the site");
}

async function open(
	theme: "light" | "dark",
	width = 1280,
	path = "/servicii-si-preturi",
): Promise<Page> {
	const context = await browser.newContext({
		viewport: { width, height: 900 },
		reducedMotion: "reduce",
	});
	await context.addCookies([{ name: "theme", value: `psizone-${theme}`, url: base }]);
	const page = await context.newPage();
	await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
	return page;
}

async function violations(page: Page) {
	await page.addScriptTag({ path: AXE_SOURCE });
	return ViolationsSchema.parse(await page.evaluate(AXE_RUN));
}

describe("the prices page in a browser", () => {
	for (const published of [true, false])
		for (const theme of ["light", "dark"] as const)
			it(`axe WCAG 2.2 AA, ${theme} theme, ${published ? "with prices" : "nothing published"}`, async () => {
				await setPrices(published);
				const page = await open(theme);
				expect(await violations(page)).toEqual([]);
				await page.context().close();
			});

	for (const theme of ["light", "dark"] as const)
		it(`the home's prices block passes axe in the ${theme} theme`, async () => {
			await setPrices(true);
			const page = await open(theme, 1280, "/");
			await page.locator("#preturi").scrollIntoViewIfNeeded();
			await page.addScriptTag({ path: AXE_SOURCE });
			const found = ViolationsSchema.parse(
				await page.evaluate(
					AXE_RUN.replace("axe.run(document", 'axe.run(document.getElementById("preturi")'),
				),
			);
			expect(found).toEqual([]);
			await page.context().close();
		});

	it("the list is announced by its heading, and the booking button is reached and followed by keyboard", async () => {
		await setPrices(true);
		const page = await open("light");
		const list = page.getByRole("region", { name: "Lista de prețuri" });
		await expect(list.getByRole("term").first().textContent()).resolves.toContain("Logopedie");
		await expect(list.getByRole("definition").first().textContent()).resolves.toContain("130 lei");
		const book = list.getByRole("link", { name: "Programează-te" });
		await book.focus();
		await expect(book.evaluate((el) => el === document.activeElement)).resolves.toBe(true);
		await Promise.all([page.waitForURL(/\/programare$/), page.keyboard.press("Enter")]);
		await page.context().close();
	});

	it("no sideways scroll on a phone", async () => {
		await setPrices(true);
		const page = await open("dark", 360);
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
		);
		expect(overflow).toBeLessThanOrEqual(0);
		await page.context().close();
	});
});
