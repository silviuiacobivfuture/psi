import type { PayloadRequest } from "payload";
import { z } from "zod";
import { L, type Label } from "../labels";
import { keepingLocale } from "./locale-safe";

/** Where People profiles are read and made (Payload's `people` collection in the CMS). */
export interface PeopleStore {
	/** The profile linked to this CMS account, or null. */
	byUser(userId: string): Promise<string | number | null>;
	/** A CMS account's name and e-mail, or null when there is no such account. */
	account(userId: string): Promise<ProfileAccount | null>;
	/** Makes a profile linked to `user`, with its credentials in both languages. */
	create(p: { name: string; user: number; credentials: Label }): Promise<string | number>;
}

export interface ProfileAccount {
	id: string | number;
	name?: string | null;
	email: string;
}

/**
 * The People profile an account signs with: the article's author by default, its clinical
 * reviewer on approval. The one linked to the account, or — the first time it is needed — one made
 * from the account's own name, credited to the editorial team (credentials are edited in People).
 */
export async function profileFor(
	store: PeopleStore,
	account: ProfileAccount,
): Promise<string | number> {
	const existing = await store.byUser(String(account.id));
	if (existing !== null) return existing;
	const name = account.name?.trim() ?? "";
	return store.create({
		name: name === "" ? (account.email.split("@")[0] ?? account.email) : name,
		user: Number(account.id),
		credentials: L.teamCredentials,
	});
}

/**
 * The profile a published text is signed with when its author is empty: the writer's (the account
 * that created it), else the person publishing it; null when neither is known (a server-side write
 * with nobody signed in).
 */
export async function bylineFor(
	store: PeopleStore,
	writer: string | null,
	publisher: ProfileAccount | null,
): Promise<string | number | null> {
	const account = (writer === null ? null : await store.account(writer)) ?? publisher;
	return account === null ? null : profileFor(store, account);
}

const Account = z.object({
	id: z.union([z.number(), z.string()]),
	email: z.string(),
	name: z.string().nullish(),
});

const Found = z.object({
	docs: z.array(z.object({ id: z.union([z.number(), z.string()]) })),
});
const Made = z.object({ id: z.union([z.number(), z.string()]) });

/**
 * The People store over this request's Payload, inside its transaction. Every call keeps the
 * request's locale: Payload writes `req.locale` on each Local API call that passes `req`, and the
 * profile's English credentials (locale "en") would otherwise turn the rest of the save that made
 * it — an article being created in Romanian — into an English write.
 */
export function peopleStore(req: PayloadRequest): PeopleStore {
	return {
		async account(userId) {
			const found = await keepingLocale(req, () =>
				req.payload.findByID({
					collection: "users",
					id: userId,
					depth: 0,
					disableErrors: true,
					overrideAccess: true,
					req,
				}),
			);
			const a = Account.safeParse(found);
			return a.success ? a.data : null;
		},
		async byUser(userId) {
			const found = Found.parse(
				await keepingLocale(req, () =>
					req.payload.find({
						collection: "people",
						where: { user: { equals: userId } },
						limit: 1,
						depth: 0,
						overrideAccess: true,
						req,
					}),
				),
			);
			return found.docs[0]?.id ?? null;
		},
		async create(p) {
			const made = Made.parse(
				await keepingLocale(req, () =>
					req.payload.create({
						collection: "people",
						locale: "ro",
						data: { name: p.name, user: p.user, credentials: p.credentials.ro },
						depth: 0,
						overrideAccess: true,
						req,
					}),
				),
			);
			await keepingLocale(req, () =>
				req.payload.update({
					collection: "people",
					id: made.id,
					locale: "en",
					data: { credentials: p.credentials.en },
					depth: 0,
					overrideAccess: true,
					req,
				}),
			);
			return made.id;
		},
	};
}
