import { describe, expect, it } from "vitest";
import generated from "../app/server/db/schema.ts?raw";
import schemaSource from "../db/schema.source?raw";
import schemaSql from "../db/schema.sql?raw";

describe("vendored backend schema", () => {
  it("records the backend commit it came from", () => {
    expect(schemaSource).toMatch(/^[0-9a-f]{40}\n?$/);
  });

  it("defines the public views", () => {
    expect(schemaSql).toContain("CREATE VIEW public.published_ballot_items");
  });
});

describe("generated types", () => {
  it("cover only the public views and the report table", () => {
    // Keys of the generated `DB` interface, e.g. `  published_ballot_items: PublishedBallotItems;`.
    const db = generated.slice(generated.indexOf("export interface DB {"));
    const keys = [...db.matchAll(/^ {2}(\w+):/gm)].map((m) => m[1]);
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      expect(
        key === "public_corrections" ||
          key === "reader_reports" ||
          key?.startsWith("published_"),
      ).toBe(true);
    }
  });

  it("include the meeting filing dates", () => {
    const start = generated.indexOf("export interface PublishedMeetings");
    const block = generated.slice(start, generated.indexOf("\n}", start));
    for (const column of [
      "proxy_filed_at",
      "results_filed_at",
      "results_amended",
    ]) {
      expect(block).toContain(column);
    }
  });
});
