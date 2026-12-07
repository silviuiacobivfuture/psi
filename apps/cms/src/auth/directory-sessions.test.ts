import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import {
	type DirectorySession,
	directorySessionOf,
	endLinkedSessions,
	type LinkedUser,
	type LinkStore,
	linkAtSignIn,
	linkSession,
	readLinks,
	type SessionRow,
	sessionsToEnd,
} from "./directory-sessions";

const KEY = new TextEncoder().encode("a-test-key-of-thirty-two-bytes!!");
const idToken = (claims: Record<string, unknown>): Promise<string> =>
	new SignJWT(claims).setProtectedHeader({ alg: "HS256" }).sign(KEY);

describe("directorySessionOf — the directory session a sign-in came from", () => {
	it("reads sid and sub from the ID token in the code exchange's reply", async () => {
		const raw = { access_token: "at", id_token: await idToken({ sid: "sid-1", sub: "sub-1" }) };
		expect(directorySessionOf(raw)).toEqual({ sid: "sid-1", sub: "sub-1" });
	});
	it.each([
		["no ID token", { access_token: "at" }],
		["an empty ID token", { access_token: "at", id_token: "" }],
		["an ID token that is not a JWT", { access_token: "at", id_token: "not.a.jwt" }],
		["not an object", "reply"],
		["null", null],
	])("%s is no directory session", (_why, raw) => {
		expect(directorySessionOf(raw)).toBeNull();
	});
	it.each([
		["no sid", { sub: "s" }],
		["no sub", { sid: "x" }],
		["an empty sid", { sid: "", sub: "s" }],
		["a sid that is not a string", { sid: 7, sub: "s" }],
	])("an ID token with %s is no directory session", async (_why, claims) => {
		expect(directorySessionOf({ id_token: await idToken(claims) })).toBeNull();
	});
});

const link = (session: string, sid: string, sub = "sub-a"): DirectorySession => ({
	session,
	sid,
	sub,
});

describe("readLinks", () => {
	it("reads stored links", () => {
		expect(readLinks([link("p1", "d1")])).toEqual([link("p1", "d1")]);
	});
	it.each([
		["nothing stored", null],
		["undefined", undefined],
		["not an array", { session: "p1" }],
		["a malformed link", [{ session: "p1", sid: "" }]],
	])("%s reads as no links", (_why, raw) => {
		expect(readLinks(raw)).toEqual([]);
	});
});

describe("linkSession — the links after a sign-in", () => {
	it("the first sign-in is the only link", () => {
		expect(linkSession(null, ["p1"], link("p1", "d1"))).toEqual([link("p1", "d1")]);
	});
	it("keeps the links of CMS sessions that still exist, then adds the new one", () => {
		expect(
			linkSession([link("p1", "d1"), link("p2", "d2")], ["p1", "p2", "p3"], link("p3", "d3")),
		).toEqual([link("p1", "d1"), link("p2", "d2"), link("p3", "d3")]);
	});
	it("drops the links of CMS sessions that ended (signed out, expired)", () => {
		expect(
			linkSession([link("gone", "d0"), link("p1", "d1")], ["p1", "p2"], link("p2", "d2")),
		).toEqual([link("p1", "d1"), link("p2", "d2")]);
	});
	it("a session linked twice keeps only the newest link", () => {
		expect(linkSession([link("p1", "old")], ["p1"], link("p1", "new"))).toEqual([
			link("p1", "new"),
		]);
	});
	it("an unreadable stored value never refuses the sign-in", () => {
		expect(linkSession("garbage", ["p1"], link("p1", "d1"))).toEqual([link("p1", "d1")]);
	});
});

describe("sessionsToEnd — what a back-channel logout ends", () => {
	const links = [link("p1", "d1", "s1"), link("p2", "d2", "s1"), link("p3", "d1", "s1")];
	it("a directory session ends every CMS session opened from it, and no other", () => {
		expect(sessionsToEnd(links, { kind: "sid", sid: "d1" })).toEqual(["p1", "p3"]);
	});
	it("a subject alone ends every CMS session that subject opened from the directory", () => {
		expect(sessionsToEnd(links, { kind: "subject", sub: "s1" })).toEqual(["p1", "p2", "p3"]);
	});
	it.each([
		["an unknown directory session", { kind: "sid", sid: "d9" } as const],
		["an unknown subject", { kind: "subject", sub: "s9" } as const],
	])("%s ends nothing", (_why, req) => {
		expect(sessionsToEnd(links, req)).toEqual([]);
	});
	it("no links, nothing to end", () => {
		expect(sessionsToEnd([], { kind: "sid", sid: "d1" })).toEqual([]);
	});
});

