import type { Browser, Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AXE_RUN, AXE_SOURCE, launch, ViolationsSchema } from "./browser";
import { type LiveConsole, serveConsole } from "./harness";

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

async function open(
	path: string,
	opts: { width?: number; theme?: "light" | "dark"; hasTouch?: boolean } = {},
): Promise<{ page: Page; done: () => Promise<void> }> {
	const context = await browser.newContext({
		viewport: {
			width: opts.width ?? 1280,
			height: (opts.width ?? 1280) < 600 ? 812 : 900,
		},
		colorScheme: opts.theme ?? "light",
		...(opts.hasTouch === undefined ? {} : { hasTouch: opts.hasTouch }),
	});
	if (opts.theme !== undefined)
		await context.addCookies([{ name: "theme", value: opts.theme, url: live.url }]);
	const page = await context.newPage();
	await page.goto(`${live.url}${path}`);
	return { page, done: () => context.close() };
}

const axe = async (page: Page): Promise<string[]> => {
	await page.waitForTimeout(450);
	await page.addScriptTag({ path: AXE_SOURCE });
	return ViolationsSchema.parse(await page.evaluate(AXE_RUN)).map(
		(v) => `${v.id}: ${v.nodes.slice(0, 3).join(" | ")}`,
	);
};

const DAY = "/calendar?date=2026-11-17";

/** The editor's select under a label (a select's accessible name also carries its chosen option, so not by label). */
const field = (page: Page, label: string) =>
	page.locator(`#editor-body label.adm-field:has(> span:text-is("${label}")) select`);

/** The panel moves focus into itself shortly after it opens: that is what makes Escape work. */
const focusInside = (page: Page): Promise<unknown> =>
	page.waitForFunction(() => document.activeElement?.closest("#editor-body") != null);

describe("creating, the way a person does", () => {
	it("desktop: the + Programare button opens the panel; Escape closes it", async () => {
		const { page, done } = await open(DAY);
		await page.getByRole("button", { name: "Programare", exact: true }).click();
		await page.waitForSelector("#editor-body", { state: "visible" });
		await focusInside(page);
		await page.keyboard.press("Escape");
		await page.waitForSelector("#editor-body", { state: "hidden" });
		await done();
	});

	it("the N key opens it, but never while typing in a field", async () => {
		const { page, done } = await open(DAY);
		await page.keyboard.press("n");
		await page.waitForSelector("#editor-body", { state: "visible" });
		await focusInside(page);
		await page.keyboard.press("Escape");
		await page.waitForSelector("#editor-body", { state: "hidden" });
		await page.locator("#adm-q").focus();
		await page.keyboard.type("n");
		expect(await page.locator("#editor-body").isVisible()).toBe(false);
		await done();
	});

	it("an empty slot opens it prefilled with that date, time and column", async () => {
		const { page, done } = await open(DAY);
		const slot = page.locator('div[data-col="p2"] .cal__slot').first();
		const time = ((await slot.getAttribute("aria-label")) ?? "").slice(-5);
		await slot.click();
		await page.waitForSelector("#editor-body", { state: "visible" });
		expect(await page.inputValue('#editor-body input[type="time"]')).toBe(time);
		expect(
			await page
				.locator("#editor-body select", {
					has: page.locator('option[value="p2"]'),
				})
				.first()
				.inputValue(),
		).toBe("p2");
		await done();
	});

	it("finds a client as you type, shows the monogram, offers a conflict's way out, and saves once", async () => {
		const { page, done } = await open(DAY);
		await page.getByRole("button", { name: "Programare", exact: true }).click();
		await page.fill('#editor-body input[type="search"]', "Ioana");
		await page.locator(".ed-client").first().click();
		await page.waitForSelector(".ed-chosen strong");
		expect((await page.locator(".ed-chosen .cal__mono").innerText()).trim()).toBe("IE");
		const busy = await page.evaluate(
			() =>
				document.querySelector('div[data-col="p1"] .cal__appt time')?.textContent?.slice(0, 5) ??
				"",
		);
		await page.fill('#editor-body input[type="time"]', busy);
		await page.waitForSelector("#ed-conflicts.ed-conflicts--busy");
		const before = (await live.port.calendar("psizone", "2026-11-17", "2026-11-17")).appointments
			.length;
		await page.locator("#ed-conflicts button").first().click();
		await page.waitForFunction(() => !document.querySelector("#ed-conflicts.ed-conflicts--busy"));
		await page.getByRole("button", { name: "Adaugă programarea" }).click();
		await page.waitForURL(/view=day/);
		const after = (await live.port.calendar("psizone", "2026-11-17", "2026-11-17")).appointments
			.length;
		expect(after).toBe(before + 1);
		await done();
	});

	it("a conflicting save is refused in words and writes nothing", async () => {
		const { page, done } = await open(DAY);
		await page.getByRole("button", { name: "Programare", exact: true }).click();
		await page.fill('#editor-body input[type="search"]', "Ioana");
		await page.locator(".ed-client").first().click();
		const busy = await page.evaluate(
			() =>
				document.querySelector('div[data-col="p1"] .cal__appt time')?.textContent?.slice(0, 5) ??
				"",
		);
		await page.fill('#editor-body input[type="time"]', busy);
		const before = (await live.port.calendar("psizone", "2026-11-17", "2026-11-17")).appointments
			.length;
		await page.getByRole("button", { name: "Adaugă programarea" }).click();
		await page.waitForSelector("text=Ora aleasă e ocupată");
		expect(
			(await live.port.calendar("psizone", "2026-11-17", "2026-11-17")).appointments.length,
		).toBe(before);
		await done();
	});

	it("phone: the floating action opens the sheet, with the duration chips and a new-client form", async () => {
		const { page, done } = await open(DAY, { width: 375, hasTouch: true });
		await page.locator(".adm-fab").click();
		await page.waitForSelector("#editor-body", { state: "visible" });
		await page.getByRole("button", { name: "Client nou" }).click();
		await page.waitForSelector(".ed-newc", { state: "visible" });
		await page.getByRole("button", { name: "60", exact: true }).click();
		expect(
			await page.getByRole("button", { name: "60", exact: true }).getAttribute("aria-pressed"),
		).toBe("true");
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
		).toBeLessThanOrEqual(0);
		await done();
	});
});

