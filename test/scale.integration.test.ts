import { afterAll, describe, expect, it } from "vitest";
import { parseExplore } from "../app/lib/explore";
import {
  loadBallot,
  loadCompany,
  loadExplore,
  loadItem,
  loadItems,
} from "../app/server/ballot";
import { createDb } from "../app/server/db/client";

// Page-query timings at S&P 500 scale (BR-76; spec 2026-12-18 §5): each loader's
// median of 5 runs must stay under 300 ms. Runs only against scripts/scale-db.sh,
// as web_ro, with SCALE_TEST_DATABASE_URL set; never in CI, where timings would
// measure the runner rather than the queries.
//
// Measured 2026-12-18 on a laptop, Postgres 17.12 in Docker (medians, ms):
// loadBallot soon 5, later 5; loadExplore 67; loadItems "climate" 4;
// loadCompany 15; loadItem 5. No query needed an index or a rewrite.
const url = (
  globalThis as { process?: { env: Record<string, string | undefined> } }
).process?.env.SCALE_TEST_DATABASE_URL;

const BUDGET_MS = 300;
const RUNS = 5;
const TODAY = "2027-03-01";
const filters = (qs: string) =>
  parseExplore(new URL(`https://openboardroom.org/explore${qs}`));

describe.skipIf(!url)("page queries at S&P 500 scale", () => {
  const db = createDb(url ?? "");
  afterAll(async () => {
    await db.destroy();
  });

  const loaders: [string, () => Promise<{ ok: boolean }>][] = [
    ["loadBallot soon", () => loadBallot(db, TODAY, "soon")],
    ["loadBallot later", () => loadBallot(db, TODAY, "later")],
    ["loadExplore", () => loadExplore(db, filters(""))],
    [
      "loadItems climate",
      () => loadItems(db, filters("?keyword=climate"), TODAY),
    ],
    ["loadCompany", () => loadCompany(db, "S250")],
    ["loadItem", () => loadItem(db, "S001", "2027-02-01", "1")],
  ];

  it("keeps every loader's median under the budget", async () => {
    const medians: Record<string, number> = {};
    for (const [name, run] of loaders) {
      const times: number[] = [];
      for (let i = 0; i < RUNS; i++) {
        const start = performance.now();
        const r = await run();
        times.push(performance.now() - start);
        expect(r.ok, name).toBe(true);
      }
      times.sort((a, b) => a - b);
      medians[name] = Math.round(times[Math.floor(RUNS / 2)] ?? Infinity);
    }
    console.table(medians);
    for (const [name, ms] of Object.entries(medians)) {
      expect(ms, name).toBeLessThan(BUDGET_MS);
    }
  });
});
