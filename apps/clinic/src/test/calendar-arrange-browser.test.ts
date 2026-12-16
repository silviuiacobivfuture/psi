import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AXE_RUN, AXE_SOURCE, launch, ViolationsSchema } from "./browser";
import { type LiveConsole, serveConsole } from "./harness";

/**
 * "Aranjează" in a real browser (INBUNATATI-7). Named cases:
 *
 * - by mouse: a column moved up is one place higher in the sheet; the first's "up" and the last's "down" are disabled;
 * - by keyboard: Enter on "up" moves it and keeps the focus on that column's arrows, so it can be moved again;
 * - the save: the sheet closes, the toast says so, the calendar draws the new order at once;
 * - Escape closes the sheet without saving;
 * - accessible: axe WCAG 2.2 AA on the open sheet, in the light and the dark theme.
 */
let live: LiveConsole;
let browser: Browser;
const DAY = "/calendar?view=day&date=2026-11-16";
beforeAll(async () => {
	browser = await launch();
	live = await serveConsole({ today: "2026-11-16" });
});
afterAll(async () => {
	await browser.close();
	await live.close();
});

async function opened(theme: "light" | "dark" = "light"): Promise<Page> {
	const context = await browser.newContext({
		viewport: { width: 1366, height: 768 },
		colorScheme: theme,
	});
	await context.addCookies([{ name: "theme", value: theme, url: live.url }]);
	const page = await context.newPage();
	await page.goto(`${live.url}${DAY}`);
	await page.waitForSelector(".cal__col");
	await page.click("[data-arrange-open]");
	await page.waitForSelector(".cal-arrange__row");
	return page;
}

const rows = (page: Page): Promise<string[]> =>
	page.locator(".cal-arrange__name").allTextContents();
const heads = (page: Page): Promise<string[]> =>
	page.locator(".cal__colname > span").allTextContents();

describe("arranging the columns in a browser", () => {
	it("by mouse: up moves one place; the ends' arrows are disabled", async () => {
		const page = await opened();
		const before = await rows(page);
		expect(before.length).toBeGreaterThan(2);
		await expect(
			page.locator(".cal-arrange__row").first().locator("[data-dir=up]").isDisabled(),
		).resolves.toBe(true);
		await expect(
			page.locator(".cal-arrange__row").last().locator("[data-dir=down]").isDisabled(),
		).resolves.toBe(true);
		await page.locator(".cal-arrange__row").nth(2).locator("[data-dir=up]").click();
		await page.waitForFunction(
			(name) => document.querySelectorAll(".cal-arrange__name")[1]?.textContent === name,
			before[2],
		);
		expect(await rows(page)).toEqual([before[0], before[2], before[1], ...before.slice(3)]);
		await page.context().close();
	});

	it("by keyboard: Enter moves it, the focus stays with the column, Enter again moves it again", async () => {
		const page = await opened();
		const before = await rows(page);
		const name = before[2] ?? "";
		await page.locator(".cal-arrange__row").nth(2).locator("[data-dir=up]").focus();
		await page.keyboard.press("Enter");
		await page.waitForFunction(
			(n) => document.querySelectorAll(".cal-arrange__name")[1]?.textContent === n,
			name,
		);
		await page.waitForFunction(
			(n) =>
				document.activeElement?.closest(".cal-arrange__row")?.textContent?.includes(n) === true,
			name,
		);
		await page.keyboard.press("Enter");
		await page.waitForFunction(
			(n) => document.querySelectorAll(".cal-arrange__name")[0]?.textContent === n,
			name,
		);
		await page.context().close();
	});

	it("the save closes the sheet and the calendar draws the new order at once", async () => {
		const page = await opened();
		const before = await rows(page);
		const last = before.at(-1) ?? "";
		for (let i = 0; i < before.length - 1; i++) {
			const at = before.length - 1 - i;
			await page.locator(".cal-arrange__row").nth(at).locator("[data-dir=up]").click();
			await page.waitForFunction(
				([n, to]) => document.querySelectorAll(".cal-arrange__name")[to]?.textContent === n,
				[last, at - 1] as const,
			);
		}
		await page.getByRole("button", { name: "Salvează ordinea" }).click();
		await page.waitForSelector("text=Ordinea coloanelor a fost salvată.");
		await page.waitForSelector(".cal-arrange__row", { state: "hidden" });
		await page.waitForFunction(
			(n) => document.querySelector(".cal__colname > span")?.textContent === n,
			last,
		);
		expect((await heads(page))[0]).toBe(last);
		// Reloaded: the order is the clinic's, kept by the service.
		await page.reload();
		await page.waitForSelector(".cal__col");
		expect((await heads(page))[0]).toBe(last);
		await page.context().close();
	});

	it("Escape closes the sheet without saving", async () => {
		const page = await opened();
		const headsBefore = await heads(page);
		await page.locator(".cal-arrange__row").nth(1).locator("[data-dir=up]").click();
		await page.waitForTimeout(300);
		await page.keyboard.press("Escape");
		await page.waitForSelector(".cal-arrange__row", { state: "hidden" });
		await page.reload();
		await page.waitForSelector(".cal__col");
		expect(await heads(page)).toEqual(headsBefore);
		await page.context().close();
	});

	it.each([
		"light",
		"dark",
	] as const)("axe WCAG 2.2 AA on the open sheet, admin-%s", async (theme) => {
		const page = await opened(theme);
		await page.evaluate(() =>
			Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))),
		);
		await page.addScriptTag({ path: AXE_SOURCE });
		const violations = ViolationsSchema.parse(await page.evaluate(AXE_RUN));
		expect(violations.map((v) => `${v.id} ${v.nodes.slice(0, 3).join(" | ")}`)).toEqual([]);
		await page.context().close();
	});
});
