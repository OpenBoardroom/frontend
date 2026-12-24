import { beforeEach, describe, expect, it, vi } from "vitest";

// The Ballot loader over stubbed reads: 120 upcoming meetings by default.
const loadBallot = vi.fn();
const loadCompanies = vi.fn();
const loadUpcomingItems = vi.fn();
const opened = vi.fn();
vi.mock("../app/server/ballot", async (importOriginal) => {
  const real = await importOriginal<typeof import("../app/server/ballot")>();
  return {
    ...real,
    withDb: (_cf: unknown, run: (db: unknown) => unknown) => {
      opened();
      return run({});
    },
    loadBallot: (...args: unknown[]) => loadBallot(...args),
    loadCompanies: (...args: unknown[]) => loadCompanies(...args),
    loadUpcomingItems: (...args: unknown[]) => loadUpcomingItems(...args),
  };
});
const COMPANIES = [
  { ticker: "AAPL", name: "Apple" },
  { ticker: "FIXT", name: "Fixture Upcoming" },
];
beforeEach(() => {
  loadBallot.mockReset();
  loadUpcomingItems.mockReset();
  loadCompanies.mockReset();
  opened.mockReset();
  loadCompanies.mockResolvedValue({ ok: true, value: COMPANIES });
  loadUpcomingItems.mockResolvedValue({
    ok: true,
    value: { rows: [], total: 0 },
  });
});
const { loader, meta } = await import("../app/routes/ballot");

type Loaded = {
  data: Record<string, unknown> & { page: number; pages: number };
  init?: { status?: number; headers?: Record<string, string> };
};

async function load(path: string) {
  if (!loadBallot.getMockImplementation()) {
    loadBallot.mockResolvedValue({
      ok: true,
      value: { rows: [], total: 120 },
    });
  }
  const context = { get: () => ({ env: {}, ctx: { waitUntil() {} } }) };
  try {
    return (await loader({
      request: new Request(`https://openboardroom.org${path}`),
      context,
      params: {},
    } as never)) as unknown as Loaded;
  } catch (thrown) {
    return thrown as Response;
  }
}

describe("Ballot loader paging", () => {
  it("reads the page and counts three pages of 50", async () => {
    const r = (await load("/ballot?page=2")) as {
      data: { page: number; pages: number };
    };
    expect(loadBallot).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.any(String),
      2,
      [],
    );
    expect(r.data.page).toBe(2);
    expect(r.data.pages).toBe(3);
  });

  it.each(["", "?page=0", "?page=-1", "?page=abc", "?page=1.5"])(
    "treats %s as the first page",
    async (qs) => {
      await load(`/ballot${qs}`);
      expect(loadBallot).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.any(String),
        1,
        [],
      );
    },
  );

  it("sends a page past the end to the last page", async () => {
    const r = (await load("/ballot?page=9")) as Response;
    expect(r.status).toBe(302);
    expect(r.headers.get("Location")).toBe("/ballot?page=3");
    // The last page moves as the season fills, so the redirect isn't cached.
    expect(r.headers.get("Cache-Control")).not.toMatch(/public/);
  });

  it("sends any huge page number to the last page too", async () => {
    const r = (await load("/ballot?page=10000000000")) as Response;
    expect(r.status).toBe(302);
    expect(r.headers.get("Location")).toBe("/ballot?page=3");
  });
});

describe("Ballot page titles", () => {
  const title = (page: number) =>
    (
      meta({ data: { rows: [], page, pages: 3 } } as never) as {
        title?: string;
      }[]
    ).find((m) => m.title)?.title;

  it("names the page after the first, so each page's title differs", () => {
    expect(title(1)).toBe("Ballot · OpenBoardroom");
    expect(title(2)).toBe("Ballot, page 2 · OpenBoardroom");
  });

  it("names the tags, so filtered pages differ in tabs and history", () => {
    const filtered = (page: number) =>
      (
        meta({
          data: {
            rows: [],
            page,
            pages: 3,
            filters: { companies: ["AAPL"], keywords: ["climate"] },
          },
        } as never) as { title?: string }[]
      ).find((m) => m.title)?.title;
    expect(filtered(1)).toBe("Ballot: AAPL, “climate” · OpenBoardroom");
    expect(filtered(2)).toBe("Ballot: AAPL, “climate”, page 2 · OpenBoardroom");
  });
});