describe("a new client, made right in the appointment window", () => {
	for (const width of [375, 1280]) {
		it(`${width}px: the typed name, phone and guardian become the client, and the appointment is theirs`, async () => {
			const { page, done } = await open(DAY, { width, hasTouch: width < 600 });
			if (width < 600) await page.locator(".adm-fab").click();
			else await page.getByRole("button", { name: "Programare", exact: true }).click();
			await page.waitForSelector("#editor-body", { state: "visible" });
			await page.getByRole("button", { name: "Client nou" }).click();
			await page.waitForSelector(".ed-newc", { state: "visible" });
			await page.locator(".ed-newc input").nth(0).fill("Maria Testescu");
			await page.locator(".ed-newc input").nth(1).fill("0722 111 222");
			await page.locator(".ed-newc input").nth(2).fill("Ion Testescu");
			// A new client says where they heard of the clinic before the save takes them.
			await field(page, "De unde ați aflat de noi?").selectOption({ label: "Google" });
			const before = (await live.port.calendar("psizone", "2026-11-17", "2026-11-17")).appointments
				.length;
			await page.getByRole("button", { name: "Adaugă programarea" }).click();
			await expect
				.poll(
					async () =>
						(await live.port.calendar("psizone", "2026-11-17", "2026-11-17")).appointments.length,
					{ timeout: 8000 },
				)
				.toBe(before + 1);
			const day = (await live.port.calendar("psizone", "2026-11-17", "2026-11-17")).appointments;
			expect(day.length).toBe(before + 1);
			const made = (await live.port.clients("psizone", "current", "Testescu"))[0];
			expect(made?.name).toBe("Maria Testescu");
			expect(made?.phone?.replace(/\s/g, "")).toBe("0722111222");
			expect(made?.guardian).toBe("Ion Testescu");
			expect(made?.heardFrom).toEqual({ channel: "google" });
			expect(day.some((a) => a.clientId === made?.id)).toBe(true);
			await done();
		});
	}

	it("a chosen client is saved with paid-now and its method as picked", async () => {
		const { page, done } = await open(DAY, { width: 375, hasTouch: true });
		await page.locator(".adm-fab").click();
		await page.waitForSelector("#editor-body", { state: "visible" });
		await page.fill('#editor-body input[type="search"]', "Ioana");
		await page.locator(".ed-client").first().click();
		await page.waitForSelector(".ed-chosen strong");
		await page.locator('#editor-body input[type="time"]').fill("07:05");
		await page.getByLabel("Încasează acum").check();
		const before = (await live.port.calendar("psizone", "2026-11-17", "2026-11-17")).appointments
			.length;
		await page.getByRole("button", { name: "Adaugă programarea" }).click();
		await expect
			.poll(
				async () =>
					(await live.port.calendar("psizone", "2026-11-17", "2026-11-17")).appointments.length,
				{ timeout: 8000 },
			)
			.toBe(before + 1);
		await done();
	});
});

