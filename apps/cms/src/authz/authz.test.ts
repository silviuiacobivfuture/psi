import { describe, expect, it } from "vitest";
import { brandWhere } from "./access";
import { withBreakGlass, withoutRetired } from "./index";
import { interimAuthorizer, parseAssignments } from "./interim";
import { ROLES } from "./manifest";
import { openFgaAuthorizer } from "./openfga";
import { BRANDS, type Subject } from "./types";

const person = (email: string, groups: string[] = [], sub: string | null = "s1"): Subject => ({
	userId: "1",
	sub,
	email,
	groups,
});

describe("the manifest's roles", () => {
	it("are the editorial roles, the reader, the AI administrator and the control plane's", () => {
		expect([...ROLES.keys()].sort()).toEqual([
			"cms:admin",
			"cms:ai_admin",
			"cms:ai_operator",
			"cms:calendar_manager",
			"cms:calendar_viewer",
			"cms:clinical_reviewer",
			"cms:editor",
			"cms:notifications_admin",
			"cms:privacy_officer",
			"cms:publisher",
			"cms:reader",
			"cms:site_manager",
		]);
	});
	it("give the administrator every relation, and every control-plane role read access", () => {
		expect(ROLES.get("cms:admin")?.size).toBe(13);
		for (const k of ["ai_operator", "calendar_viewer", "privacy_officer", "notifications_admin"]) {
			expect(ROLES.get(`cms:${k}`)?.has("read")).toBe(true);
		}
		expect(ROLES.get("cms:calendar_viewer")?.has("calendar_manager")).toBe(false);
		expect(ROLES.get("cms:editor")?.has("privacy_officer")).toBe(false);
	});
	it("never let an editor publish or review", () => {
		const editor = ROLES.get("cms:editor");
		expect(editor?.has("publish")).toBe(false);
		expect(editor?.has("clinical_review")).toBe(false);
		expect(ROLES.get("cms:clinical_reviewer")?.has("write")).toBe(false);
	});
	it("let the clinical reviewer and the administrator approve a health text", async () => {
		expect(ROLES.get("cms:clinical_reviewer")?.has("clinical_review")).toBe(true);
		expect(ROLES.get("cms:admin")?.has("clinical_review")).toBe(true);
		// psi's assignment shape (owner, 29 Nov 2026: every psi account is a full administrator).
		const a = interimAuthorizer("group:platform-admins=cms:admin", () => undefined);
		expect(await a.brands(person("x@psi.ro", ["platform-admins"]), "clinical_review")).toEqual([
			...BRANDS,
		]);
		expect(await a.brands(person("x@psi.ro"), "clinical_review")).toEqual([]);
	});
});

describe("interim authorizer", () => {
	const a = interimAuthorizer(
		"ana@psizone.ro=cms:editor@eqsync;dr@psizone.ro=cms:clinical_reviewer;group:app-cms-ai-admin=cms:ai_admin@blog",
	);
	it("scopes a brand-bound role to its brand: an EQ-SYNC editor never reads Psizone", async () => {
		expect(await a.brands(person("Ana@Psizone.ro"), "read")).toEqual(["eqsync"]);
		expect(await a.brands(person("ana@psizone.ro"), "publish")).toEqual([]);
	});
	it("grants a platform role on every brand", async () => {
		expect(await a.brands(person("dr@psizone.ro"), "clinical_review")).toEqual([
			"psizone",
			"eqsync",
			"hemisync",
			"blog",
		]);
	});
	it("binds directory groups, mirrored at sign-in", async () => {
		expect(await a.brands(person("x@psizone.ro", ["app-cms-ai-admin"]), "ai_admin")).toEqual([
			"blog",
		]);
		expect(await a.brands(person("x@psizone.ro"), "ai_admin")).toEqual([]);
	});
	it("grants nothing to anyone unlisted", async () => {
		expect(await a.brands(person("nobody@psizone.ro"), "read")).toEqual([]);
	});
	it.each([
		["an unknown role", "a@b.ro=cms:owner"],
		["an unknown brand", "a@b.ro=cms:editor@acme"],
		["no e-mail", "ana=cms:editor"],
		["no role", "a@b.ro"],
	])("skips and reports %s, never throwing", (_why, raw) => {
		const { assignments, problems } = parseAssignments(raw);
		expect(problems[0]).toContain("CMS_ROLE_ASSIGNMENTS");
		expect([...assignments.values()].every((g) => g.size === 0)).toBe(true);
	});
	it("keeps the good entries beside a bad one", async () => {
		const seen: string[] = [];
		const b = interimAuthorizer("a@b.ro=cms:owner;c@d.ro=cms:editor@eqsync+cms:owner", (m) =>
			seen.push(m),
		);
		expect(seen).toHaveLength(2);
		expect(await b.brands(person("c@d.ro"), "write")).toEqual(["eqsync"]);
		expect(await b.brands(person("a@b.ro"), "read")).toEqual([]);
	});
});