describe("Ballot search (spec 2026-12-23)", () => {
  const PUBLIC = "public, max-age=60, s-maxage=300";
  const loc = (r: unknown) => (r as Response).headers.get("Location");

  it("narrows meetings to a known company, cached", async () => {
    const r = (await load("/ballot?company=aapl")) as Loaded;
    expect(loadBallot).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.any(String),
      1,
      ["AAPL"],
    );
    expect(r.init?.headers?.["Cache-Control"]).toBe(PUBLIC);
    expect(r.data.tagged).toEqual([{ ticker: "AAPL", name: "Apple" }]);
  });

  it.each(["/ballot", "/ballot?keyword=report"])(
    "opens one database client for %s",
    async (path) => {
      await load(path);
      expect(opened).toHaveBeenCalledTimes(1);
    },
  );

  it("drops a company tag that names no published company", async () => {
    await load("/ballot?company=ZZZZ");
    expect(loadBallot).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.any(String),
      1,
      [],
    );
  });

  it("lists upcoming proposals for a keyword, not meetings", async () => {
    const r = (await load("/ballot?keyword=report&company=AAPL")) as Loaded;
    expect(loadUpcomingItems).toHaveBeenLastCalledWith(
      expect.anything(),
      { companies: ["AAPL"], keywords: ["report"] },
      expect.any(String),
      1,
    );
    expect(loadBallot).not.toHaveBeenCalled();
    expect(r.data.items).toEqual([]);
    expect(r.data.rows).toBeNull();
  });

  it("turns typed text into a tag, uncached", async () => {
    const r = await load("/ballot?q=apple");
    expect((r as Response).status).toBe(302);
    expect(loc(r)).toBe("/ballot?company=AAPL");
    expect((r as Response).headers.get("Cache-Control")).toBe("no-store");
    expect(loc(await load("/ballot?q=proxy"))).toBe("/ballot?keyword=proxy");
  });

  it("goes back to the first page when a tag is added", async () => {
    expect(loc(await load("/ballot?company=AAPL&page=2&q=Climate"))).toBe(
      "/ballot?company=AAPL&keyword=Climate",
    );
  });

  it("says so, uncached, on too-short text or a sixth keyword", async () => {
    const short = (await load("/ballot?q=a")) as Loaded;
    expect(short.data.tooShort).toBe(true);
    expect(short.init?.headers?.["Cache-Control"]).toBe("no-store");
    const five = ["aa", "bb", "cc", "dd", "ee"]
      .map((k) => `keyword=${k}`)
      .join("&");
    const full = (await load(`/ballot?${five}&q=ff`)) as Loaded;
    expect(full.data.keywordsFull).toBe(true);
  });

  it("keeps the tags when a page past the end goes back", async () => {
    loadUpcomingItems.mockResolvedValue({
      ok: true,
      value: { rows: [], total: 60 },
    });
    expect(loc(await load("/ballot?keyword=report&page=5"))).toBe(
      "/ballot?keyword=report&page=2",
    );
  });

  it.each([
    [
      "the company list, with a company tag",
      () => loadCompanies,
      "/ballot?company=AAPL",
    ],
    [
      "the company list, with typed text",
      () => loadCompanies,
      "/ballot?q=apple",
    ],
    ["the proposal search", () => loadUpcomingItems, "/ballot?keyword=report"],
  ])("is unavailable, uncached, when %s fails", async (_n, which, path) => {
    which().mockResolvedValue({ ok: false, reason: "unavailable" });
    const r = (await load(path)) as Loaded;
    expect(r.init?.status).toBe(503);
    expect(r.init?.headers?.["Cache-Control"]).toBe("no-store");
  });

  it.each(["/ballot", "/ballot?keyword=report"])(
    "still lists %s, uncached and without suggestions, when only the company list fails",
    async (path) => {
      loadCompanies.mockResolvedValue({ ok: false, reason: "unavailable" });
      const r = (await load(path)) as Loaded;
      expect(r.init?.status).toBeUndefined();
      expect(r.data.companies).toEqual([]);
      expect(r.init?.headers?.["Cache-Control"]).toBe("no-store");
    },
  );

  it("gives a filtered page its own canonical address, without the page", () => {
    const tags = (
      meta({
        data: {
          rows: [],
          page: 2,
          pages: 3,
          filters: { companies: ["AAPL"], keywords: [] },
        },
      } as never) as { tagName?: string; href?: string }[]
    ).find((m) => m.tagName === "link");
    expect(tags?.href).toBe("https://openboardroom.org/ballot?company=AAPL");
  });
});
