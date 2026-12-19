import { parseArgs } from "node:util";
import { createAdminClient } from "@psi/scheduling/admin-client";
import { z } from "zod";
import { applyPlan, buildPlan, convexMergeStore } from "./apply";
import { DUBLATI_1 } from "./names";
import { formatPlan } from "./plan";

const USAGE = `usage: merge-clients plan|apply [--app <slug>] [--every-name]

  Merges the client records the old-app import duplicated (Plane DUBLATI-1). Per name one record is kept: the one
  with a phone; of several, the one with the most history; on a tie, the oldest; never one in the bin. Everything of
  the others (visits, packages, payments, records, files, notes, custom values, feedback, blacklist entries,
  bookings, treating relations, lookup keys) moves onto it, and each emptied record goes to the bin (restorable for
  30 days, then erased by the clinic's job). Journaled as system:merge-clients.
  plan          read only: print, per name, the record kept and what each other record would move
  apply         plan, then merge one record at a time; stops on the first refusal. Safe to run again.
  --app         the app (default psizone)
  --every-name  every duplicated name in the store, not only DUBLATI-1's list (plan it before applying it)
Configuration is the environment only (CONVEX_SELF_HOSTED_URL, CONVEX_SELF_HOSTED_ADMIN_KEY); nothing secret is
printed, and phones only as their last 3 digits.`;

const Env = z.object({
	CONVEX_SELF_HOSTED_URL: z.string().url(),
	CONVEX_SELF_HOSTED_ADMIN_KEY: z.string().min(10),
});

async function main(): Promise<number> {
	const { values, positionals } = parseArgs({
		options: {
			app: { type: "string", default: "psizone" },
			"every-name": { type: "boolean", default: false },
			help: { type: "boolean", default: false },
		},
		allowPositionals: true,
		strict: true,
	});
	const command = positionals[0];
	if (
		values.help ||
		(command !== "plan" && command !== "apply") ||
		positionals.length !== 1
	) {
		console.log(USAGE);
		return values.help ? 0 : 2;
	}
	const env = Env.safeParse(process.env);
	if (!env.success) {
		console.error(
			"set CONVEX_SELF_HOSTED_URL and CONVEX_SELF_HOSTED_ADMIN_KEY",
		);
		return 2;
	}
	const store = convexMergeStore(
		createAdminClient({
			url: env.data.CONVEX_SELF_HOSTED_URL,
			adminKey: env.data.CONVEX_SELF_HOSTED_ADMIN_KEY,
		}),
	);
	const names = values["every-name"] ? undefined : DUBLATI_1;
	const plan = await buildPlan(store, values.app, names);
	console.log(formatPlan(plan));
	if (command === "plan") return 0;
	const applied = await applyPlan(store, values.app, plan, (line) =>
		console.log(`merged ${line}`),
	);
	const records = applied.reduce((n, a) => n + a.merged.length, 0);
	console.log(
		`applied: ${records} record(s) merged across ${applied.length} name(s)`,
	);
	console.log(formatPlan(await buildPlan(store, values.app, names)));
	return 0;
}

main().then(
	(code) => process.exit(code),
	(error: unknown) => {
		console.error(
			error instanceof Error ? error.message : "merge-clients failed",
		);
		process.exit(1);
	},
);
