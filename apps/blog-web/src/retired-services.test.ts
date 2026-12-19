import { readFileSync } from "node:fs";
import { TopicSchema } from "@psi/content";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { topicLabel } from "./content/topics";

/**
 * Psizone no longer offers or promotes QEEG or neurofeedback: the blog's own words (topic labels,
 * shelves, every message) never name them. Articles are the clinic's to unpublish in the CMS.
 */
const RETIRED = /qeeg|neurofeedback|hart[ăa] cerebral|brain map|mapping cerebral/i;

describe("retired services: QEEG and neurofeedback on the blog", () => {
	it.each(["ro", "en"] as const)("no topic label (%s) names them", (locale) => {
		for (const topic of TopicSchema.options) {
			expect(RETIRED.exec(topicLabel(topic, locale))?.[0], topic).toBeUndefined();
		}
	});

	it("the two former topics read as what remains", () => {
		expect(topicLabel("qeeg", "ro")).toBe("Evaluare");
		expect(topicLabel("qeeg", "en")).toBe("Assessment");
		expect(topicLabel("neuromodulare", "ro")).toBe("TMS");
		expect(topicLabel("neuromodulare", "en")).toBe("TMS");
	});

	// The message keys keep the topic's id (`topic_qeeg`), a contract with the content schema; the
	// words a reader sees are the values.
	it.each(["ro", "en"])("no message (%s) names them", (locale) => {
		const raw: unknown = JSON.parse(
			readFileSync(new URL(`../messages/${locale}.json`, import.meta.url), "utf8"),
		);
		const messages = z.record(z.string(), z.unknown()).parse(raw);
		for (const [key, value] of Object.entries(messages)) {
			expect(RETIRED.exec(String(value))?.[0], key).toBeUndefined();
		}
	});
});
