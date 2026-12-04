import {
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
} from "kysely";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  loadBallot,
  loadCompany,
  loadCorrections,
  loadExplore,
  loadItem,
  pageHeaders,
} from "../app/server/ballot";
import type { DB } from "../app/server/db/schema";

/** A Kysely whose connection is refused, or never answers. */
function fakeDb(acquire: () => Promise<never>): Kysely<DB> {
  return new Kysely<DB>({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createDriver: () => ({
        init: async () => {},
        acquireConnection: acquire,
        beginTransaction: async () => {},
        commitTransaction: async () => {},
        rollbackTransaction: async () => {},
        releaseConnection: async () => {},
        destroy: async () => {},
      }),
      createIntrospector: (db) => new PostgresIntrospector(db),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
  });
}

const refused = fakeDb(async () => {
  throw new Error("connection refused");
});

const loaders: [string, (db: Kysely<DB>) => Promise<{ ok: boolean }>][] = [
  ["loadCompany", (db) => loadCompany(db, "COST")],
  ["loadItem", (db) => loadItem(db, "COST", "2026-01-15", "4")],
  ["loadBallot", (db) => loadBallot(db, "2026-12-04")],
  [
    "loadExplore",
    (db) => loadExplore(db, { companies: [], forms: [], sort: "latest" }),
  ],
  ["loadCorrections", (db) => loadCorrections(db)],
];

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("ballot reads", () => {
  it.each(loaders)(
    "%s is unavailable when the database fails",
    async (_n, load) => {
      expect(await load(refused)).toEqual({ ok: false, reason: "unavailable" });
    },
  );

  it.each(loaders)(
    "%s is unavailable within 3 seconds when the database never answers",
    async (_n, load) => {
      vi.useFakeTimers();
      const hung = fakeDb(() => new Promise<never>(() => {}));
      const pending = load(hung);
      await vi.advanceTimersByTimeAsync(3000);
      expect(await pending).toEqual({ ok: false, reason: "unavailable" });
    },
  );
});

describe("pageHeaders", () => {
  it("caches a rendered page briefly and an unavailable one never", () => {
    expect(pageHeaders(true)).toEqual({
      "Cache-Control": "public, max-age=60, s-maxage=300",
    });
    expect(pageHeaders(false)).toEqual({ "Cache-Control": "no-store" });
  });
});
