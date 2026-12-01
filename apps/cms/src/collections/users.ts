import type { CollectionConfig } from "payload";
import { backchannelEndpoint, directoryKeys } from "../auth/backchannel";
import { DIRECTORY_SESSION, linkAtSignIn, payloadLinks } from "../auth/directory-sessions";
import { sessionSeconds } from "../auth/session-lifetime";
import { signOutEndpoint } from "../auth/sign-out";
import { adminAnywhere, mayEnterAdmin, serverOnly, usersRead } from "../authz/access";

/**
 * The people who use the CMS: signed in through the directory (a local password is break-glass),
 * plus one service user per site holding a read-only API key. No role and no permission field:
 * the estate's authorization decides. Only an `admin` may create, change or remove a row (the
 * upstream rule let any signed-in person create a password account).
 *
 * A sign-in lasts the estate's SESSION_LIFETIME after its last use (`sessionLifetime`, from
 * auth/session-lifetime.ts: "never" = the 400 days a browser keeps a cookie, renewed at every use
 * by components/SessionKeeper.tsx). It ends when the person signs out — here, which ends the
 * directory's session too (auth/sign-out.ts), or anywhere else in the estate, which the directory
 * tells the CMS over the back-channel (auth/backchannel.ts) — or when the directory disables them
 * (auth/directory-check.ts, through the hidden `directoryToken`).
 */
export function usersCollection(
	sessionLifetime: number,
	directory: { issuer: string; clientId: string },
): CollectionConfig {
	return {
		slug: "users",
		labels: {
			singular: { ro: "Utilizator", en: "User" },
			plural: { ro: "Utilizatori", en: "Users" },
		},
		auth: {
			useSessions: true,
			useAPIKey: true,
			tokenExpiration: sessionLifetime,
		},
		endpoints: [
			signOutEndpoint(directory.issuer),
			backchannelEndpoint({
				issuer: directory.issuer,
				clientId: directory.clientId,
				keys: directoryKeys(directory.issuer),
			}),
		],
		hooks: {
			afterLogin: [
				async ({ req, user }) => {
					await linkAtSignIn(payloadLinks(req.payload), user, req.context[DIRECTORY_SESSION]);
				},
			],
		},
		admin: {
			useAsTitle: "email",
			defaultColumns: ["email", "name", "directoryGroups"],
		},
		access: {
			admin: ({ req }) => mayEnterAdmin(req),
			read: usersRead,
			create: adminAnywhere,
			update: adminAnywhere,
			delete: adminAnywhere,
		},
		fields: [
			{ name: "name", type: "text", label: { ro: "Nume", en: "Name" } },
			{
				name: "directoryGroups",
				type: "text",
				hasMany: true,
				label: { ro: "Grupuri în director", en: "Directory groups" },
				access: serverOnly,
				admin: {
					readOnly: true,
					description: {
						ro: "Copiate din Authentik la fiecare intrare; nu se editează aici.",
						en: "Copied from Authentik at every sign-in; never edited here.",
					},
				},
			},
			{
				// The directory's refresh token from this person's last sign-in (offline_access). Never
				// shown, never returned by the API, never spent: only introspected, to learn that the
				// directory disabled the person (auth/directory-check.ts).
				name: "directoryToken",
				type: "text",
				hidden: true,
				access: { ...serverOnly, read: (): boolean => false },
			},
			{
				// Which directory session opened each CMS session (auth/directory-sessions.ts), so the
				// directory's back-channel logout ends exactly those. Never shown, never returned.
				name: "directorySessions",
				type: "json",
				hidden: true,
				access: { ...serverOnly, read: (): boolean => false },
			},
		],
	};
}

/** The collection with the default lifetime ("never"), for code that needs only its shape. */
export const Users: CollectionConfig = usersCollection(sessionSeconds(undefined), {
	issuer: "https://directory.invalid/application/o/cms/",
	clientId: "shape-only",
});
