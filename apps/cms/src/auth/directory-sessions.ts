import { decodeJwt } from "jose";
import type { Payload } from "payload";
import { z } from "zod";

/**
 * Which directory (Authentik) session each CMS session was opened from, so that the directory's
 * back-channel logout (auth/backchannel.ts) ends exactly those CMS sessions: a person who signs out
 * of any estate app, or whose directory session is ended, is signed out of the CMS in that browser
 * too, and only there. Their other devices keep their own sessions (owner, 16 Nov: never signed
 * out on their own; a sign-out is immediate).
 *
 * Kept on the person, hidden and never returned (`directorySessions`): `session` is the CMS's own
 * session id (Payload's `sid`), `sid` the directory's hashed session key from the ID token, `sub`
 * the person's directory subject.
 */
export const DirectorySession = z.object({
	session: z.string().min(1),
	sid: z.string().min(1),
	sub: z.string().min(1),
});
export type DirectorySession = z.infer<typeof DirectorySession>;

/** Where the sign-in carries the directory session from the code exchange to `afterLogin`. */
export const DIRECTORY_SESSION = "psiDirectorySession";

const Reply = z.object({ id_token: z.string().min(1) });
const IdClaims = z.object({ sid: z.string().min(1), sub: z.string().min(1) });

/**
 * The directory session a sign-in came from: `sid` and `sub` of the ID token in the code
 * exchange's reply, or null when it carries none. The signature is not checked here: the reply
 * came straight from the token endpoint over TLS, to a request authenticated with the client's own
 * secret (OpenID Connect Core 3.1.3.7, 6), and only links a session this sign-in opens anyway.
 */
export function directorySessionOf(raw: unknown): { sid: string; sub: string } | null {
	const reply = Reply.safeParse(raw);
	if (!reply.success) return null;
	let claims: unknown;
	try {
		claims = decodeJwt(reply.data.id_token);
	} catch {
		return null;
	}
	const parsed = IdClaims.safeParse(claims);
	return parsed.success ? parsed.data : null;
}

/** The links as stored; anything unreadable counts as none (never a reason to refuse a sign-in). */
export function readLinks(raw: unknown): DirectorySession[] {
	const parsed = z.array(DirectorySession).safeParse(raw ?? []);
	return parsed.success ? parsed.data : [];
}

/** The links after a sign-in: those whose CMS session still exists, then the new one. */
export function linkSession(
	existing: unknown,
	liveSessions: readonly string[],
	link: DirectorySession,
): DirectorySession[] {
	const kept = readLinks(existing).filter(
		(l) => liveSessions.includes(l.session) && l.session !== link.session,
	);
	return [...kept, link];
}

/** What a verified back-channel logout names: one directory session, or every one of a subject. */
export type LogoutRequest = { kind: "sid"; sid: string } | { kind: "subject"; sub: string };

/** The CMS sessions a back-channel logout ends, from one person's links. */
export function sessionsToEnd(links: readonly DirectorySession[], req: LogoutRequest): string[] {
	switch (req.kind) {
		case "sid":
			return links.filter((l) => l.sid === req.sid).map((l) => l.session);
		case "subject":
			return links.filter((l) => l.sub === req.sub).map((l) => l.session);
		default: {
			const never: never = req;
			throw new Error(`unknown logout request ${JSON.stringify(never)}`);
		}
	}
}

const SessionRow = z.object({ id: z.string() }).passthrough();
export type SessionRow = z.infer<typeof SessionRow>;
const LinkedUser = z.object({
	id: z.union([z.number(), z.string()]),
	email: z.string(),
	sessions: z.array(SessionRow).nullish(),
	directorySessions: z.unknown(),
});
export type LinkedUser = z.infer<typeof LinkedUser>;
const SignedInUser = z.object({
	id: z.union([z.number(), z.string()]),
	_sid: z.string().min(1),
	sessions: z.array(SessionRow).nullish(),
	directorySessions: z.unknown(),
});

/** Where the people, their sessions and the links are kept (the users collection; payloadLinks below). */
export type LinkStore = {
	/** Everybody with at least one link. */
	linked(): Promise<LinkedUser[]>;
	/** Writes the fields given, and only those. */
	write(
		id: LinkedUser["id"],
		data: { sessions?: SessionRow[]; directorySessions: DirectorySession[] },
	): Promise<void>;
};

/** At sign-in through the directory (`afterLogin`): remember which directory session opened it. */
export async function linkAtSignIn(
	store: LinkStore,
	user: unknown,
	directory: unknown,
): Promise<boolean> {
	const from = z.object({ sid: z.string().min(1), sub: z.string().min(1) }).safeParse(directory);
	const who = SignedInUser.safeParse(user);
	// A break-glass sign-in with the local password has no directory session: nothing to link.
	if (!from.success || !who.success) return false;
	const live = (who.data.sessions ?? []).map((s) => s.id);
	await store.write(who.data.id, {
		directorySessions: linkSession(who.data.directorySessions, live, {
			session: who.data._sid,
			...from.data,
		}),
	});
	return true;
}

/** Ends the CMS sessions a back-channel logout names; answers the people signed out. */
export async function endLinkedSessions(store: LinkStore, req: LogoutRequest): Promise<string[]> {
	const ended: string[] = [];
	for (const row of await store.linked()) {
		const links = readLinks(row.directorySessions);
		const end = sessionsToEnd(links, req);
		if (end.length === 0) continue;
		await store.write(row.id, {
			sessions: (row.sessions ?? []).filter((s) => !end.includes(s.id)),
			directorySessions: links.filter((l) => !end.includes(l.session)),
		});
		ended.push(row.email);
	}
	return ended;
}

/** The users collection as the links need it. */
export function payloadLinks(payload: Payload): LinkStore {
	return {
		async linked() {
			const found = await payload.find({
				collection: "users",
				where: { directorySessions: { exists: true } },
				showHiddenFields: true,
				pagination: false,
				depth: 0,
				overrideAccess: true,
			});
			return found.docs.map((doc) => LinkedUser.parse(doc));
		},
		async write(id, data) {
			await payload.db.updateOne({ collection: "users", id, data, returning: false });
		},
	};
}
