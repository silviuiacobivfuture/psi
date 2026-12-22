import { type MigrateDownArgs, type MigrateUpArgs, sql } from "@payloadcms/db-postgres";

/**
 * Every page of psizone.ro in "Pagini": the small line above a title (a page's and a section's)
 * and a page's short text on the cards that lead to it.
 */

export async function up({ db }: MigrateUpArgs): Promise<void> {
	await db.execute(sql`
   ALTER TABLE "pages_locales" ADD COLUMN "eyebrow" varchar;
  ALTER TABLE "pages_locales" ADD COLUMN "summary" varchar;
  ALTER TABLE "pages_sections_locales" ADD COLUMN "eyebrow" varchar;
  ALTER TABLE "_pages_v_locales" ADD COLUMN "version_eyebrow" varchar;
  ALTER TABLE "_pages_v_locales" ADD COLUMN "version_summary" varchar;
  ALTER TABLE "_pages_v_version_sections_locales" ADD COLUMN "eyebrow" varchar;`);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
	await db.execute(sql`
   ALTER TABLE "pages_locales" DROP COLUMN "eyebrow";
  ALTER TABLE "pages_locales" DROP COLUMN "summary";
  ALTER TABLE "pages_sections_locales" DROP COLUMN "eyebrow";
  ALTER TABLE "_pages_v_locales" DROP COLUMN "version_eyebrow";
  ALTER TABLE "_pages_v_locales" DROP COLUMN "version_summary";
  ALTER TABLE "_pages_v_version_sections_locales" DROP COLUMN "eyebrow";`);
}
