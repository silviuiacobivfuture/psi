import type { Browser, Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { launch } from "./browser";
import { type LiveConsole, serveConsole } from "./harness";

/**
 * A save that is refused says WHICH field is wrong, in words, and outlines that field; nothing is written. A calendar
 * that takes no appointments (reception) is never offered, and if one is sent anyway it is named as the field to change.
 */
let live: LiveConsole;
let browser: Browser;
beforeAll(async () => {
	browser = await launch();
});
afterAll(async () => {
	await browser.close();
});
beforeEach(async () => {
	live = await serveConsole({ today: "2026-11-16" });
});
afterEach(async () => {
	await live.close();
});

const DAY = "2026-11-17";

async function openEditor(width: number): Promise<{ page: Page; done: () => Promise<void> }> {
	const context = await browser.newContext({
		viewport: { width, height: width < 600 ? 812 : 900 },
		...(width < 600 ? { hasTouch: true } : {}),
	});
	const page = await context.newPage();
	await page.goto(`${live.url}/calendar?date=${DAY}`);
	if (width < 600) await page.locator(".adm-fab").click();
	else await page.getByRole("button", { name: "Programare", exact: true }).click();
	await page.waitForSelector("#editor-body", { state: "visible" });
	return { page, done: () => context.close() };
}

const select = (page: Page, label: string) =>
	page.locator(`#editor-body label.adm-field:has(> span:text-is("${label}")) select`);
const toastText = (page: Page) => page.locator("#adm-toasts").innerText();
const count = async (): Promise<number> =>
	(await live.port.calendar("psizone", DAY, DAY)).appointments.length;

async function chooseClient(page: Page): Promise<void> {
	await page.fill('#editor-body input[type="search"]', "Ioana");
	await page.locator("#editor-body .ed-results button").first().click();
	await page.waitForSelector("#editor-body .ed-chosen", { state: "visible" });
}

describe("a refused save names the field and outlines it", () => {
	for (const width of [375, 1280]) {
		it(`${width}px: no client chosen: the client search is outlined and named; nothing written`, async () => {
			const { page, done } = await openEditor(width);
			const before = await count();
			await page.getByRole("button", { name: "Adaugă programarea" }).click();
			await expect.poll(() => toastText(page)).toContain("Alege un client");
			expect(
				await page.locator('#editor-body input[type="search"]').getAttribute("aria-invalid"),
			).toBe("true");
			expect(await select(page, "Serviciu").getAttribute("aria-invalid")).toBe("false");
			expect(await count()).toBe(before);
			await done();
		});
	}

	it("a calendar that takes no appointments is named as „Calendar” and outlined; nothing written", async () => {
		const { page, done } = await openEditor(1280);
		await chooseClient(page);
		const reception = (await live.port.catalogColumns("psizone")).find(
			(c) => c.kind === "person" && c.bookable === false,
		);
		// Sent as if it were offered (a page left open, a person since made reception): the save still refuses it.
		const id = reception?.id ?? "reception-desk";
		await select(page, "Calendar").evaluate((el, value) => {
			if (!(el instanceof HTMLSelectElement)) throw new Error("not a select");
			el.add(new Option("Recepție", value));
			el.value = value;
			el.dispatchEvent(new Event("change", { bubbles: true }));
		}, id);
		const before = await count();
		await page.getByRole("button", { name: "Adaugă programarea" }).click();
		await expect.poll(() => toastText(page)).toContain("La „Calendar” alege un terapeut");
		expect(await select(page, "Calendar").getAttribute("aria-invalid")).toBe("true");
		expect(await count()).toBe(before);
		await done();
	});

	it("an unreadable field is named by its label (a note over 1000 characters: „Notă”); nothing written", async () => {
		const { page, done } = await openEditor(1280);
		await chooseClient(page);
		const note = page.locator("#editor-body textarea").first();
		await note.evaluate((el) => {
			if (!(el instanceof HTMLTextAreaElement)) throw new Error("not a textarea");
			el.removeAttribute("maxlength");
		});
		await note.fill("x".repeat(1001));
		const before = await count();
		await page.getByRole("button", { name: "Adaugă programarea" }).click();
		await expect.poll(() => toastText(page)).toContain("Verifică: Notă");
		expect(await note.getAttribute("aria-invalid")).toBe("true");
		expect(await count()).toBe(before);
		await done();
	});

	it("once corrected, the appointment saves", async () => {
		const { page, done } = await openEditor(1280);
		await page.getByRole("button", { name: "Adaugă programarea" }).click();
		await expect.poll(() => toastText(page)).toContain("Alege un client");
		await chooseClient(page);
		const before = await count();
		await page.getByRole("button", { name: "Adaugă programarea" }).click();
		await expect.poll(count, { timeout: 8000 }).toBe(before + 1);
		await done();
	});
});
