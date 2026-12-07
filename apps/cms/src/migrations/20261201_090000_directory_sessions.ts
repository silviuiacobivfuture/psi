import { type MigrateDownArgs, type MigrateUpArgs, sql } from "@payloadcms/db-postgres";

/** Which directory session opened each CMS session (auth/directory-sessions.ts): hidden, never returned. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
	await db.execute(sql`
   ALTER TABLE "users" ADD COLUMN "directory_sessions" jsonb;`);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
	await db.execute(sql`
   ALTER TABLE "users" DROP COLUMN "directory_sessions";`);
}
