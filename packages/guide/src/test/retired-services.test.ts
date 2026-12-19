import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { voiceOf } from "../profiles/voices";
import { NEED_DESCRIPTIONS } from "../services/needs";
import { DECLARED_SERVICES } from "../services/registry";

/**
 * Psizone no longer offers or promotes QEEG or neurofeedback: the guide's own words never name
 * them. `profiles/scope.ts` is the one exception on purpose: it recognises the words in a
 * visitor's question, so such a question stays clinical ground and is never answered with a
 * sister brand.
 */
const RETIRED = /qeeg|neurofeedback|hart[ăa] cerebral|brain map|mapping cerebral/i;

describe("retired services: QEEG and neurofeedback in the Psizone guide", () => {
	it.each(["ro", "en"] as const)("the Psizone voice (%s) does not name them", (locale) => {
		expect(RETIRED.exec(voiceOf("psizone", locale))?.[0]).toBeUndefined();
	});

	it("no Psizone service names them, links to their old pages or is priced by their offerings", () => {
		const psizone = DECLARED_SERVICES.filter((s) => s.brand === "psizone");
		expect(psizone.length).toBeGreaterThan(0);
		for (const s of psizone) {
			const text = JSON.stringify(s);
			expect(RETIRED.exec(text)?.[0], s.id).toBeUndefined();
		}
		expect(psizone.find((s) => s.id === "psizone-evaluation")?.path).toBe("/metode/evaluare");
	});

	it("no need description names them", () => {
		for (const [need, text] of Object.entries(NEED_DESCRIPTIONS)) {
			expect(RETIRED.exec(text)?.[0], need).toBeUndefined();
		}
	});

	it("no profile or service source names them, apart from the question classifier", () => {
		for (const dir of ["profiles", "services"]) {
			const root = new URL(`../${dir}/`, import.meta.url);
			for (const file of readdirSync(root).filter((f) => f.endsWith(".ts"))) {
				if (dir === "profiles" && file === "scope.ts") continue;
				const text = readFileSync(new URL(file, root), "utf8");
				expect(RETIRED.exec(text)?.[0], `${dir}/${file}`).toBeUndefined();
			}
		}
	});
});
