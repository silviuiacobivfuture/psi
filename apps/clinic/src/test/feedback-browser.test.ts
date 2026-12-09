import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { launch } from "./browser";
import { type LiveConsole, serveConsole } from "./harness";

/**
 * The session feedback form on a phone (375px), in a real browser: what a therapist taps between two sessions. The
 * lines appear only when an answer asks for one, and are then required for "Finalizează" (never for the draft); „nimic
 * deosebit” stands alone; the kind of session opens its own part; nothing scrolls sideways; every chip is a 44px target.
 */
let live: LiveConsole;
let browser: Browser;
const FORM = "/clients/c1/records/new?form=session-feedback";

beforeAll(async () => {
	live = await serveConsole({ today: "2026-11-16" });
	browser = await launch();
});
afterAll(async () => {
	await browser.close();
	await live.close();
});

async function phone(): Promise<{ page: Page; done: () => Promise<void> }> {
	const context = await browser.newContext({
		viewport: { width: 375, height: 812 },
		hasTouch: true,
	});
	const page = await context.newPage();
	await page.goto(`${live.url}${FORM}`);
	return { page, done: () => context.close() };
}

const shown = (page: Page, field: string): Promise<boolean> =>
	page.locator(`[data-field="${field}"]`).first().isVisible();

describe("the session feedback on a phone", () => {
	it("fits the screen: no sideways scroll, and every chip is at least 44px tall", async () => {
		const { page, done } = await phone();
		const m = await page.evaluate(() => ({
			overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
			chips: [...document.querySelectorAll(".sf-chip")]
				.map((c) => c.getBoundingClientRect())
				.filter((r) => r.width > 0)
				.map((r) => Math.round(r.height)),
		}));
		expect(m.overflow).toBeLessThanOrEqual(0);
		expect(m.chips.length).toBeGreaterThan(10);
		expect(m.chips.every((h) => h >= 44)).toBe(true);
		// A picture of it to look at, when asked for (FEEDBACK_SHOT=<file.png>).
		const shot = process.env.FEEDBACK_SHOT;
		if (shot !== undefined) await page.screenshot({ path: shot, fullPage: true });
		await done();
	});

	it("shows the line after „altceva” only once it is ticked, and requires it only then", async () => {
		const { page, done } = await phone();
		expect(await shown(page, "arrival_other")).toBe(false);
		await page.getByText("altceva", { exact: true }).first().tap();
		expect(await shown(page, "arrival_other")).toBe(true);
		expect(
			await page
				.locator('[name="f.arrival_other"]')
				.evaluate((e) => (e as HTMLInputElement).required),
		).toBe(true);
		await page.getByText("calm", { exact: true }).first().tap();
		expect(await shown(page, "arrival_other")).toBe(false);
		expect(
			await page
				.locator('[name="f.arrival_other"]')
				.evaluate((e) => (e as HTMLInputElement).required),
		).toBe(false);
		await done();
	});

	it("keeps „nimic deosebit” alone, and asks for a line after any other behaviour", async () => {
		const { page, done } = await phone();
		const box = (v: string) => page.locator(`[name="f.behaviours"][value="${v}"]`);
		await box("criza").check();
		expect(await shown(page, "behaviour_note")).toBe(true);
		await box("nimic").check();
		expect(await box("criza").isChecked()).toBe(false);
		expect(await shown(page, "behaviour_note")).toBe(false);
		await box("fuga").check();
		expect(await box("nimic").isChecked()).toBe(false);
		await done();
	});

	it("opens the part of the kind picked, and only that one", async () => {
		const { page, done } = await phone();
		expect(await shown(page, "nf_programs")).toBe(false);
		await page.locator('[name="f.session_kind"][value="neurofeedback"]').check();
		expect(await shown(page, "nf_programs")).toBe(true);
		expect(await shown(page, "aba_target")).toBe(false);
		await page.locator('[name="f.session_kind"][value="aba"]').check();
		expect(await shown(page, "nf_programs")).toBe(false);
		expect(await shown(page, "aba_target")).toBe(true);
		await done();
	});

	it("asks the browser for the evolution before finalising, never before a draft", async () => {
		const { page, done } = await phone();
		const valid = () =>
			page
				.locator('form[data-form="record"]')
				.evaluate((f) => (f as HTMLFormElement).checkValidity());
		expect(await valid()).toBe(false);
		expect(
			await page
				.locator('button[value="draft"]')
				.evaluate((b) => (b as HTMLButtonElement).formNoValidate),
		).toBe(true);
		await page.locator('[name="f.evolution"][value="progres"]').check();
		expect(await valid()).toBe(true);
		await page.locator('[name="f.evolution"][value="regres"]').check();
		expect(await valid()).toBe(false);
		await page.locator('[name="f.evolution_note"]').fill("nu mai cere singur");
		expect(await valid()).toBe(true);
		await done();
	});

	it("adds and removes objectives, clearing the last one's ticks rather than its choices", async () => {
		const { page, done } = await phone();
		await page.getByRole("button", { name: "Adaugă un obiectiv" }).tap();
		expect(await page.locator(".sf-objective >> visible=true").count()).toBe(2);
		await page.locator('[name="f.objectives.1.result"][value="independent"]').check();
		await page.getByRole("button", { name: "Scoate obiectivul" }).nth(1).tap();
		expect(await page.locator(".sf-objective >> visible=true").count()).toBe(1);
		const result = page.locator('[name="f.objectives.0.result"][value="cu_ajutor"]');
		await result.check();
		await page.getByRole("button", { name: "Scoate obiectivul" }).first().tap();
		expect(await result.isChecked()).toBe(false);
		expect(await result.getAttribute("value")).toBe("cu_ajutor");
		await done();
	});
});
