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

  it("is refused a base table", async () => {
    await expect(
      sql`select 1 from ballot_items`.execute(db),
    ).rejects.toMatchObject({
      code: "42501",
    });
  });

  it("can't write to a view", async () => {
    await expect(
      sql`insert into published_ballot_items default values`.execute(db),
    ).rejects.toThrow();
  });
});
