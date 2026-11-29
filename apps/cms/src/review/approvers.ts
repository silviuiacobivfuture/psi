import type { PayloadRequest } from "payload";
import { z } from "zod";
import { subjectOf } from "../authz/access";
import { authorizer } from "../authz/index";
import type { Authorizer, Brand, Relation } from "../authz/types";

const Account = z
	.object({
		id: z.union([z.number(), z.string()]),
		email: z.string().min(1),
		name: z.string().nullish(),
		sub: z.string().nullish(),
		directoryGroups: z.array(z.string()).nullish(),
	})
	.passthrough();
const Accounts = z.array(Account);

/**
 * The people among `accounts` who hold `relation` on `brand`, by name (their e-mail when the name
 * is blank), sorted. Directory accounts only — the local break-glass account is no person who can
 * sign a review — and never one of `exclude` (the text's author and submitter, by account id).
 */
export async function approversAmong(
	accounts: ReadonlyArray<unknown>,
	auth: Pick<Authorizer, "brands">,
	relation: Relation,
	brand: Brand,
	exclude: ReadonlyArray<string>,
): Promise<string[]> {
	const names: string[] = [];
	for (const a of Accounts.parse(accounts)) {
		const subject = subjectOf(a);
		if (subject === null || subject.sub === null || exclude.includes(subject.userId)) continue;
		if (!(await auth.brands(subject, relation)).includes(brand)) continue;
		const name = a.name?.trim() ?? "";
		names.push(name === "" ? a.email : name);
	}
	return names.sort((x, y) => x.localeCompare(y, "ro"));
}

const Page = z.object({ docs: z.array(z.unknown()) });

/** Who may approve a text on `brand` (approversAmong over every CMS account). */
export async function approversFor(
	req: PayloadRequest,
	relation: Relation,
	brand: Brand,
	exclude: ReadonlyArray<string>,
): Promise<string[]> {
	const { docs } = Page.parse(
		await req.payload.find({
			collection: "users",
			pagination: false,
			depth: 0,
			overrideAccess: true,
			req,
		}),
	);
	return approversAmong(docs, authorizer(), relation, brand, exclude);
}