/** The users collection in memory: what each write wrote, field by field. */
function memoryStore(rows: LinkedUser[]): {
	store: LinkStore;
	writes: Array<{
		id: LinkedUser["id"];
		data: { sessions?: SessionRow[]; directorySessions: DirectorySession[] };
	}>;
} {
	const writes: Array<{
		id: LinkedUser["id"];
		data: { sessions?: SessionRow[]; directorySessions: DirectorySession[] };
	}> = [];
	return {
		writes,
		store: {
			linked: async () => rows,
			write: async (id, data) => {
				writes.push({ id, data });
			},
		},
	};
}

const session = (id: string): SessionRow => ({
	id,
	createdAt: "2026-12-01T00:00:00Z",
	expiresAt: "2027-12-01T00:00:00Z",
});

describe("endLinkedSessions — a back-channel logout against the people", () => {
	const ana: LinkedUser = {
		id: 1,
		email: "ana@psizone.ro",
		sessions: [session("p1"), session("p2")],
		directorySessions: [link("p1", "d1", "s-ana"), link("p2", "d2", "s-ana")],
	};
	const ion: LinkedUser = {
		id: 2,
		email: "ion@psizone.ro",
		sessions: [session("q1")],
		directorySessions: [link("q1", "e1", "s-ion")],
	};

	it("removes the CMS session opened from that directory session, and its link; the person's other device stays signed in", async () => {
		const { store, writes } = memoryStore([ana, ion]);
		expect(await endLinkedSessions(store, { kind: "sid", sid: "d1" })).toEqual(["ana@psizone.ro"]);
		expect(writes).toEqual([
			{
				id: 1,
				data: { sessions: [session("p2")], directorySessions: [link("p2", "d2", "s-ana")] },
			},
		]);
	});
	it("a subject alone signs that person out of every directory-opened CMS session, nobody else", async () => {
		const { store, writes } = memoryStore([ana, ion]);
		expect(await endLinkedSessions(store, { kind: "subject", sub: "s-ana" })).toEqual([
			"ana@psizone.ro",
		]);
		expect(writes).toEqual([{ id: 1, data: { sessions: [], directorySessions: [] } }]);
	});
	it("an unknown directory session writes nothing anywhere", async () => {
		const { store, writes } = memoryStore([ana, ion]);
		expect(await endLinkedSessions(store, { kind: "sid", sid: "zz" })).toEqual([]);
		expect(writes).toEqual([]);
	});
	it("nobody linked, nothing written", async () => {
		const { store, writes } = memoryStore([]);
		expect(await endLinkedSessions(store, { kind: "sid", sid: "d1" })).toEqual([]);
		expect(writes).toEqual([]);
	});
	it("a link whose CMS session already ended still clears the link, and no session is invented", async () => {
		const stale: LinkedUser = { ...ana, sessions: [session("p2")] };
		const { store, writes } = memoryStore([stale]);
		await endLinkedSessions(store, { kind: "sid", sid: "d1" });
		expect(writes).toEqual([
			{
				id: 1,
				data: { sessions: [session("p2")], directorySessions: [link("p2", "d2", "s-ana")] },
			},
		]);
	});
});

describe("linkAtSignIn — remembering the directory session at sign-in", () => {
	const user = {
		id: 1,
		_sid: "p3",
		sessions: [session("p1"), session("p3")],
		directorySessions: [link("p1", "d1", "s-ana"), link("gone", "d0", "s-ana")],
	};
	it("writes the links (only that field): the live ones, then the new one", async () => {
		const { store, writes } = memoryStore([]);
		expect(await linkAtSignIn(store, user, { sid: "d3", sub: "s-ana" })).toBe(true);
		expect(writes).toEqual([
			{
				id: 1,
				data: { directorySessions: [link("p1", "d1", "s-ana"), link("p3", "d3", "s-ana")] },
			},
		]);
	});
	it.each([
		["a break-glass sign-in (no directory session)", user, undefined],
		["a directory session the ID token did not carry", user, null],
		["a directory session without sub", user, { sid: "d3" }],
		["a person without a CMS session id", { ...user, _sid: undefined }, { sid: "d3", sub: "s" }],
		["no person", null, { sid: "d3", sub: "s" }],
	])("%s links nothing and writes nothing", async (_why, who, directory) => {
		const { store, writes } = memoryStore([]);
		expect(await linkAtSignIn(store, who, directory)).toBe(false);
		expect(writes).toEqual([]);
	});
});
