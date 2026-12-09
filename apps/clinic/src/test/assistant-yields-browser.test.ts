import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { launch } from "./browser";
import { type LiveConsole, serveConsole } from "./harness";

/**
 * The assistant's capsule floats at the foot of every screen. An open sheet (a new appointment) is modal and has its
 * save button at its own foot: the capsule steps out while the sheet is open, so it never covers that button, and comes
 * back when the sheet closes. On a phone and on a desktop alike.
 */
let live: LiveConsole;
let browser: Browser;
beforeAll(async () => {
	live = await serveConsole({ today: "2026-11-16" }, { assistant: true });
	browser = await launch();
});
afterAll(async () => {
	await browser.close();
	await live.close();
});

const capsuleShown = (page: Page): Promise<boolean> =>
	page.evaluate(() => {
		const nav = document.querySelector(".pz-compass");
		if (nav === null) throw new Error("no assistant capsule on the page");
		const bar = nav.querySelector(".pz-compass__bar") ?? nav;
		const s = getComputedStyle(bar);
		return s.visibility === "visible" && s.display !== "none";
	});

describe("the assistant steps out of an open sheet", () => {
	it.each([
		["phone", 375, 740],
		["desktop", 1280, 800],
	])("%s", async (_name, width, height) => {
		const context = await browser.newContext({ viewport: { width, height } });
		const page = await context.newPage();
		await page.goto(`${live.url}/calendar?date=2026-11-16`);
		expect(await capsuleShown(page)).toBe(true);

		await page.goto(`${live.url}/calendar?new=1&date=2026-11-16`);
		await page.waitForSelector("#editor-body >> visible=true");
		expect(await capsuleShown(page)).toBe(false);
		// Nothing of the capsule takes a click meant for the save button.
		const save = page.locator("#editor-body button[type=submit]").first();
		const box = await save.boundingBox();
		if (box === null) throw new Error("no save button");
		const hit = await page.evaluate(
			({ x, y }) => document.elementFromPoint(x, y)?.closest(".pz-compass") != null,
			{ x: box.x + box.width / 2, y: box.y + box.height / 2 },
		);
		expect(hit).toBe(false);

		await page.locator(".adm-sheet >> visible=true").locator(".adm-sheet__head button").click();
		await page.waitForFunction(() =>
			[...document.querySelectorAll(".adm-sheet")].every(
				(e) => getComputedStyle(e).display === "none",
			),
		);
		expect(await capsuleShown(page)).toBe(true);
		await context.close();
	});
});
