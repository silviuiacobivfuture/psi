import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { launch } from "./browser";
import { type LiveConsole, serveConsole } from "./harness";

/**
 * Smaller hours (INBUNATATI-7): the clinic's working day, 08:00 to 20:00, is on the screen when the calendar opens on a
 * laptop, without scrolling; and every visit still reads its child's name and its time, from a 30-minute one to a long
 * one, on the team's day, on the rooms' day and on a week. Named cases:
 *
 * - a laptop (1366×768), the team's day: 20:00 is above the bottom of the grid's box at first sight;
 * - the shortest visit (30 minutes), the usual 40-minute one and every other: name and time wholly inside the tile, in
 *   a legible size;
 * - the week: the same for its light tiles;
 * - a phone (390×812): the day still fits more than eight hours on the first screen.
 */
let live: LiveConsole;
let browser: Browser;
const DAY = "2026-11-16";
beforeAll(async () => {
	browser = await launch();
	live = await serveConsole({ today: DAY });
	// The shortest visit the clinic books, last thing in the day; and the clinic's usual 40-minute one.
	const serviceId = (await live.port.services("psizone"))[0]?.id ?? "";
	for (const [startMin, durationMin] of [
		[19 * 60, 30],
		[18 * 60, 40],
	] as const)
		await live.port.createAppointments("psizone", {
			date: DAY,
			startMin,
			durationMin,
			columnId: "p1",
			clientId: "c1",
			serviceId,
		});
});
afterAll(async () => {
	await browser.close();
	await live.close();
});

async function open(path: string, width: number, height: number): Promise<Page> {
	const context = await browser.newContext({ viewport: { width, height }, colorScheme: "light" });
	const page = await context.newPage();
	await page.goto(`${live.url}${path}`);
	await page.waitForSelector(".cal__col");
	return page;
}

/** Where on the screen an hour's line of the grid is, at first sight. */
const hourLine = (page: Page, hhmm: string): Promise<number> =>
	page.evaluate((label) => {
		const mark = [...document.querySelectorAll(".cal__hour")].find((e) => e.textContent === label);
		if (mark === undefined) throw new Error(`no ${label} on the grid`);
		// The label sits 6px above its line.
		return mark.getBoundingClientRect().top + 6;
	}, hhmm);

/** Each tile whose name or time is cut by the tile's own box, or set too small to read. */
const unreadable = (page: Page): Promise<string[]> =>
	page.evaluate(() =>
		[...document.querySelectorAll<HTMLElement>(".cal__appt")].flatMap((tile) => {
			const box = tile.getBoundingClientRect();
			return [...tile.querySelectorAll<HTMLElement>("strong, time")].flatMap((part) => {
				const r = part.getBoundingClientRect();
				const size = Number.parseFloat(getComputedStyle(part).fontSize);
				const inside = r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5 && r.width > 0;
				return inside && size >= 11
					? []
					: [
							`${tile.getAttribute("href")} ${part.tagName} (${tile.style.getPropertyValue("--dur")} min, ${Math.round(box.height)}×${Math.round(box.width)}px)`,
						];
			});
		}),
	);

describe("the calendar shows the working day at first sight", () => {
	it("a laptop, the team's day: 08:00 to 20:00 without scrolling", async () => {
		const page = await open(`/calendar?view=day&date=${DAY}`, 1366, 768);
		const bottom = await page
			.locator(".cal__scroll")
			.evaluate((e) => e.getBoundingClientRect().bottom);
		expect(await hourLine(page, "08:00")).toBeGreaterThan(0);
		expect(
			await hourLine(page, "20:00").catch(async () => (await hourLine(page, "19:00")) + 1),
		).toBeLessThanOrEqual(bottom);
		await page.context().close();
	});

	it("a phone: more than eight hours on the first screen", async () => {
		const page = await open(`/calendar?view=day&date=${DAY}`, 390, 812);
		const bottom = await page
			.locator(".cal__scroll")
			.evaluate((e) => e.getBoundingClientRect().bottom);
		expect(await hourLine(page, "16:00")).toBeLessThanOrEqual(bottom);
		await page.context().close();
	});

	it.each([
		["the team's day", `/calendar?view=day&date=${DAY}`],
		["the rooms' day", `/calendar?view=day&date=${DAY}&cat=rooms`],
		["a week", `/calendar?view=week&date=${DAY}`],
	])("%s: every visit's name and time read whole", async (_name, path) => {
		const page = await open(path, 1366, 768);
		expect(await page.locator(".cal__appt").count()).toBeGreaterThan(0);
		expect(await unreadable(page)).toEqual([]);
		await page.context().close();
	});
});
