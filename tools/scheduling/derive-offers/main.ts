import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { OffersImportFile } from "@psi/cms-client";
import { BrandSchema } from "@psi/content";
import { openConvexStore } from "@psi/scheduling-api/open-convex";
import { readStoreConfig } from "../reconcile-authz/config";
import { deriveOffers } from "./derive";

const USAGE = `usage: derive-offers [--app <slug>] [--out <file>] [--dry-run]

  Reads the clinic's services and their prices from the scheduling store, keeps each price its own
  packages corroborate (sold at exactly that price per paid session), and writes the price list the
  CMS imports into "Oferte și prețuri" on its next start (apps/cms/src/import/offers/<app>.json).
  A service with no price, or a price nothing in the records supports, is left out and listed.
  Reads only: services and, of each package, its service name, sessions and price (never whose).
  --app      the scheduling app, which is also the brand (default psizone)
  --out      where to write (default apps/cms/src/import/offers/<app>.json)
  --dry-run  print the list, write nothing
Configuration is the environment only (CONVEX_SELF_HOSTED_URL, CONVEX_SELF_HOSTED_ADMIN_KEY or PSI_SCHEDULING_KEY);
nothing secret is printed.`;

async function main(): Promise<number> {
	const { values } = parseArgs({
		options: {
			app: { type: "string", default: "psizone" },
			out: { type: "string" },
			"dry-run": { type: "boolean", default: false },
			help: { type: "boolean", default: false },
		},
		strict: true,
	});
	if (values.help) {
		console.log(USAGE);
		return 0;
	}
	const brand = BrandSchema.parse(values.app);
	const config = await readStoreConfig(process.env);
	const opened = openConvexStore({ url: config.convexUrl, serverKey: config.serverKey });
	try {
		const services = await opened.store.c.services.list(values.app);
		const packages = (await opened.store.c.packages.list(values.app)).map((p) => ({
			name: p.name,
			sessions: p.sessions,
			priceCents: p.priceCents,
		}));
		const file = OffersImportFile.parse(
			deriveOffers({ app: values.app, brand, services, packages, now: new Date() }),
		);
		console.log(`${values.app}: ${services.length} services, ${packages.length} packages read`);
		for (const o of file.offers)
			console.log(`  publish  ${o.title.ro}: ${o.price.amount} lei ${o.priceNote.ro} (${o.basis})`);
		for (const l of file.leftOut) console.log(`  left out ${l.title.ro}: ${l.reason}`);
		if (values["dry-run"]) {
			console.log("dry run: nothing written");
			return 0;
		}
		const out = resolve(
			values.out ??
				resolve(import.meta.dirname, `../../../apps/cms/src/import/offers/${values.app}.json`),
		);
		writeFileSync(out, `${JSON.stringify(file, null, "\t")}\n`);
		console.log(`written ${out}`);
		return 0;
	} finally {
		await opened.close();
	}
}

main().then(
	(code) => process.exit(code),
	(err: unknown) => {
		console.error(err instanceof Error ? err.message : String(err));
		process.exit(1);
	},
);
