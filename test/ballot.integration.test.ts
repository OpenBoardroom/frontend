import { afterAll, describe, expect, it } from "vitest";
import { itemStatus } from "../app/lib/ballot";
import type { ExploreFilters, ItemHit, Status } from "../app/server/ballot";
import {
  loadBallot,
  loadCompanies,
  loadCompany,
  loadCorrections,
  loadExplore,
  loadItem,
  loadItems,
  loadUpcomingItems,
} from "../app/server/ballot";
import { createDb } from "../app/server/db/client";

// Runs against the seeded database (scripts/e2e-db.sh) as `web_ro`. Not
// TEST_DATABASE_URL: CI's schema job sets that against an unseeded database.
const url = (
  globalThis as { process?: { env: Record<string, string | undefined> } }
).process?.env.BALLOT_TEST_DATABASE_URL;

async function value<T>(p: Promise<{ ok: boolean } | { ok: true; value: T }>) {
  const r = (await p) as { ok: boolean; value?: T };
  expect(r.ok).toBe(true);
  return r.value as T;
}

describe.skipIf(!url)("ballot reads against the seed", () => {
  const db = createDb(url ?? "");
  afterAll(async () => {
    await db.destroy();
  });

  it("finds a company by ticker, in any case", async () => {
    const a = await value(loadCompany(db, "BRK-B"));
    const b = await value(loadCompany(db, "brk-b"));
    expect(a?.ticker).toBe("BRK-B");
    expect(b?.ticker).toBe("BRK-B");
    expect(a?.cik).toBe("0001067983");
    expect(a?.name).toBe("Berkshire Hathaway");
    expect(await value(loadCompany(db, "NOPE"))).toBeNull();
  });

  it("lists a company's meetings newest first with full items: texts, results and corrections", async () => {
    const c = await value(loadCompany(db, "COST"));
    expect(c?.meetings.map((m) => m.date)).toEqual(["2026-01-15"]);
    const items = c?.meetings[0]?.items ?? [];
    expect(items.map((i) => i.item.number)).toEqual(["1", "2", "3", "4"]);
    const four = items[3];
    expect(four?.corrections.map((c) => c.field)).toEqual(["lead_filer"]);
    expect(four?.texts.map((t) => t.kind).sort()).toEqual([
      "board_argument",
      "proponent_argument",
      "summary",
    ]);
    expect(four?.itemCount).toBe(4);
    expect(four?.meeting.date).toBe("2026-01-15");
    expect(four?.companyName).toBe(c?.name);
    expect(four?.results).toHaveLength(1);
    expect(four?.results[0]?.votes_for).toBe(4058782);
    expect(c?.meetings[0]?.resultsUrl).toContain("cost-20260115");
    const aapl = await value(loadCompany(db, "AAPL"));
    const director = aapl?.meetings[0]?.items.find(
      (i) => i.item.number === "1",
    );
    expect(director?.results.map((r) => r.nominee_name)).toEqual([
      "Wanda Austin",
      "Tim Cook",
      "Alex Gorsky",
    ]);
    const brk = await value(loadCompany(db, "BRK-B"));
    expect(
      brk?.meetings[0]?.items.find((i) => i.item.number === "3")?.item
        .has_pending_change,
    ).toBe(true);
  });

  it("returns Costco item 4 with three texts, one result and its correction", async () => {
    const i = await value(loadItem(db, "cost", "2026-01-15", "4"));
    expect(i?.cik).toBe("0000909832");
    expect(i?.item.title).toBe(
      "Report on Financial Risks and Costs of Climate Commitments",
    );
    expect(i?.texts).toHaveLength(3);
    expect(i?.results).toHaveLength(1);
    expect(i?.itemCount).toBe(4);
    expect(i?.corrections.map((c) => c.field)).toEqual(["lead_filer"]);
    expect(i?.meeting.date).toBe("2026-01-15");
  });

  it("puts nominees in position order and omits unapproved texts", async () => {
    const a = await value(loadItem(db, "AAPL", "2026-02-24", "1"));
    expect(a?.results.map((r) => r.nominee_name)).toEqual([
      "Wanda Austin",
      "Tim Cook",
      "Alex Gorsky",
    ]);
    const c = await value(loadItem(db, "COST", "2026-01-15", "2"));
    expect(c?.texts.map((t) => t.body)).toEqual([
      "Not yet checked: shown with its status.",
      "Shareholders are asked to ratify the Board's selection of the independent registered public accounting firm.",
    ]);
  });

  it("returns a pending text with its review status", async () => {
    const c = await value(loadItem(db, "COST", "2026-01-15", "2"));
    const board = c?.texts.find((t) => t.kind === "board_argument");
    expect(board?.reviewStatus).toBe("pending");
    expect(board?.origin).toBe("model");
    expect(c?.texts.find((t) => t.kind === "summary")?.reviewStatus).toBe(
      "approved",
    );
  });

  it("a newer pending version doesn't hide the approved text", async () => {
    const i = await value(loadItem(db, "COST", "2026-01-15", "4"));
    const summary = i?.texts.find((t) => t.kind === "summary");
    expect(summary?.body).toMatch(/^Shareholders are asked to vote/);
    expect(summary?.reviewStatus).toBe("approved");
    expect(JSON.stringify(i?.texts)).not.toContain("Pending revision hidden");
  });

  it("returns null for an unknown item", async () => {
    expect(await value(loadItem(db, "COST", "2026-01-15", "99"))).toBeNull();
    expect(await value(loadItem(db, "COST", "2020-01-01", "1"))).toBeNull();
  });

  it("lists upcoming meetings", async () => {
    const { rows, total } = await value(loadBallot(db, "2026-12-04", 1));
    expect(total).toBe(1);
    expect(rows).toEqual([
      expect.objectContaining({
        ticker: "FIXT",
        meetingDate: "2099-06-01",
        itemCount: 2,
      }),
    ]);
    // A page past the end is empty but still counts every meeting.
    expect(await value(loadBallot(db, "2026-12-04", 2))).toEqual({
      rows: [],
      total: 1,
    });
  });

  it("orders Explore by the latest filing, with labels", async () => {
    const r = await value(
      loadExplore(db, {
        companies: [],
        forms: [],
        statuses: [],
        keywords: [],
        sort: "latest",
      }),
    );
    expect(r.rows.map((x) => x.ticker)).toEqual([
      "FIXT",
      "BRK-B",
      "AAPL",
      "COST",
    ]);
    const labels = Object.fromEntries(
      r.rows.map((x) => [x.ticker, x.label?.text]),
    );
    // An 8-K/A with no earlier report amends nothing.
    expect(labels["BRK-B"]).toMatch(/^Results filed /);
    expect(labels.AAPL).toMatch(/^Results amended /);
    expect(labels.COST).toMatch(/^Results filed /);
    expect(labels.FIXT).toMatch(/^Proxy filed /);
    expect(r.rows.find((x) => x.ticker === "COST")?.itemCount).toBe(4);
    expect(r.rows.find((x) => x.ticker === "COST")?.kind).toBe("annual");
    expect(r.companies.map((c) => c.ticker)).toEqual([
      "AAPL",
      "BRK-B",
      "COST",
      "FIXT",
    ]);
  });

  it("leaves out companies without results when only results are chosen", async () => {
    const r = await value(
      loadExplore(db, {
        companies: [],
        forms: ["results"],
        statuses: [],
        keywords: [],
        sort: "latest",
      }),
    );
    expect(r.rows.map((x) => x.ticker)).not.toContain("FIXT");
    expect(r.rows).toHaveLength(3);
    expect(r.rows.every((x) => x.label?.text.startsWith("Results"))).toBe(true);
  });

  it("filters by company and sorts A to Z", async () => {
    const one = await value(
      loadExplore(db, {
        companies: ["aapl"],
        forms: [],
        statuses: [],
        keywords: [],
        sort: "latest",
      }),
    );
    expect(one.rows.map((x) => x.ticker)).toEqual(["AAPL"]);
    const az = await value(
      loadExplore(db, {
        companies: [],
        forms: [],
        statuses: [],
        keywords: [],
        sort: "az",
      }),
    );
    expect(az.rows.map((x) => x.name)).toEqual(
      [...az.rows.map((x) => x.name)].sort(),
    );
  });

  it("lists corrections newest first", async () => {
    const rows = await value(loadCorrections(db));
    expect(rows.map((r) => r.field)).toEqual(["nominees", "lead_filer"]);
    expect(rows[0]?.cik).toBe("0000320193");
    expect(rows[0]?.ticker).toBe("AAPL");
  });

  const T = "2026-12-06";
  const none: ExploreFilters = {
    companies: [],
    forms: [],
    statuses: [],
    keywords: [],
    sort: "latest",
  };
  const ids = (r: { rows: ItemHit[] }) =>
    r.rows.map((h) => `${h.ticker} ${h.number}`);
  const items = async (f: Partial<ExploreFilters>) =>
    value(loadItems(db, { ...none, ...f }, T));

  it("finds titles with a word starting with the text, newest meeting first", async () => {
    const r = await items({ keywords: ["costs"] });
    expect(ids(r)).toEqual(["AAPL 5", "COST 4"]);
    expect(r.more).toBe(false);
    const clima = await items({ keywords: ["clima"] });
    expect(clima.rows).toEqual([
      {
        ticker: "COST",
        companyName: "Costco Wholesale",
        meetingDate: "2026-01-15",
        number: "4",
        title: "Report on Financial Risks and Costs of Climate Commitments",
        withdrawn: false,
      },
    ]);
  });

  it("narrows to the given companies, in any case", async () => {
    expect(
      ids(await items({ keywords: ["COSTS"], companies: ["COST"] })),
    ).toEqual(["COST 4"]);
  });

  it("matches only where a word starts", async () => {
    // "Climate", "Related": inside words, so no longer found.
    expect((await items({ keywords: ["limate"] })).rows).toEqual([]);
    expect((await items({ keywords: ["elated"] })).rows).toEqual([]);
    // "s and costs" starts inside "Risks".
    expect((await items({ keywords: ["s and costs"] })).rows).toEqual([]);
    expect(ids(await items({ keywords: ["costs of"] }))).toEqual(["COST 4"]);
  });

  it("treats a hyphen as a word break", async () => {
    // "Advisory Vote on the Frequency of Say-on-Pay Votes"
    const pay = ids(await items({ keywords: ["pay"] }));
    expect(pay.length).toBeGreaterThan(0);
    expect(ids(await items({ keywords: ["-pay"] }))).toEqual(pay);
  });

  it("treats regular-expression characters literally", async () => {
    for (const k of [
      "c.imate",
      "clim.*",
      "costs?",
      "risks|china",
      "[c]limate",
      "^report",
      "report$",
      "\\mreport",
      "(report)",
      "re{1}port",
    ]) {
      expect((await items({ keywords: [k] })).rows, k).toEqual([]);
    }
  });

  it("handles a 200-character keyword", async () => {
    expect((await items({ keywords: ["r".repeat(200)] })).rows).toEqual([]);
  });

  it("searches wildcards literally", async () => {
    expect((await items({ keywords: ["__"] })).rows).toEqual([]);
    expect((await items({ keywords: ["%%"] })).rows).toEqual([]);
  });

  it("orders items numerically within a meeting, newest meeting first", async () => {
    expect(ids(await items({ keywords: ["report"] }))).toEqual([
      "BRK-B 2",
      "BRK-B 4",
      "AAPL 5",
      "COST 4",
    ]);
  });

  it("bounds keywords by status and by the Results filing type", async () => {
    const closed = ["BRK-B 4", "AAPL 5", "COST 4"];
    expect(
      ids(await items({ keywords: ["report"], statuses: ["closed"] })),
    ).toEqual(closed);
    expect(
      ids(await items({ keywords: ["report"], forms: ["results"] })),
    ).toEqual(closed);
    expect(
      ids(await items({ keywords: ["report"], forms: ["proxy"] })),
    ).toHaveLength(4);
    expect(
      ids(await items({ keywords: ["report"], forms: ["proxy", "results"] })),
    ).toHaveLength(4);
  });

  it("lists a status alone, and needs every keyword", async () => {
    expect(ids(await items({ statuses: ["withdrawn"] }))).toEqual(["BRK-B 2"]);
    expect(ids(await items({ keywords: ["report", "costs"] }))).toEqual([
      "AAPL 5",
      "COST 4",
    ]);
  });

  it("a meeting today is active, and pending the day after", async () => {
    const at = async (statuses: Status[], today: string) =>
      ids(
        await value(
          loadItems(db, { ...none, statuses, companies: ["COST"] }, today),
        ),
      );
    const first = ["COST 1", "COST 2", "COST 3"];
    expect(await at(["active"], "2026-01-15")).toEqual(first);
    expect(await at(["pending"], "2026-01-15")).toEqual([]);
    expect(await at(["pending"], "2026-01-16")).toEqual(first);
  });

  it("agrees with itemStatus for every seeded item and status", async () => {
    const all: { key: string; status: string }[] = [];
    for (const t of ["COST", "AAPL", "BRK-B", "FIXT"]) {
      const c = await value(loadCompany(db, t));
      for (const m of c?.meetings ?? []) {
        for (const i of m.items) {
          all.push({
            key: `${t} ${i.item.number}`,
            status: itemStatus(
              i.item.status ?? "",
              i.results.length > 0,
              m.date,
              T,
            ),
          });
        }
      }
    }
    for (const st of ["withdrawn", "active", "pending", "closed"] as const) {
      const got = ids(await items({ statuses: [st] })).sort();
      const want = all
        .filter((a) => a.status === st)
        .map((a) => a.key)
        .sort();
      expect(got, st).toEqual(want);
      expect(want.length, st).toBeGreaterThan(0);
    }
  });

  const report = { companies: [], keywords: ["Report"] };
  it("lists upcoming proposals soonest first, withdrawn ones marked", async () => {
    const { rows, total } = await value(
      loadUpcomingItems(db, report, "2026-01-01", 1),
    );
    expect(total).toBe(4);
    expect(rows.map((r) => [r.ticker, r.number, r.withdrawn])).toEqual([
      ["COST", "4", false],
      ["AAPL", "5", false],
      ["BRK-B", "2", true],
      ["BRK-B", "4", false],
    ]);
    expect(rows[0]).toMatchObject({
      meetingDate: "2026-01-15",
      title: "Report on Financial Risks and Costs of Climate Commitments",
    });
  });

  it("leaves out meetings before today, narrows by company, and pages", async () => {
    const later = await value(loadUpcomingItems(db, report, "2026-03-01", 1));
    expect(later.rows.map((r) => [r.ticker, r.number])).toEqual([
      ["BRK-B", "2"],
      ["BRK-B", "4"],
    ]);
    expect(later.total).toBe(2);
    const brk = await value(
      loadUpcomingItems(
        db,
        { companies: ["BRK-B"], keywords: ["Election"] },
        "2026-01-01",
        1,
      ),
    );
    expect(brk.rows.map((r) => [r.ticker, r.number])).toEqual([["BRK-B", "1"]]);
    expect(await value(loadUpcomingItems(db, report, "2026-01-01", 2))).toEqual(
      { rows: [], total: 4 },
    );
  });

  it("narrows upcoming meetings to companies", async () => {
    const r = await value(loadBallot(db, "2026-01-01", 1, ["AAPL"]));
    expect(r.total).toBe(1);
    expect(r.rows.map((m) => m.ticker)).toEqual(["AAPL"]);
    expect((await value(loadBallot(db, "2026-01-01", 1))).total).toBe(4);
  });

  it("lists every published company by name, as Explore does", async () => {
    const cos = await value(loadCompanies(db));
    expect(cos.map((c) => c.ticker)).toEqual(["AAPL", "BRK-B", "COST", "FIXT"]);
    expect(cos).toEqual((await value(loadExplore(db, none))).companies);
  });

  it("words each upcoming meeting's proxy filing date", async () => {
    const { rows } = await value(loadBallot(db, "2026-12-04", 1));
    // Worded on the server, so the page and its hydration agree.
    expect(rows[0]?.proxyLabel).toBe("Proxy filed Apr 1, 2099");
  });

  it("marks Explore's withdrawn proposals", async () => {
    const r = await value(
      loadItems(db, { ...none, keywords: ["Report"] }, "2026-12-06"),
    );
    expect(r.rows.map((h) => [h.ticker, h.number, h.withdrawn])).toEqual([
      ["BRK-B", "2", true],
      ["BRK-B", "4", false],
      ["AAPL", "5", false],
      ["COST", "4", false],
    ]);
  });
});
