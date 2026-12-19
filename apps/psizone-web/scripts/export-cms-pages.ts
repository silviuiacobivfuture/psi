/**
 * Writes the site's own text as CMS pages to apps/cms/src/import/pages/psizone.json (cms-seed.ts).
 * Run from apps/psizone-web after `pnpm i18n`: `pnpm exec tsx scripts/export-cms-pages.ts`.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { seedPages } from "../src/cms-seed";

const out = fileURLToPath(new URL("../../cms/src/import/pages/psizone.json", import.meta.url));
writeFileSync(out, `${JSON.stringify({ brand: "psizone", pages: seedPages() }, null, "\t")}\n`);
console.log(`${seedPages().length} pages → ${out}`);
