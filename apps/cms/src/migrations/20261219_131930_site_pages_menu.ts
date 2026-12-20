import { type MigrateDownArgs, type MigrateUpArgs, sql } from "@payloadcms/db-postgres";

/** "Pagini" in the site's menu: the group a page is listed in, its name there and its position. */

export async function up({ db }: MigrateUpArgs): Promise<void> {
	await db.execute(sql`
   CREATE TYPE "public"."enum_pages_menu" AS ENUM('children', 'teens_adults', 'methods', 'centre');
  CREATE TYPE "public"."enum__pages_v_version_menu" AS ENUM('children', 'teens_adults', 'methods', 'centre');
  ALTER TABLE "pages" ADD COLUMN "menu" "enum_pages_menu";
  ALTER TABLE "pages" ADD COLUMN "menu_order" numeric;
  ALTER TABLE "pages_locales" ADD COLUMN "menu_label" varchar;
  ALTER TABLE "_pages_v" ADD COLUMN "version_menu" "enum__pages_v_version_menu";
  ALTER TABLE "_pages_v" ADD COLUMN "version_menu_order" numeric;
  ALTER TABLE "_pages_v_locales" ADD COLUMN "version_menu_label" varchar;`);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
	await db.execute(sql`
   ALTER TABLE "pages" DROP COLUMN "menu";
  ALTER TABLE "pages" DROP COLUMN "menu_order";
  ALTER TABLE "pages_locales" DROP COLUMN "menu_label";
  ALTER TABLE "_pages_v" DROP COLUMN "version_menu";
  ALTER TABLE "_pages_v" DROP COLUMN "version_menu_order";
  ALTER TABLE "_pages_v_locales" DROP COLUMN "version_menu_label";
  DROP TYPE "public"."enum_pages_menu";
  DROP TYPE "public"."enum__pages_v_version_menu";`);
}
