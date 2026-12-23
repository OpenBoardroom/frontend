import {
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
  sql,
} from "kysely";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ITEM_ORDER,
  loadBallot,
  loadCompanies,
  loadCompany,
  loadCorrections,
  loadExplore,
  loadItem,
  loadItems,
  loadUpcomingItems,
  pageHeaders,
  withDb,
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
  ["loadBallot", (db) => loadBallot(db, "2026-12-04", 1)],
  [
    "loadExplore",
    (db) =>
      loadExplore(db, {
        companies: [],
        forms: [],
        statuses: [],
        keywords: [],
        sort: "latest",
      }),
  ],
  ["loadCorrections", (db) => loadCorrections(db)],
  ["loadCompanies", (db) => loadCompanies(db)],
  [
    "loadUpcomingItems",
    (db) =>
      loadUpcomingItems(
        db,
        { companies: [], keywords: ["report"] },
        "2026-12-04",
        1,
      ),
  ],
  [
    "loadItems",
    (db) =>
      loadItems(
        db,
        {
          companies: [],
          forms: [],
          statuses: ["pending"],
          keywords: ["report"],
          sort: "latest",
        },
        "2026-12-06",
      ),
  ],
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

describe("withDb", () => {
  const env = { HYPERDRIVE: { connectionString: "postgres://x" } } as never;
  function setup() {
    const destroy = vi.fn(async () => {});
    const waitUntil = vi.fn();
    const make = vi.fn(() => ({ destroy }) as never);
    return {
      destroy,
      waitUntil,
      make,
      cf: { env, ctx: { waitUntil } as never },
    };
  }

  it("returns the read's value and schedules the client's closing", async () => {
    const { destroy, waitUntil, make, cf } = setup();
    expect(await withDb(cf, async () => 42, make)).toBe(42);
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(waitUntil).toHaveBeenCalledTimes(1);
  });

  it("schedules the closing when the read throws, and rethrows", async () => {
    const { destroy, waitUntil, make, cf } = setup();
    await expect(
      withDb(
        cf,
        async () => {
          throw new Error("boom");
        },
        make,
      ),
    ).rejects.toThrow("boom");
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(waitUntil).toHaveBeenCalledTimes(1);
  });

  it("schedules the closing when the read times out", async () => {
    vi.useFakeTimers();
    const { destroy, waitUntil, make, cf } = setup();
    const pending = withDb(cf, (db) => loadBallot(db, "2026-12-04", 1), make);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await pending).toEqual({ ok: false, reason: "unavailable" });
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(waitUntil).toHaveBeenCalledTimes(1);
  });

  it("a failing close never surfaces", async () => {
    const waitUntil = vi.fn();
    const make = vi.fn(
      () => ({ destroy: async () => Promise.reject(new Error("x")) }) as never,
    );
    expect(
      await withDb({ env, ctx: { waitUntil } as never }, async () => 1, make),
    ).toBe(1);
    await expect(waitUntil.mock.calls[0]?.[0]).resolves.toBeUndefined();
  });
});

describe("ITEM_ORDER", () => {
  it("strips non-digits (\\D), so numbers like 4A never break the cast", () => {
    const compiled = sql`select ${ITEM_ORDER}`.compile(refused);
    expect(compiled.sql).toContain(
      String.raw`regexp_replace(number, '\D', '', 'g')`,
    );
  });
});
