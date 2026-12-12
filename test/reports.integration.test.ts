import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "../app/server/db/client";
import { submitReport } from "../app/server/reports";

// Runs against the seeded database (scripts/e2e-db.sh). web_ro and web_report
// connect as in wrangler.jsonc; the owner connection (REPORT_TEST_OWNER_URL,
// e.g. postgres://postgres:postgres@127.0.0.1:5432/openboardroom) reads rows
// back and cleans up, because web_report cannot select.
const env = (
  globalThis as { process?: { env: Record<string, string | undefined> } }
).process?.env;
const roUrl = env?.BALLOT_TEST_DATABASE_URL;
const ownerUrl =
  env?.REPORT_TEST_OWNER_URL ??
  "postgres://postgres:postgres@127.0.0.1:5432/openboardroom?sslmode=disable";
const reportUrl = roUrl?.replace(
  "web_ro:web_ro_local",
  "web_report:web_report_local",
);

describe.skipIf(!roUrl)("submitReport against the seed", () => {
  const readDb = createDb(roUrl ?? "");
  const reportDb = createDb(reportUrl ?? "");
  const owner = createDb(ownerUrl);
  const limiter = { limit: async () => ({ success: true }) };
  const verify = async () => true;
  const deps = { readDb, reportDb, limiter, verify };
  afterAll(async () => {
    await owner.deleteFrom("reader_reports").execute();
    await Promise.all([readDb.destroy(), reportDb.destroy(), owner.destroy()]);
  });

  it("stores a report, and a 21st on one item is busy", async () => {
    await owner.deleteFrom("reader_reports").execute();
    const item = await readDb
      .selectFrom("published_ballot_items")
      .select("id")
      .executeTakeFirstOrThrow();
    const itemId = Number(item.id);
    const base = {
      itemId,
      part: "summary" as const,
      body: "The summary misstates the vote.",
      source: null,
      token: "t",
    };
    expect(await submitReport(deps, base, "k")).toBe("sent");
    const rows = await owner
      .selectFrom("reader_reports")
      .select(["ballot_item_id", "part", "body", "source_url", "status"])
      .execute();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      part: "summary",
      body: base.body,
      source_url: null,
      status: "open",
    });
    expect(Number(rows[0]?.ballot_item_id)).toBe(itemId);

    for (let i = 1; i < 20; i++) {
      expect(await submitReport(deps, base, "k")).toBe("sent");
    }
    expect(await submitReport(deps, base, "k")).toBe("busy");
  });

  it("is not_found for an id that is not published, and stores nothing", async () => {
    await owner.deleteFrom("reader_reports").execute();
    const input = {
      itemId: 999999999,
      part: "facts" as const,
      body: "Not a real item.",
      source: null,
      token: "t",
    };
    expect(await submitReport(deps, input, "k")).toBe("not_found");
    const n = await owner.selectFrom("reader_reports").select("id").execute();
    expect(n).toHaveLength(0);
  });
});
