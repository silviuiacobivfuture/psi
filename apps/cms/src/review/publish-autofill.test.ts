import type { PayloadRequest } from "payload";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { articleReview } from "../collections/articles";
import { reviewGate } from "./gate";

/**
 * "Publică pe site" on a draft with an empty Author (owner's screenshot, 1 Dec 2026: "completați
 * câmpul Autor (fila Semnătură)"). The review gate itself, as Payload runs it on the publish
 * request, over an in-memory Local API holding the stored draft, the accounts and the People:
 * publishing fills what the CMS can know and goes through; what it cannot fill is refused with
 * the field marked; and nothing is written beyond the filled fields and, once, the byline's
 * profile.
 */

beforeAll(() => {
	vi.stubEnv("PAYLOAD_SECRET", "x".repeat(32));
	vi.stubEnv("DATABASE_URI", "postgresql://u:p@db:5432/cms");
	vi.stubEnv("SERVER_URL", "https://cms.psi.test");
	vi.stubEnv("OIDC_ISSUER", "https://auth.psi.test/application/o/cms/");
	vi.stubEnv("OIDC_CLIENT_ID", "c");
	vi.stubEnv("OIDC_CLIENT_SECRET", "d");
	vi.stubEnv("BREAKGLASS_EMAIL", "ops@psi.test");
	vi.stubEnv("BREAKGLASS_PASSWORD", "y".repeat(16));
	vi.stubEnv("AUTHZ_ADAPTER", "interim");
	vi.stubEnv("CMS_ROLE_ASSIGNMENTS", "silviu@psi.test=cms:admin;ed@psi.test=cms:editor@psizone");
});

type Doc = Record<string, unknown>;

/** The stored draft (Payload's `locale: "all"` read): an imported health article, no author. */
const storedDraft = (patch: Doc = {}): Doc => ({
	id: 414,
	brand: "psizone",
	kind: "health",
	topic: "logopedie",
	slug: "semne-de-dislexie-la-copil",
	title: {
		ro: "Semne de dislexie la copil",
		en: "Signs of dyslexia in a child",
	},
	standfirst: {
		ro: "La grădiniță: rime greu de prins.",
		en: "At nursery: rhymes hard to catch.",
	},
	body: [
		{
			id: "b1",
			blockType: "p",
			text: { ro: "Primul paragraf.", en: "First paragraph." },
		},
	],
	sources: [],
	author: null,
	authorUser: null,
	reviewer: null,
	workflow: { stage: "draft" },
	review: { ro: { state: "pending" }, en: { state: "pending" } },
	_status: "draft",
	...patch,
});

/** What the edit form sends on Publish: the Romanian document, `_status: "published"`. */
const publishData = (patch: Doc = {}): Doc => ({
	brand: "psizone",
	kind: "health",
	topic: "logopedie",
	slug: "semne-de-dislexie-la-copil",
	title: "Semne de dislexie la copil",
	standfirst: "La grădiniță: rime greu de prins.",
	body: [{ id: "b1", blockType: "p", text: "Primul paragraf." }],
	sources: [],
	author: null,
	_status: "published",
	...patch,
});

interface World {
	people: Array<{ id: number; name: string; user: number; credentials: Doc }>;
	writes: Array<{ op: string; collection: string; data: unknown }>;
}

function request(opts: {
	stored: Doc;
	user?: Doc | null;
	accounts?: Record<string, Doc>;
	people?: World["people"];
}): { req: PayloadRequest; world: World } {
	const world: World = { people: [...(opts.people ?? [])], writes: [] };
	const accounts = opts.accounts ?? {};
	const payload = {
		async findByID(a: { collection: string; id: string | number }) {
			if (a.collection === "articles") return opts.stored;
			if (a.collection === "users") return accounts[String(a.id)] ?? null;
			throw new Error(`unexpected findByID ${a.collection}`);
		},
		async count() {
			return { totalDocs: 0 };
		},
		async find(a: { collection: string; where: { user?: { equals: string } } }) {
			if (a.collection === "people") {
				const u = a.where.user?.equals;
				return { docs: world.people.filter((p) => String(p.user) === u) };
			}
			return { docs: [] };
		},
		async create(a: { collection: string; data: Doc }) {
			world.writes.push({
				op: "create",
				collection: a.collection,
				data: a.data,
			});
			const id = 100 + world.people.length;
			world.people.push({
				id,
				name: String(a.data.name),
				user: Number(a.data.user),
				credentials: { ro: a.data.credentials },
			});
			return { id };
		},
		async update(a: { collection: string; data: Doc }) {
			world.writes.push({
				op: "update",
				collection: a.collection,
				data: a.data,
			});
			return {};
		},
	};
	const req = {
		payload,
		user:
			opts.user === undefined
				? {
						id: 3,
						email: "silviu@psi.test",
						sub: "s-3",
						name: "Silviu Iacob",
						collection: "users",
					}
				: opts.user,
		locale: "ro",
		fallbackLocale: null,
		i18n: { language: "ro" },
		t: (k: string) => k,
		context: {},
		query: {},
	};
	// The gate reads only these parts of the request; the rest of PayloadRequest is never touched.
	return { req: req as unknown as PayloadRequest, world };
}