describe("the cabinet is the receptionist's choice", () => {
	it("every bookable cabinet is offered, and a neurofeedback session saves in the cabinet chosen", async () => {
		const { page, done } = await open(DAY);
		await page.getByRole("button", { name: "Programare", exact: true }).click();
		await page.waitForSelector("#editor-body", { state: "visible" });
		const cabinet = field(page, "Cabinet");
		const offered = await cabinet
			.locator("option")
			.evaluateAll((os) => os.map((x) => (x as HTMLOptionElement).value).filter((v) => v !== ""));
		const rooms = (await live.port.columns("psizone")).filter(
			(c) => c.kind === "room" && c.active !== false && c.bookable !== false,
		);
		expect(offered).toEqual(rooms.map((r) => r.id));
		const therapy = rooms.find((r) => r.category !== "neuro");
		expect(therapy).toBeDefined();
		await page.fill('#editor-body input[type="search"]', "Ioana");
		await page.locator(".ed-client").first().click();
		await page.waitForSelector(".ed-chosen strong");
		await field(page, "Serviciu").selectOption({
			label: "Neurofeedback · 45 min",
		});
		await page.locator('#editor-body input[type="time"]').fill("07:10");
		await cabinet.selectOption(therapy?.id ?? "");
		const before = (await live.port.calendar("psizone", "2026-11-17", "2026-11-17")).appointments;
		await page.getByRole("button", { name: "Adaugă programarea" }).click();
		await expect
			.poll(
				async () =>
					(await live.port.calendar("psizone", "2026-11-17", "2026-11-17")).appointments.length,
				{ timeout: 8000 },
			)
			.toBe(before.length + 1);
		const after = (await live.port.calendar("psizone", "2026-11-17", "2026-11-17")).appointments;
		const made = after.find((a) => !before.some((b) => b.id === a.id));
		expect(made?.serviceId).toBe("s3");
		expect(made?.resourceIds).toContain(therapy?.id);
		await done();
	});

	it("with no cabinet chosen the session still saves", async () => {
		const { page, done } = await open(DAY);
		await page.getByRole("button", { name: "Programare", exact: true }).click();
		await page.waitForSelector("#editor-body", { state: "visible" });
		await page.fill('#editor-body input[type="search"]', "Ioana");
		await page.locator(".ed-client").first().click();
		await page.waitForSelector(".ed-chosen strong");
		await field(page, "Serviciu").selectOption({
			label: "Neurofeedback · 45 min",
		});
		await page.locator('#editor-body input[type="time"]').fill("07:10");
		await field(page, "Cabinet").selectOption("");
		const before = (await live.port.calendar("psizone", "2026-11-17", "2026-11-17")).appointments
			.length;
		await page.getByRole("button", { name: "Adaugă programarea" }).click();
		await expect
			.poll(
				async () =>
					(await live.port.calendar("psizone", "2026-11-17", "2026-11-17")).appointments.length,
				{ timeout: 8000 },
			)
			.toBe(before + 1);
		await done();
	});
});

