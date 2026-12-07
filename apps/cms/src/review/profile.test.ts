import { describe, expect, it } from "vitest";
import { bylineFor, type PeopleStore, type ProfileAccount, profileFor } from "./profile";

/**
 * The People profile an account signs with (author by default, clinical reviewer on approval):
 * the existing one, or one made from the account's own name the first time it is needed.
 */
function store(
	existing: Record<string, number> = {},
	accounts: Record<string, ProfileAccount> = {},
) {
	const created: Array<Parameters<PeopleStore["create"]>[0]> = [];
	const s: PeopleStore = {
		async account(userId) {
			return accounts[userId] ?? null;
		},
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

/**
 * The author a published health article gets when its Author is empty (owner, 1 Dec 2026): the
 * writer's profile, else the publisher's; made the first time it is needed, never twice.
 */
describe("the byline of a text published without an author", () => {
	const daniela = { id: 9, name: "Daniela Turcu", email: "d@psi.ro" };
	const silviu = { id: 3, name: "Silviu Iacob", email: "s@psi.ro" };

	it("is the writer's existing profile, even when someone else publishes", async () => {
		const { s, created } = store({ "9": 1, "3": 5 }, { "9": daniela });
		expect(await bylineFor(s, "9", silviu)).toBe(1);
		expect(created).toEqual([]);
	});

	it("is made for the writer when they have none yet", async () => {
		const { s, created } = store({ "3": 5 }, { "9": daniela });
		expect(await bylineFor(s, "9", silviu)).toBe(101);
		expect(created.map((c) => [c.name, c.user])).toEqual([["Daniela Turcu", 9]]);
	});

	it("is the publisher's when nobody is recorded as the writer (an imported article)", async () => {
		const { s, created } = store({ "3": 5 });
		expect(await bylineFor(s, null, silviu)).toBe(5);
		expect(created).toEqual([]);
	});

	it("is the publisher's when the writer's account no longer exists", async () => {
		const { s } = store({ "3": 5 });
		expect(await bylineFor(s, "42", silviu)).toBe(5);
	});

	it("is nobody when neither the writer nor the publisher is known: nothing is made", async () => {
		const { s, created } = store();
		expect(await bylineFor(s, null, null)).toBeNull();
		expect(created).toEqual([]);
	});
});
