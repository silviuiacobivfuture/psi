import { describe, expect, it } from "vitest";
import { type PeopleStore, profileFor } from "./profile";

/**
 * The People profile an account signs with (author by default, clinical reviewer on approval):
 * the existing one, or one made from the account's own name the first time it is needed.
 */
function store(existing: Record<string, number> = {}) {
	const created: Array<Parameters<PeopleStore["create"]>[0]> = [];
	const s: PeopleStore = {
		async byUser(userId) {
			return existing[userId] ?? null;
		},
		async create(p) {
			created.push(p);
			return 100 + created.length;
		},
	};
	return { s, created };
}

describe("the profile an account signs with", () => {
	it("is the one already linked to the account, and nothing is created", async () => {
		const { s, created } = store({ "9": 1 });
		expect(await profileFor(s, { id: 9, name: "Dan Turcu", email: "dr@psi.ro" })).toBe(1);
		expect(created).toEqual([]);
	});

	it("is made from the account's name, linked to it, once", async () => {
		const { s, created } = store();
		expect(await profileFor(s, { id: 3, name: " Silviu Iacob ", email: "s@psi.ro" })).toBe(101);
		expect(created).toEqual([
			{
				name: "Silviu Iacob",
				user: 3,
				credentials: { ro: "Echipa editorială", en: "Editorial team" },
			},
		]);
	});

	it("takes the e-mail's name when the account has none", async () => {
		const { s, created } = store();
		await profileFor(s, { id: 8, name: null, email: "nicu.pop@psi.ro" });
		expect(created[0]?.name).toBe("nicu.pop");
	});

	it("keeps a name with diacritics as written", async () => {
		const { s, created } = store();
		await profileFor(s, { id: 8, name: "Ștefan Țăran", email: "x@psi.ro" });
		expect(created[0]?.name).toBe("Ștefan Țăran");
	});
});
