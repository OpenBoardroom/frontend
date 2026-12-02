import { sql } from "kysely";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "../app/server/db/client";

// Runs only against a real Postgres built from the backend's migrations (which
// carry the grants; schema.sql doesn't), as `web_ro`. CI's schema job sets
// TEST_DATABASE_URL.
const url = (
  globalThis as { process?: { env: Record<string, string | undefined> } }
).process?.env.TEST_DATABASE_URL;

describe.skipIf(!url)("web_ro against the real schema", () => {
  const db = createDb(url ?? "");
  afterAll(async () => {
    await db.destroy();
  });

  it("reads a public view", async () => {
    const rows = await db
      .selectFrom("published_ballot_items")
      .select(sql<number>`1`.as("one"))
      .limit(1)
      .execute();
    expect(Array.isArray(rows)).toBe(true);
  });

  it("is refused every base table", async () => {
    // Final review: one missed grant anywhere must fail, not only on ballot_items.
    const { rows } = await sql<{ name: string; readable: boolean }>`
      select tablename as name, has_table_privilege('web_ro', format('public.%I', tablename), 'select') as readable
      from pg_tables where schemaname = 'public'`.execute(db);
    expect(rows.length).toBeGreaterThan(10);
    expect(rows.filter((r) => r.readable).map((r) => r.name)).toEqual([]);
    await expect(
      sql`select 1 from ballot_items`.execute(db),
    ).rejects.toMatchObject({
      code: "42501",
    });
  });

  it("holds no write privilege on any table or view", async () => {
    // Final review: an insert into these views fails for any role (they aren't
    // updatable), so ask Postgres about web_ro's privileges directly.
    const { rows } = await sql<{ name: string }>`
      select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p')
        and has_table_privilege('web_ro', c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE')`.execute(
      db,
    );
    expect(rows.map((r) => r.name)).toEqual([]);
  });
});
