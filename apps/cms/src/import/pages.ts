/**
 * The site's own text into "Pagini", published, once per page: every method and hub with a full
 * page, the FAQ and the first visit (written by apps/psizone-web/scripts/export-cms-pages.ts).
 * From then on the page is the clinic's: the import never writes a page twice, so one edited,
 * withdrawn or deleted in the CMS stays as the clinic left it.
 */
import type { Payload } from "payload";
import { z } from "zod";
import type { Page } from "../payload-types.generated";
import PSIZONE from "./pages/psizone.json";

const L = z.object({ ro: z.string(), en: z.string() });
const NONE = { ro: "", en: "" };
const SeedPage = z.object({
	path: z.string(),
	eyebrow: L.default(NONE),
	title: L,
	summary: L.default(NONE),
	lead: L,
	seoTitle: L,
	seoDescription: L,
	sections: z.array(
		z.object({
			anchor: z.string(),
			kind: z.string(),
			eyebrow: L.default(NONE),
			heading: L,
			text: L,
			list: L,
			ordered: z.boolean(),
			photo: z
				.object({ src: z.string(), width: z.number(), height: z.number(), alt: L })
				.optional(),
		}),
	),
	faq: z.array(z.object({ question: L, answer: L })),
	links: z.array(z.object({ label: L, href: z.string() })),
	nextStep: L,
});
export type SeedPage = z.infer<typeof SeedPage>;
export const PagesFile = z.object({ brand: z.literal("psizone"), pages: z.array(SeedPage) });
export type PagesFile = z.infer<typeof PagesFile>;

export const PAGE_FILES: ReadonlyArray<PagesFile> = [PagesFile.parse(PSIZONE)];

/** The pages to write: never one imported before, never one at an address the CMS already has. */
export function pagesToImport(
	file: PagesFile,
	existing: ReadonlySet<string>,
	imported: ReadonlySet<string>,
): SeedPage[] {
	return file.pages.filter((p) => !existing.has(p.path) && !imported.has(p.path));
}

/** One language of a page, as the collection takes it; `rows` are the stored rows' ids (English). */
export type PageWrite = Omit<Page, "id" | "createdAt" | "updatedAt">;

export function pageData(
	p: SeedPage,
	brand: Page["brand"],
	locale: "ro" | "en",
	rows?: { sections: string[]; faq: string[]; links: string[] },
): PageWrite {
	const id = (list: string[] | undefined, i: number) =>
		list?.[i] === undefined ? {} : { id: list[i] };
	return {
		brand,
		path: p.path,
		eyebrow: p.eyebrow[locale],
		title: p.title[locale],
		summary: p.summary[locale],
		lead: p.lead[locale],
		seoTitle: p.seoTitle[locale],
		seoDescription: p.seoDescription[locale],
		nextStep: p.nextStep[locale],
		sections: p.sections.map((s, i) => ({
			...id(rows?.sections, i),
			anchor: s.anchor,
			kind: s.kind,
			eyebrow: s.eyebrow[locale],
			heading: s.heading[locale],
			text: s.text[locale],
			list: s.list[locale],
			ordered: s.ordered,
			...(s.photo === undefined
				? {}
				: {
						photo: {
							src: s.photo.src,
							width: s.photo.width,
							height: s.photo.height,
							alt: s.photo.alt[locale],
						},
					}),
		})),
		faq: p.faq.map((f, i) => ({
			...id(rows?.faq, i),
			question: f.question[locale],
			answer: f.answer[locale],
		})),
		links: p.links.map((l, i) => ({ ...id(rows?.links, i), label: l.label[locale], href: l.href })),
		_status: "published" as const,
	};
}

const Rows = z.object({
	id: z.union([z.number(), z.string()]),
	sections: z.array(z.object({ id: z.string() })).nullish(),
	faq: z.array(z.object({ id: z.string() })).nullish(),
	links: z.array(z.object({ id: z.string() })).nullish(),
});
const Path = z.object({ path: z.string() });
const markerKey = (brand: string, path: string) => `import-pages:${brand}:${path}`;

export async function importPages(
	payload: Payload,
	files: ReadonlyArray<PagesFile> = PAGE_FILES,
): Promise<{ created: number; failed: number }> {
	let created = 0;
	let failed = 0;
	for (const file of files) {
		const found = await payload.find({
			collection: "pages",
			where: { brand: { equals: file.brand } },
			draft: true,
			depth: 0,
			limit: 1000,
			pagination: false,
			overrideAccess: true,
		});
		const existing = new Set(found.docs.map((d) => Path.parse(d).path));
		const imported = new Set<string>();
		for (const p of file.pages)
			if ((await payload.kv.get(markerKey(file.brand, p.path))) !== null) imported.add(p.path);
		for (const p of pagesToImport(file, existing, imported)) {
			try {
				const common = { collection: "pages", draft: false, overrideAccess: true } as const;
				const made = Rows.parse(
					await payload.create({ ...common, locale: "ro", data: pageData(p, file.brand, "ro") }),
				);
				const ids = (xs: ReadonlyArray<{ id: string }> | null | undefined) =>
					(xs ?? []).map((x) => x.id);
				await payload.update({
					...common,
					id: made.id,
					locale: "en",
					data: pageData(p, file.brand, "en", {
						sections: ids(made.sections),
						faq: ids(made.faq),
						links: ids(made.links),
					}),
				});
				await payload.kv.set(markerKey(file.brand, p.path), { at: Date.now() });
				created++;
				payload.logger.info(`pages: ${file.brand}${p.path} imported`);
			} catch (err) {
				failed++;
				payload.logger.error({ err }, `pages: ${file.brand}${p.path} failed`);
			}
		}
	}
	payload.logger.info(`pages: ${created} imported, ${failed} failed`);
	return { created, failed };
}

const LOCK = "import-pages:lock";
const LOCK_MS = 5 * 60 * 1000;

/** On boot: once across replicas (a lock in Payload's key-value store). */
export function importPagesOnBoot(payload: Payload, delayMs = 20_000): void {
	setTimeout(() => {
		void (async () => {
			try {
				const held = z
					.object({ at: z.number() })
					.safeParse(await payload.kv.get<Record<string, unknown>>(LOCK));
				if (held.success && Date.now() - held.data.at < LOCK_MS) return;
				await payload.kv.set(LOCK, { at: Date.now() });
				await importPages(payload);
				await payload.kv.delete(LOCK);
			} catch (err) {
				payload.logger.error({ err }, "pages: boot import failed");
			}
		})();
	}, delayMs).unref();
}
