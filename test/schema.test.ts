import type { Kysely } from "kysely";
import { describe, expect, it } from "vitest";
import reportGenerated from "../app/server/db/report-schema.ts?raw";
import type { DB } from "../app/server/db/schema";
import generated from "../app/server/db/schema.ts?raw";
import type { ReportDB } from "../app/server/reports";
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
  it("cover only the public views", () => {
    // Keys of the generated `DB` interface, e.g. `  published_ballot_items: PublishedBallotItems;`.
    const db = generated.slice(generated.indexOf("export interface DB {"));
    const keys = [...db.matchAll(/^ {2}(\w+):/gm)].map((m) => m[1]);
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      expect(
        key === "public_corrections" || key?.startsWith("published_"),
      ).toBe(true);
    }
  });

  it("give the report client only the report table", () => {
    const db = reportGenerated.slice(
      reportGenerated.indexOf("export interface ReportDB {"),
    );
    const keys = [...db.matchAll(/^ {2}(\w+):/gm)].map((m) => m[1]);
    expect(keys).toEqual(["reader_reports"]);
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

describe("client types", () => {
  it("keep the report table out of the read client and the views out of the report client", () => {
    // Compile-time checks (pnpm typecheck): each @ts-expect-error fails if the line compiles.
    const never = () => {
      const read = null as unknown as Kysely<DB>;
      const report = null as unknown as Kysely<ReportDB>;
      // @ts-expect-error web_ro has no privilege on reader_reports
      read.selectFrom("reader_reports");
      // @ts-expect-error web_report cannot select
      report.selectFrom("published_ballot_items");
      // @ts-expect-error status is not insertable by web_report
      report.insertInto("reader_reports").values({ status: "open" });
    };
    expect(never).toBeTypeOf("function");
  });
});
