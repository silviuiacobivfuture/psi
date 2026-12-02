import type { ImportedOffer, LeftOutService, OffersImportFile } from "@psi/cms-client";
import type { Brand } from "@psi/content";

/**
 * The clinic's price list, derived from its scheduling catalogue and checked against its own
 * records. A service's catalogue price is published only when a package of that service in the
 * clinic's records was sold at exactly that price per paid session (bonus sessions free): the
 * catalogue's prices were filled in from those records (15 Nov 2026), and two of them had no
 * record behind them at all. A price nothing corroborates is left out and named, never guessed.
 */

/** One service of the catalogue, as the store holds it. */
export interface CatalogService {
	slug: string;
	name: { ro: string; en: string };
	prices?: { priceCents: number; currency: string };
}

/** One package (abonament) of the clinic's records: only what the check needs, never whose it is. */
export interface PackageFact {
	/** The service it is for, in the words the records use ("Terapie cognitiv comportamentală"). */
	name: string;
	sessions: number;
	priceCents: number;
}

/** The words of a name, without accents, case or punctuation. */
export function nameWords(name: string): string[] {
	return name
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.split(/[^a-z0-9]+/)
		.filter((w) => w !== "");
}

const startsWith = (long: ReadonlyArray<string>, short: ReadonlyArray<string>): boolean =>
	short.length > 0 && short.length <= long.length && short.every((w, i) => long[i] === w);

/**
 * The one service a package's name stands for: its words equal the service's (Romanian name or
 * slug), or one begins with the other ("Race" for "Race Me Up"). A name that fits no service, or
 * more than one, stands for none.
 */
export function serviceOf(
	packageName: string,
	services: ReadonlyArray<CatalogService>,
): CatalogService | null {
	const p = nameWords(packageName);
	const fits = services.filter((s) =>
		[nameWords(s.name.ro), nameWords(s.slug)].some((w) => startsWith(w, p) || startsWith(p, w)),
	);
	return fits.length === 1 ? (fits[0] ?? null) : null;
}

const lei = (cents: number): string => String(cents / 100);

/** What the clinic's records say about one service's catalogue price: the basis, or null. */
export function corroboration(
	service: CatalogService,
	priceCents: number,
	packages: ReadonlyArray<PackageFact>,
	services: ReadonlyArray<CatalogService>,
): string | null {
	const matching = packages.filter(
		(p) =>
			p.sessions > 0 &&
			p.priceCents > 0 &&
			p.priceCents === priceCents * p.sessions &&
			serviceOf(p.name, services)?.slug === service.slug,
	);
	if (matching.length === 0) return null;
	const byShape = new Map<string, number>();
	for (const p of matching) {
		const shape = `${lei(p.priceCents)} lei / ${p.sessions}`;
		byShape.set(shape, (byShape.get(shape) ?? 0) + 1);
	}
	const shapes = [...byShape.entries()]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([shape, n]) => (n === 1 ? `a package ${shape}` : `${n} packages ${shape}`));
	return `${shapes.join(", ")} = ${lei(priceCents)} lei a session`;
}

export const PER_SESSION = { ro: "pe ședință", en: "per session" } as const;

/** The import file for one brand: every priced, corroborated service, and every other one named. */
export function deriveOffers(input: {
	app: string;
	brand: Brand;
	services: ReadonlyArray<CatalogService>;
	packages: ReadonlyArray<PackageFact>;
	now: Date;
}): OffersImportFile {
	const offers: ImportedOffer[] = [];
	const leftOut: LeftOutService[] = [];
	const ordered = [...input.services].sort((a, b) => a.name.ro.localeCompare(b.name.ro, "ro"));
	for (const s of ordered) {
		const title = { ro: s.name.ro, en: s.name.en };
		if (s.prices === undefined || s.prices.priceCents <= 0) {
			leftOut.push({ slug: s.slug, title, reason: "no_price" });
			continue;
		}
		if (s.prices.currency !== "RON") {
			leftOut.push({ slug: s.slug, title, reason: "not_ron" });
			continue;
		}
		const basis = corroboration(s, s.prices.priceCents, input.packages, input.services);
		if (basis === null) {
			leftOut.push({ slug: s.slug, title, reason: "uncorroborated" });
			continue;
		}
		offers.push({
			brand: input.brand,
			slug: s.slug,
			kind: "service",
			title,
			price: { mode: "fixed", amount: s.prices.priceCents / 100 },
			priceNote: { ...PER_SESSION },
			sortOrder: (offers.length + 1) * 10,
			basis,
		});
	}
	return { source: input.app, derivedAt: input.now.toISOString(), offers, leftOut };
}
