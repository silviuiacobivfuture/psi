import { readFileSync } from "node:fs";
import { pagePaths } from "@psi/ui";
import { describe, expect, it } from "vitest";
import { app } from "./server";

/**
 * QEEG, neurofeedback and TMS are no longer offered or promoted by the centre: no page, no message and
 * no sitemap entry may name them, and their old method addresses move on permanently.
 */
const RETIRED =
	/\btms\b|transcranian|transcranial|qeeg|neurofeedback|hart[ăa] cerebral|brain map|mapping cerebral/i;

describe("retired services: QEEG, neurofeedback and TMS", () => {
	it("no page the site serves, in either language, names them", async () => {
		const paths = pagePaths(app);
		expect(paths).toContain("/metode/evaluare");
		expect(paths).toContain("/en/metode/evaluare");
		for (const path of paths) {
			const res = await app.request(path);
			const body = await res.text();
			expect(RETIRED.exec(body)?.[0], path).toBeUndefined();
		}
	});

	it("no message, in either language, names them", () => {
		for (const locale of ["ro", "en"]) {
			const text = readFileSync(new URL(`../messages/${locale}.json`, import.meta.url), "utf8");
			expect(RETIRED.exec(text)?.[0], locale).toBeUndefined();
		}
	});

	it("the sitemap does not list them", async () => {
		const xml = await (await app.request("/sitemap.xml")).text();
		expect(xml).toContain("/metode/evaluare</loc>");
		expect(RETIRED.exec(xml)?.[0]).toBeUndefined();
	});

	it.each([
		["/metode/evaluare-qeeg", "/metode/evaluare"],
		["/metode/neurofeedback", "/metode"],
		["/metode/tms", "/metode"],
		["/en/metode/tms", "/en/metode"],
		["/en/metode/evaluare-qeeg", "/en/metode/evaluare"],
		["/en/metode/neurofeedback", "/en/metode"],
	])("%s moves permanently to %s", async (from, to) => {
		const res = await app.request(from);
		expect(res.status).toBe(301);
		expect(res.headers.get("location")).toBe(to);
		expect((await app.request(to)).status).toBe(200);
	});

	it("the old site's /tms/ moves permanently to the methods page", async () => {
		const res = await app.request("/tms/");
		expect(res.status).toBe(301);
		expect(new URL(res.headers.get("location") ?? "", "http://localhost").pathname).toBe("/metode");
	});
});
