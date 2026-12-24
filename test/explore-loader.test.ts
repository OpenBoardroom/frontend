import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CompanyList } from "../app/components/CompanyList";

// The Explore loader over stubbed reads: the company list answers, and the
// proposal query's answer is set per test.
const loadItems = vi.fn();
const COMPANY = (i: number) => ({
  ticker: `C${String(i).padStart(2, "0")}`,
  name: `Company ${i}`,
  meetingDate: "2027-04-01",
  kind: "annual",
  itemCount: 3,
  label: null,
});
// The default stub; a test may replace it before loading.
let explore: unknown = {
  ok: true,
  value: {
    rows: [],
    companies: [{ ticker: "COST", name: "Costco Wholesale" }],
  },
};
vi.mock("../app/server/ballot", async (importOriginal) => {
  const real = await importOriginal<typeof import("../app/server/ballot")>();
  return {
    ...real,
    withDb: (_cf: unknown, run: (db: unknown) => unknown) => run({}),
    loadExplore: async () => explore,
    loadItems: (...args: unknown[]) => loadItems(...args),
  };
});

const { loader, meta } = await import("../app/routes/explore");

type Loaded = {
  data: Record<string, unknown>;
  init: { status?: number; headers?: Record<string, string> } | null;
};

async function load(path: string): Promise<Loaded> {
  const context = { get: () => ({ env: {}, ctx: { waitUntil() {} } }) };
  return (await loader({
    request: new Request(`https://openboardroom.org${path}`),
    context,
    params: {},
  } as never)) as unknown as Loaded;
}

describe("Explore loader", () => {
  beforeEach(() => loadItems.mockReset());

  it("shows Unavailable, uncached, when the proposal query fails", async () => {
    loadItems.mockResolvedValue({ ok: false, error: "timeout" });
    const r = await load("/explore?keyword=report");
    expect(r.init?.status).toBe(503);
    expect(r.data.unavailable).toBe(true);
    expect(r.init?.headers?.["Cache-Control"]).toBe("no-store");
  });

  it("says the keyword limit is reached, uncached, without redirecting", async () => {
    loadItems.mockResolvedValue({ ok: true, value: { rows: [], more: false } });
    const five = ["aa", "bb", "cc", "dd", "ee"]
      .map((k) => `keyword=${k}`)
      .join("&");
    const r = await load(`/explore?${five}&q=ff`);
    expect(r.data.keywordsFull).toBe(true);
    expect(r.init?.headers?.["Cache-Control"]).toBe("no-store");
  });

  describe("with 60 companies (spec 2026-12-18 §5)", () => {
    const sixty = Array.from({ length: 60 }, (_, i) => COMPANY(i + 1));
    beforeEach(() => {
      explore = {
        ok: true,
        value: {
          rows: sixty,
          companies: sixty.map(({ ticker, name }) => ({ ticker, name })),
        },
      };
    });

    it("unfiltered company listing stops at 50", async () => {
      const r = await load("/explore");
      expect((r.data.rows as unknown[]).length).toBe(50);
      expect(r.data.more).toBe(true);
      expect((r.data.companies as unknown[]).length).toBe(60);
    });

    it("a company filter reaches a company past 50", async () => {
      const r = await load("/explore?company=C60");
      expect(r.data.rows).toEqual([sixty[59]]);
      expect(r.data.more).toBe(false);
    });

    it("says how to see the others only when the list is cut", () => {
      const page = (more: boolean) =>
        renderToStaticMarkup(
          createElement(
            MemoryRouter,
            null,
            createElement(CompanyList, { rows: [COMPANY(1)], more }),
          ),
        );
      const note =
        "Showing the 50 companies with the latest filings. Add a company to see others.";
      expect(page(true)).toContain(note);
      expect(page(false)).not.toContain(note);
    });
  });
});

describe("Explore titles", () => {
  const title = (data: unknown) =>
    (meta({ data } as never) as { title?: string }[]).find((m) => m.title)
      ?.title;
  it("names the tags, and is plain without any", () => {
    expect(
      title({
        unavailable: false,
        filters: {
          companies: ["AAPL"],
          forms: ["results"],
          statuses: [],
          keywords: [],
          sort: "latest",
        },
      }),
    ).toBe("Explore: AAPL, Results · OpenBoardroom");
    expect(title(undefined)).toBe("Explore · OpenBoardroom");
    expect(title({ unavailable: true })).toBe("Explore · OpenBoardroom");
  });
});