function publish(opts: Parameters<typeof request>[0], data: Doc = publishData()) {
	const { req, world } = request(opts);
	const run = reviewGate(articleReview);
	const call = run({
		collection: {} as never,
		context: {},
		data,
		originalDoc: { id: 414, _status: "draft" },
		operation: "update",
		req,
	});
	return { call, world };
}

describe("publishing a health article whose Author is empty", () => {
	it("the owner's case: publishes, signed with the publisher's existing profile; nothing else written", async () => {
		const { call, world } = publish({
			stored: storedDraft(),
			people: [{ id: 5, name: "Silviu Iacob", user: 3, credentials: {} }],
		});
		const out = await call;
		expect(out.author).toBe(5);
		expect(out._status).toBe("published");
		expect(typeof out.publishedAt).toBe("string");
		// Only the author and the publication date are added to what the form sent.
		const added = Object.keys(out).filter((k) => !(k in publishData()));
		expect(added.sort()).toEqual(["publishedAt"]);
		expect(world.writes).toEqual([]);
	});

	it("signs with the writer's profile, not the publisher's, when the article records its writer", async () => {
		const { call, world } = publish({
			stored: storedDraft({ authorUser: 9 }),
			accounts: {
				"9": { id: 9, email: "daniela@psi.test", name: "Daniela Turcu" },
			},
			people: [
				{ id: 1, name: "Daniela Turcu", user: 9, credentials: {} },
				{ id: 5, name: "Silviu Iacob", user: 3, credentials: {} },
			],
		});
		expect((await call).author).toBe(1);
		expect(world.writes).toEqual([]);
	});

	it("makes the publisher's profile the first time, once, from the account's name", async () => {
		const { call, world } = publish({ stored: storedDraft() });
		expect((await call).author).toBe(100);
		expect(world.writes.map((w) => [w.op, w.collection])).toEqual([
			["create", "people"],
			["update", "people"],
		]);
		expect(world.people).toEqual([
			{
				id: 100,
				name: "Silviu Iacob",
				user: 3,
				credentials: { ro: "Echipa editorială" },
			},
		]);
	});

	it("keeps an author that is chosen", async () => {
		const { call } = publish(
			{
				stored: storedDraft({ author: 1 }),
				people: [{ id: 5, name: "S", user: 3, credentials: {} }],
			},
			publishData({ author: 1 }),
		);
		expect((await call).author).toBe(1);
	});

	it("publishes without sources and without an English text", async () => {
		const { call } = publish({
			stored: storedDraft({
				title: { ro: "Doar în română" },
				standfirst: { ro: "Scurt." },
				sources: [],
			}),
			people: [{ id: 5, name: "S", user: 3, credentials: {} }],
		});
		expect((await call)._status).toBe("published");
	});

	it("fills an empty standfirst from the first paragraph", async () => {
		const { call } = publish(
			{
				stored: storedDraft(),
				people: [{ id: 5, name: "S", user: 3, credentials: {} }],
			},
			publishData({ standfirst: "" }),
		);
		expect((await call).standfirst).toBe("Primul paragraf.");
	});

	it("signs an editorial article with the editors and never with a person", async () => {
		const { call, world } = publish(
			{ stored: storedDraft({ kind: "editorial" }) },
			publishData({ kind: "editorial", authorTeam: null }),
		);
		const out = await call;
		expect(out.authorTeam).toBe("Redacția");
		expect(out.author).toBeNull();
		expect(world.writes).toEqual([]);
	});
});

describe("what is still refused takes the editor to the field, and writes nothing", () => {
	it("an empty body: refused, the standfirst and the body marked, nothing written", async () => {
		const { call, world } = publish(
			{
				stored: storedDraft({ body: [] }),
				people: [{ id: 5, name: "S", user: 3, credentials: {} }],
			},
			publishData({ body: [], standfirst: "" }),
		);
		await expect(call).rejects.toMatchObject({
			status: 400,
			data: {
				errors: [
					{ path: "standfirst", message: "completați câmpul Șapou" },
					{ path: "body", message: "completați câmpul Conținut" },
				],
			},
		});
		expect(world.writes).toEqual([]);
	});

	it("no Romanian text: refused, the title marked", async () => {
		const { call } = publish(
			{
				stored: storedDraft({ title: { en: "Signs" } }),
				people: [{ id: 5, name: "S", user: 3, credentials: {} }],
			},
			publishData({ title: "" }),
		);
		await expect(call).rejects.toMatchObject({
			status: 400,
			data: { errors: [{ path: "title" }] },
		});
	});

	it("an editor without publish is refused before anything is filled or made", async () => {
		const { call, world } = publish({
			stored: storedDraft(),
			user: {
				id: 7,
				email: "ed@psi.test",
				sub: "s-7",
				name: "Ed",
				collection: "users",
			},
		});
		await expect(call).rejects.toThrow();
		expect(world.writes).toEqual([]);
		expect(world.people).toEqual([]);
	});

	it("a draft save is never refused and never filled", async () => {
		const { req, world } = request({ stored: storedDraft() });
		req.query = { draft: "true" };
		const out = await reviewGate(articleReview)({
			collection: {} as never,
			context: {},
			data: publishData({ _status: "draft", body: [] }),
			originalDoc: { id: 414 },
			operation: "update",
			req,
		});
		expect(out.author).toBeNull();
		expect(world.writes).toEqual([]);
	});
});
