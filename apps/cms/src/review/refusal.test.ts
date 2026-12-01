import { describe, expect, it } from "vitest";
import { FIELD_NAMES, type MissingField } from "../labels";
import type { Refusal } from "./decide";
import {
	publishRefusalMessage,
	type RefusalContext,
	refusalFieldErrors,
	refusalItems,
} from "./refusal";

/**
 * The message an editor reads when publishing is refused: plain words, what is missing, who can
 * approve and how. One case per refusal reason; none may read as a failed save or name a field by
 * its code. Payload's error toast shows the text before the first colon as a heading and lists
 * the rest split at commas, so the shape is asserted too.
 */
const base: RefusalContext = {
	missing: [],
	refusals: [],
	clinical: true,
	stage: "draft",
	approvers: ["Ana Pop", "Dan Turcu"],
};
const ctx = (c: Partial<RefusalContext>): RefusalContext => ({ ...base, ...c });
const ro = (c: Partial<RefusalContext>): string => publishRefusalMessage(ctx(c), "ro");
const en = (c: Partial<RefusalContext>): string => publishRefusalMessage(ctx(c), "en");
const notApproved = (...l: Array<"ro" | "en">): Refusal[] =>
	l.map((locale) => ({ locale, reason: "not-approved" as const }));

/** The toast's reading of a message (Payload's createErrorsFromMessage). */
function toast(message: string): { heading: string; items: string[] } {
	const i = message.indexOf(":");
	return {
		heading: message.slice(0, i),
		items: message
			.slice(i + 1)
			.split(",")
			.map((s) => s.trim()),
	};
}

/** The owner's screenshot, 29 Nov: a new health article, no author, nobody approved it. */
const owners: Partial<RefusalContext> = {
	missing: ["author", "reviewer", "reviewedAt"],
	refusals: notApproved("ro", "en"),
};

describe("the publish refusal, in plain Romanian", () => {
	it("the owner's case: a heading and one item per problem", () => {
		expect(toast(ro(owners))).toEqual({
			heading: "Nu se poate publica încă",
			items: [
				"completați câmpul Autor (fila Semnătură)",
				"lipsește aprobarea unui revizor clinic pentru română și engleză",
				"apăsați „Trimite la revizuire” în panoul Revizuire; un revizor clinic aprobă apoi fiecare limbă și semnează articolul",
				"pot aproba: Ana Pop sau Dan Turcu",
			],
		});
	});

	it("every item survives the toast's comma split whole, whatever the case", () => {
		const cases: Partial<RefusalContext>[] = [
			owners,
			{ missing: ["kind", "standfirst", "body", "authorTeam", "price"] },
			{ refusals: [{ locale: "en", reason: "missing-locale" }, ...notApproved("ro")] },
			{ refusals: [{ locale: "ro", reason: "changed-since-approval" }], stage: "in_review" },
			{ refusals: [{ locale: null, reason: "no-locale" }] },
			{ missing: ["reviewer"], approvers: [] },
			{ clinical: false, stage: "changes_requested", refusals: notApproved("ro", "en") },
		];
		for (const c of cases) {
			for (const lang of ["ro", "en"]) {
				expect(toast(publishRefusalMessage(ctx(c), lang)).items).toEqual(
					refusalItems(ctx(c), lang),
				);
			}
		}
	});

	it("never names a field by its code, and never says the save failed", () => {
		const m = ro({
			...owners,
			missing: ["kind", "standfirst", "body", "author", "reviewer"],
		});
		for (const code of ["author", "reviewer", "reviewedAt", "standfirst", "kind"]) {
			expect(m).not.toContain(code);
		}
		expect(m.toLowerCase()).not.toMatch(/salv|eroare|eșuat/);
	});

	it("no field's visible name holds a comma (it would split in the toast)", () => {
		for (const l of Object.values(FIELD_NAMES)) {
			expect(l.ro).not.toContain(",");
			expect(l.en).not.toContain(",");
		}
	});

	it.each([
		["kind", "Tip"],
		["standfirst", "Șapou"],
		["body", "Conținut"],
		["author", "Autor (fila Semnătură)"],
		["authorTeam", "Echipa (fila Semnătură)"],
		["price", "Preț"],
	] as const)("names a missing %s as „%s”", (field: MissingField, label) => {
		expect(ro({ missing: [field] })).toBe(`Nu se poate publica încă: completați câmpul ${label}`);
	});

	it("lists several missing fields, one item each", () => {
		expect(toast(ro({ missing: ["standfirst", "body"] })).items).toEqual([
			"completați câmpul Șapou",
			"completați câmpul Conținut",
		]);
	});

	it("a clinical text not approved: who approves, the step, and who may", () => {
		expect(toast(ro({ refusals: notApproved("en") })).items).toEqual([
			"lipsește aprobarea unui revizor clinic pentru engleză",
			"apăsați „Trimite la revizuire” în panoul Revizuire; un revizor clinic aprobă apoi fiecare limbă și semnează articolul",
			"pot aproba: Ana Pop sau Dan Turcu",
		]);
	});

	it("an editorial text not approved: a publisher approves", () => {
		const m = ro({ clinical: false, refusals: notApproved("ro") });
		expect(m).toContain("lipsește aprobarea unui publicator pentru română");
		expect(m).toContain("un publicator aprobă apoi fiecare limbă");
		expect(m).not.toContain("revizor clinic");
	});

	it("a text changed after approval must be approved again", () => {
		expect(ro({ refusals: [{ locale: "ro", reason: "changed-since-approval" }] })).toContain(
			"textul în română s-a schimbat după aprobare și trebuie aprobat din nou",
		);
	});

	it("a missing language says which, and that its title is the least it needs", () => {
		expect(ro({ refusals: [{ locale: "ro", reason: "missing-locale" }] })).toBe(
			"Nu se poate publica încă: lipsește versiunea în română (cel puțin titlul)",
		);
	});

	it("no language with a title: nothing to publish", () => {
		expect(ro({ refusals: [{ locale: null, reason: "no-locale" }] })).toBe(
			"Nu se poate publica încă: nicio limbă nu are titlu (nu există ce publica)",
		);
	});

	it("an approval that did not sign the article asks for a new one", () => {
		const m = ro({ missing: ["reviewer", "reviewedAt"] });
		expect(m).toContain(
			"aprobarea nu a semnat articolul (revizor și dată) și trebuie cerută din nou",
		);
		expect(m).toContain("pot aproba:");
	});

	it("already in review: it waits for approval, no second submission asked", () => {
		const m = ro({ stage: "in_review", refusals: notApproved("ro") });
		expect(m).toContain("textul este trimis la revizuire și așteaptă aprobarea");
		expect(m).not.toContain("Trimite la revizuire”");
	});

	it("changes requested: correct, then submit again", () => {
		expect(ro({ stage: "changes_requested", refusals: notApproved("ro") })).toContain(
			"revizorul a cerut modificări: corectați textul și trimiteți-l din nou la revizuire",
		);
	});

	it("nobody may approve yet: says who grants the role", () => {
		const m = ro({ approvers: [], refusals: notApproved("ro") });
		expect(m).toContain(
			"nimeni nu are încă dreptul de a aproba pe acest brand: un administrator acordă rolul „Revizor clinic”",
		);
		expect(m).not.toContain("pot aproba");
	});

	it("nobody may approve an editorial text: the role is Publisher", () => {
		expect(ro({ clinical: false, approvers: [], refusals: notApproved("ro") })).toContain(
			"un administrator acordă rolul „Publicator”",
		);
	});

	it("names no approvers when nothing waits for an approval", () => {
		expect(ro({ missing: ["body"] })).not.toContain("aprob");
	});

	it("one approver alone, and a name with diacritics, as written", () => {
		expect(ro({ approvers: ["Ștefan Țăran"], refusals: notApproved("ro") })).toContain(
			"pot aproba: Ștefan Țăran",
		);
	});

	it("reads in English for an English admin", () => {
		expect(en(owners)).toBe(
			"Not published yet: fill in Author (Byline tab), " +
				"a clinical reviewer's approval is missing for Romanian and English, " +
				"press “Submit for review” in the Review panel; a clinical reviewer then approves each language and signs the article, " +
				"may approve: Ana Pop or Dan Turcu",
		);
	});
});

