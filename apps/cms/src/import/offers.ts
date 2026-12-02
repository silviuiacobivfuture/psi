/**
 * The clinic's price list into "Oferte și prețuri", published. The list is derived from the
 * scheduling catalogue by `pnpm --filter @psi/scheduling-tools derive-offers` (corroborated
 * prices only) and committed as offers/<app>.json; the CMS imports it a few seconds after it
 * starts (`PSI_IMPORT_OFFERS=true`), so a new list arrives with the next CMS deployment.
 *
 * - An offering the CMS does not have is created and published (prices need no review: owner,
 *   29 Nov 2026). Publishing announces it to the sites and indexes it for the guide.
 * - One the import wrote and nobody touched since is updated when the list changed.
 * - One a person changed, withdrew or deleted is theirs: left alone, and said so.
 */
import { type ImportedOffer, OffersImportFile } from "@psi/cms-client";
import type { Payload } from "payload";
import { z } from "zod";
import { SYSTEM_PUBLISH } from "../review/gate";
import PSIZONE from "./offers/psizone.json";
import {
	decideOffer,
	OfferMarker,
	type OfferSnapshot,
	StoredOffering,
	snapshotHash,
	stored,
	wanted,
} from "./offers-decide";

/** Every brand's committed list (one file per scheduling app). */
export const OFFER_FILES: ReadonlyArray<OffersImportFile> = [OffersImportFile.parse(PSIZONE)];

export interface OfferCounts {
	create: number;
	update: number;
	unchanged: number;
	edited: number;
	removed: number;
	failed: number;
}

const markerKey = (o: Pick<ImportedOffer, "brand" | "slug">): string =>
	`import-offers:${o.brand}:${o.slug}`;

async function current(
	payload: Payload,
	o: ImportedOffer,
): Promise<{ id: string | number; snapshot: OfferSnapshot } | null> {
	const found = await payload.find({
		collection: "offerings",
		where: { and: [{ brand: { equals: o.brand } }, { slug: { equals: o.slug } }] },
		locale: "all",
		draft: false,
		depth: 0,
		limit: 1,
		overrideAccess: true,
	});
	if (found.docs[0] === undefined) return null;
	const doc = StoredOffering.parse(found.docs[0]);
	return { id: doc.id, snapshot: stored(doc) };
}

/** The Romanian write (create or update), then the English texts, each published. */
async function write(
	payload: Payload,
	o: ImportedOffer,
	id: string | number | null,
): Promise<void> {
	const common = {
		collection: "offerings",
		draft: false,
		overrideAccess: true,
		context: { [SYSTEM_PUBLISH]: true },
	} as const;
	const ro = {
		title: o.title.ro,
		priceNote: o.priceNote.ro,
		brand: o.brand,
		slug: o.slug,
		kind: o.kind,
		price: { mode: o.price.mode, amount: o.price.amount, currency: "RON" as const },
		sortOrder: o.sortOrder,
		demo: false,
		_status: "published" as const,
	};
	const made =
		id === null
			? await payload.create({ ...common, locale: "ro", data: ro })
			: await payload.update({ ...common, id, locale: "ro", data: ro });
	await payload.update({
		...common,
		id: made.id,
		locale: "en",
		data: { title: o.title.en, priceNote: o.priceNote.en, _status: "published" },
	});
}

/** Runs the import over every committed list; one offering's failure never stops the others. */
export async function importOffers(
	payload: Payload,
	opts: { dryRun: boolean; files?: ReadonlyArray<OffersImportFile> },
): Promise<OfferCounts> {
	const counts: OfferCounts = {
		create: 0,
		update: 0,
		unchanged: 0,
		edited: 0,
		removed: 0,
		failed: 0,
	};
	const tag = opts.dryRun ? "offers [dry run]" : "offers";
	for (const file of opts.files ?? OFFER_FILES) {
		for (const o of file.offers) {
			try {
				const now = await current(payload, o);
				const marker = OfferMarker.safeParse(
					await payload.kv.get<Record<string, unknown>>(markerKey(o)),
				);
				const d = decideOffer(
					wanted(o),
					now?.snapshot ?? null,
					marker.success ? marker.data : null,
				);
				payload.logger.info(
					`${tag}: ${o.brand}/${o.slug} → ${d.action === "skip" ? `skip (${d.reason})` : d.action}`,
				);
				if (d.action === "skip") counts[d.reason]++;
				else counts[d.action]++;
				if (opts.dryRun || d.action === "skip") continue;
				await write(payload, o, now?.id ?? null);
				const after = await current(payload, o);
				if (after === null) throw new Error("not found after its write");
				await payload.kv.set(markerKey(o), { hash: snapshotHash(after.snapshot) });
			} catch (err) {
				counts.failed++;
				payload.logger.error({ err }, `${tag}: ${o.brand}/${o.slug} failed`);
			}
		}
		for (const l of file.leftOut)
			payload.logger.info(`${tag}: ${file.source}/${l.slug} not imported (${l.reason})`);
	}
	payload.logger.info(
		`${tag}: ${counts.create} created, ${counts.update} updated, ${counts.unchanged} unchanged, ${counts.edited} left alone (edited), ${counts.removed} left out (deleted in the CMS), ${counts.failed} failed`,
	);
	return counts;
}

const LOCK = "import-offers:lock";
const LOCK_MS = 5 * 60 * 1000;

/** On boot, when enabled: once across replicas (a lock in Payload's key-value store). */
export function importOffersOnBoot(payload: Payload, enabled: boolean, delayMs = 15_000): void {
	if (!enabled) return;
	setTimeout(() => {
		void (async () => {
			try {
				const held = z
					.object({ at: z.number() })
					.safeParse(await payload.kv.get<Record<string, unknown>>(LOCK));
				if (held.success && Date.now() - held.data.at < LOCK_MS) {
					payload.logger.info("offers: another instance is importing, skipped");
					return;
				}
				await payload.kv.set(LOCK, { at: Date.now() });
				await importOffers(payload, { dryRun: false });
				await payload.kv.delete(LOCK);
			} catch (err) {
				payload.logger.error({ err }, "offers: boot import failed");
			}
		})();
	}, delayMs).unref();
}