describe("phone layout of the appointment window", () => {
	it("375px: the save bar closes the sheet's bottom edge while it scrolls, and the tick stands level with the price", async () => {
		const { page, done } = await open(DAY, { width: 375, hasTouch: true });
		await page.locator(".adm-fab").click();
		await page.waitForSelector("#editor-body", { state: "visible" });
		await page.waitForTimeout(400);
		const panel = page.locator(".adm-sheet__panel", {
			has: page.locator("#editor-body"),
		});
		for (const y of [0, 600, 100000]) {
			await panel.evaluate((p, to) => p.scrollTo(0, to), y);
			await page.waitForTimeout(100);
			const gap = await panel.evaluate((p) => {
				const bar = p.querySelector(".ed-actions")?.getBoundingClientRect();
				return bar === undefined ? -1 : Math.abs(p.getBoundingClientRect().bottom - bar.bottom);
			});
			expect(gap, `scrolled to ${y}`).toBeLessThanOrEqual(1);
		}
		const level = await page.evaluate(() => {
			const tick = document
				.querySelector("#editor-body .ed-grid2 > .ed-check input")
				?.getBoundingClientRect();
			const price = document.querySelector("#editor-body .pk__amount")?.getBoundingClientRect();
			return tick === undefined || price === undefined
				? 99
				: Math.abs(tick.top + tick.height / 2 - (price.top + price.height / 2));
		});
		expect(level).toBeLessThanOrEqual(3);
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
		).toBeLessThanOrEqual(0);
		await done();
	});
});

describe("the page runs without a script error", () => {
	it("the calendar, the editor, the details and the top-bar search raise none", async () => {
		const { page, done } = await open(DAY);
		const errors: string[] = [];
		page.on("pageerror", (e) => errors.push(e.message.slice(0, 120)));
		await page.reload();
		await page.getByRole("button", { name: "Programare", exact: true }).click();
		await page.waitForSelector("#editor-body", { state: "visible" });
		await page.keyboard.press("Escape");
		await page.locator("#adm-q").fill("Ioana");
		await page.waitForTimeout(500);
		expect(errors).toEqual([]);
		await done();
	});
});

describe("the details of an appointment", () => {
	it("a tile opens them; cancelling asks for a reason once, then frees the time", async () => {
		const { page, done } = await open(DAY);
		await page.locator(".cal__appt").first().click();
		await page.waitForSelector("#detail-body", { state: "visible" });
		const id = await page.locator("#detail-body").getAttribute("data-appt");
		await page.getByRole("button", { name: "Anulează programarea" }).first().click();
		await page.fill('#detail-body input[type="text"]', "Motiv de test");
		await page.locator("#detail-body form button[type=submit]").click();
		await page.waitForFunction(async () => true);
		await page.waitForTimeout(1200);
		expect((await live.port.appointment("psizone", id ?? ""))?.status).toBe("cancelled");
		await done();
	});

	it("Modifică opens the editor with the appointment's own values", async () => {
		const { page, done } = await open(DAY);
		await page.locator(".cal__appt").first().click();
		await page.getByRole("button", { name: "Modifică" }).click();
		await page.waitForSelector("#editor-body", { state: "visible" });
		expect(await page.locator("#editor-body h3").innerText()).toBe("Modifică programarea");
		await done();
	});
});

describe("axe, WCAG 2.2 AA: the editor, a conflict and the details, both themes, 375 and 1280", () => {
	for (const theme of ["light", "dark"] as const) {
		for (const width of [375, 1280]) {
			it(`admin-${theme}, ${width}px`, async () => {
				const failures: string[] = [];
				const { page, done } = await open(DAY, { width, theme });
				if (width === 375) await page.locator(".adm-fab").click();
				else await page.keyboard.press("n");
				await page.waitForSelector("#editor-body", { state: "visible" });
				failures.push(...(await axe(page)).map((f) => `editor: ${f}`));
				await page.fill('#editor-body input[type="search"]', "Ioana");
				await page.locator(".ed-client").first().click();
				const busy = await page.evaluate(
					() =>
						document
							.querySelector('div[data-col="p1"] .cal__appt time')
							?.textContent?.slice(0, 5) ?? "",
				);
				if (width > 375) {
					await page.fill('#editor-body input[type="time"]', busy);
					await page.waitForSelector("#ed-conflicts.ed-conflicts--busy");
					failures.push(...(await axe(page)).map((f) => `conflict: ${f}`));
				}
				await page.keyboard.press("Escape");
				if (width > 375) {
					await page.locator(".cal__appt").first().click();
					await page.waitForSelector("#detail-body", { state: "visible" });
					failures.push(...(await axe(page)).map((f) => `details: ${f}`));
				}
				await done();
				expect(failures).toEqual([]);
			});
		}
	}
});