/**
 * Every refusal that remains marks its field: Payload's form reads `errors` (a path each), shows the
 * field in red with a count on its tab, and the editor is taken to the first (go-to-field.ts).
 */
describe("the refused fields, for the form to mark and go to", () => {
	it.each([
		["standfirst", "completați câmpul Șapou"],
		["body", "completați câmpul Conținut"],
		["author", "completați câmpul Autor (fila Semnătură)"],
		["authorTeam", "completați câmpul Echipa (fila Semnătură)"],
		["kind", "completați câmpul Tip"],
		["price", "completați câmpul Preț"],
	] as const)("a missing %s is that field's own path", (field: MissingField, message) => {
		expect(refusalFieldErrors({ missing: [field], refusals: [] }, "ro")).toEqual([
			{ path: field, message },
		]);
	});

	it("a missing language and no language at all point at the title", () => {
		expect(
			refusalFieldErrors(
				{ missing: [], refusals: [{ locale: "ro", reason: "missing-locale" }] },
				"ro",
			),
		).toEqual([
			{
				path: "title",
				message: "lipsește versiunea în română (cel puțin titlul)",
			},
		]);
		expect(
			refusalFieldErrors({ missing: [], refusals: [{ locale: null, reason: "no-locale" }] }, "en"),
		).toEqual([
			{
				path: "title",
				message: "no language has a title (there is nothing to publish)",
			},
		]);
	});

	it("the reviewer's signature and the approvals are no field to fill: none is marked", () => {
		expect(
			refusalFieldErrors(
				{
					missing: ["reviewer", "reviewedAt"],
					refusals: notApproved("ro", "en"),
				},
				"ro",
			),
		).toEqual([]);
	});

	it("several missing fields keep their order, the first is where the editor is taken", () => {
		expect(
			refusalFieldErrors({ missing: ["standfirst", "body"], refusals: [] }, "ro").map(
				(e) => e.path,
			),
		).toEqual(["standfirst", "body"]);
	});
});