describe("OpenFGA authorizer", () => {
	it("asks list-objects for user:<sub> and keeps the known brands", async () => {
		const asked: unknown[] = [];
		const fake: typeof fetch = async (url, init) => {
			expect(String(url)).toBe("http://fga.test/stores/st/list-objects");
			expect(new Headers(init?.headers).get("authorization")).toBe("Bearer tok");
			asked.push(JSON.parse(String(init?.body)));
			return Response.json({ objects: ["cms_brand:eqsync", "cms_brand:acme", "other:psizone"] });
		};
		const a = openFgaAuthorizer({
			apiUrl: "http://fga.test",
			storeId: "st",
			token: "tok",
			fetch: fake,
		});
		expect(await a.brands(person("a@b.ro"), "write")).toEqual(["eqsync"]);
		expect(asked).toEqual([{ type: "cms_brand", relation: "write", user: "user:s1" }]);
	});
	it("fails closed: an error or an unknown answer grants nothing", async () => {
		const errors: string[] = [];
		const down: typeof fetch = async () => new Response("no", { status: 503 });
		const a = openFgaAuthorizer({
			apiUrl: "http://fga.test",
			storeId: "st",
			token: "t",
			fetch: down,
			onError: (m) => errors.push(m),
		});
		expect(await a.brands(person("a@b.ro"), "read")).toEqual([]);
		expect(errors[0]).toContain("503");
	});
	it("knows nobody without a directory subject (break-glass)", async () => {
		const never: typeof fetch = async () => {
			throw new Error("must not be called");
		};
		const a = openFgaAuthorizer({ apiUrl: "http://f", storeId: "s", token: "t", fetch: never });
		expect(await a.brands(person("b@b.ro", [], null), "read")).toEqual([]);
	});
});

describe("break-glass", () => {
	const none = withBreakGlass(interimAuthorizer(""), "Break@Psizone.ro");
	it("lets the local break-glass account in with no bindings at all", async () => {
		expect(await none.brands(person("break@psizone.ro", [], null), "admin")).toHaveLength(4);
	});
	it("does not extend to a directory account with the same e-mail", async () => {
		expect(await none.brands(person("break@psizone.ro", [], "sub-1"), "admin")).toEqual([]);
	});
});

describe("a retired site", () => {
	const inner = withBreakGlass(
		interimAuthorizer("a@b.ro=cms:admin;e@b.ro=cms:editor@eqsync"),
		"Break@Psizone.ro",
	);
	const hidden = withoutRetired(inner);

	it("is granted to nobody, the break-glass account included, on any relation", async () => {
		expect(await inner.brands(person("a@b.ro", [], "s"), "read")).toContain("eqsync");
		for (const who of [person("a@b.ro", [], "s"), person("break@psizone.ro", [], null)]) {
			expect(await hidden.brands(who, "admin")).toEqual(["psizone", "hemisync", "blog"]);
			expect(await hidden.brands(who, "read")).not.toContain("eqsync");
		}
		expect(await hidden.brands(person("e@b.ro", [], "s"), "write")).toEqual([]);
	});

	it("leaves the other brands exactly as the adapter answers", async () => {
		const who = person("a@b.ro", [], "s");
		expect(await hidden.brands(who, "read")).toEqual(
			(await inner.brands(who, "read")).filter((b) => b !== "eqsync"),
		);
	});
});

describe("brandWhere: the access filter on a collection's own brand values", () => {
	const ARTICLE_VALUES = ["psizone", "eqsync", "hemisync"] as const;

	it("names only values the field can hold (blog is not an article brand)", () => {
		expect(brandWhere(["psizone", "hemisync", "blog"], ARTICLE_VALUES)).toEqual({
			brand: { in: ["psizone", "hemisync"] },
		});
	});

	it("filters nothing only when every value of the field is held", () => {
		expect(brandWhere(["psizone", "eqsync", "hemisync", "blog"], ARTICLE_VALUES)).toBe(true);
	});

	it("keeps a retired brand's rows out when it is not held", () => {
		expect(brandWhere(["psizone", "hemisync"], ARTICLE_VALUES)).toEqual({
			brand: { in: ["psizone", "hemisync"] },
		});
	});

	it("refuses when no held brand is a value of the field", () => {
		expect(brandWhere(["blog"], ARTICLE_VALUES)).toBe(false);
		expect(brandWhere([], ARTICLE_VALUES)).toBe(false);
	});

	it("filters versions on version.brand", () => {
		expect(brandWhere(["psizone"], ARTICLE_VALUES, "version.brand")).toEqual({
			"version.brand": { in: ["psizone"] },
		});
	});
});
