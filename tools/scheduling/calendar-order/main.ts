import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { parseArgs } from "node:util";
import { openConvexStore } from "@psi/scheduling-api/open-convex";
import { readStoreConfig } from "../reconcile-authz/config";
import { applyOrder } from "./apply";
import { parseOrderSeed } from "./plan";

const USAGE = `usage: apply-calendar-order [--app <slug>] [--dry-run]

  Puts the clinic's calendar order (@psi/scheduling/seed/<app>-calendar-order.json) into the store, as
  system:calendar-order: the calendars the seed asks for that do not exist yet are made (none for psizone: its group
  column is the existing GRUP / HEMY), then the
  team's and the rooms' column order is saved by the store's ids, by name (accents and case aside), journaled as
  calendar.order. An order the clinic already arranged from the calendar is never overwritten. A name the store does
  not hold is reported and left out. Safe to run again: a second run writes nothing. Writes the store only: a made
  calendar's authorization tuples follow with reconcile-authz (the sync CronJob runs it).
  --app       the app (default psizone)
  --dry-run   write nothing: print what would be done
Configuration is the environment only (CONVEX_SELF_HOSTED_URL, CONVEX_SELF_HOSTED_ADMIN_KEY or PSI_SCHEDULING_KEY);
nothing secret is printed.`;

async function main(): Promise<number> {
	const { values } = parseArgs({
		options: {
			app: { type: "string", default: "psizone" },
			"dry-run": { type: "boolean", default: false },
			help: { type: "boolean", default: false },
		},
		strict: true,
	});
	if (values.help) {
		console.log(USAGE);
		return 0;
	}
	const seed = parseOrderSeed(
		JSON.parse(
			readFileSync(
				createRequire(import.meta.url).resolve(
					`@psi/scheduling/seed/${values.app}-calendar-order.json`,
				),
				"utf8",
			),
		),
	);
	const config = await readStoreConfig(process.env);
	const opened = openConvexStore({ url: config.convexUrl, serverKey: config.serverKey });
	try {
		const dryRun = values["dry-run"];
		const report = await applyOrder({ store: opened.store, seed, dryRun, now: Date.now() });
		const { plan } = report;
		console.log(`${seed.app}${dryRun ? " (dry run: nothing written)" : ""}`);
		console.log(
			`  calendars: ${plan.make.length === 0 ? "all there" : `${dryRun ? "would make" : "made"} ${plan.make.join(", ")}`}`,
		);
		console.log(
			`  order: ${plan.order.kind === "keep" ? `kept (the clinic's, revision ${plan.order.revision})` : dryRun ? `would save ${plan.order.team.length} team, ${plan.order.rooms.length} rooms` : `saved, revision ${report.saved}`}`,
		);
		if (plan.missing.length > 0) console.log(`  not in the store: ${plan.missing.join("; ")}`);
		return 0;
	} finally {
		await opened.close();
	}
}

main().then(
	(code) => process.exit(code),
	(error: unknown) => {
		console.error(error instanceof Error ? error.message : "apply-calendar-order failed");
		process.exit(1);
	},
);
