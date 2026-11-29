import { describe, expect, it } from "vitest";
import { interimAuthorizer } from "../authz/interim";
import { approversAmong } from "./approvers";

/**
 * Who may approve a text, as the refusal and the review panel name them: directory people holding
 * the approving relation on the text's brand, never its author or the person who submitted it.
 */
const auth = interimAuthorizer(
	[
		"group:platform-admins=cms:admin",
		"dr@psi.ro=cms:clinical_reviewer@psizone",
		"pub@psi.ro=cms:publisher",
		"ed@psi.ro=cms:editor",
	].join(";"),
	() => undefined,
);
const row = (id: number, email: string, extra: Record<string, unknown> = {}) => ({
	id,
	email,
	sub: `s${id}`,
	name: null,
	directoryGroups: [],
	...extra,
});
const USERS = [
	row(1, "ops@psi.ro", { sub: null }),
	row(3, "owner@psi.ro", { name: "Silviu Iacob", directoryGroups: ["platform-admins"] }),
	row(8, "nic@psi.ro", { name: "Nicu", directoryGroups: ["platform-admins"] }),
	row(9, "dr@psi.ro", { name: "Dan Turcu" }),
	row(10, "pub@psi.ro", { name: "  " }),
	row(11, "ed@psi.ro", { name: "Ed" }),
];

describe("who may approve", () => {
	it("a clinical text: the administrators and the clinical reviewer, sorted, by name", async () => {
		expect(await approversAmong(USERS, auth, "clinical_review", "psizone", [])).toEqual([
			"Dan Turcu",
			"Nicu",
			"Silviu Iacob",
		]);
	});

	it("never the author nor the submitter", async () => {
		expect(await approversAmong(USERS, auth, "clinical_review", "psizone", ["3", "9"])).toEqual([
			"Nicu",
		]);
	});

	it("only on the brand the role is held on", async () => {
		expect(await approversAmong(USERS, auth, "clinical_review", "hemisync", [])).toEqual([
			"Nicu",
			"Silviu Iacob",
		]);
	});

	it("an editorial text: publishers, by e-mail when the name is blank", async () => {
		expect(await approversAmong(USERS, auth, "publish", "psizone", ["3", "8"])).toEqual([
			"pub@psi.ro",
		]);
	});

	it("never the local break-glass account, which is no person", async () => {
		const ops = [row(1, "ops@psi.ro", { sub: null, directoryGroups: ["platform-admins"] })];
		expect(await approversAmong(ops, auth, "clinical_review", "psizone", [])).toEqual([]);
	});

	it("nobody, when no account holds the relation", async () => {
		expect(
			await approversAmong([row(11, "ed@psi.ro")], auth, "clinical_review", "psizone", []),
		).toEqual([]);
		expect(await approversAmong([], auth, "clinical_review", "psizone", [])).toEqual([]);
	});

	it("refuses a malformed account row rather than guessing", async () => {
		await expect(approversAmong([{ id: 4 }], auth, "publish", "psizone", [])).rejects.toThrow();
	});
});
