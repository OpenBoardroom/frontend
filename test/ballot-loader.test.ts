import { describe, expect, it, vi } from "vitest";

// The Ballot loader over a stubbed read of 120 upcoming meetings.
const loadBallot = vi.fn();
vi.mock("../app/server/ballot", async (importOriginal) => {
  const real = await importOriginal<typeof import("../app/server/ballot")>();
  return {
    ...real,
    withDb: (_cf: unknown, run: (db: unknown) => unknown) => run({}),
    loadBallot: (...args: unknown[]) => loadBallot(...args),
  };
});
const { loader, meta } = await import("../app/routes/ballot");

async function load(path: string) {
  loadBallot.mockResolvedValue({ ok: true, value: { rows: [], total: 120 } });
  const context = { get: () => ({ env: {}, ctx: { waitUntil() {} } }) };
  try {
    return (await loader({
      request: new Request(`https://openboardroom.org${path}`),
      context,
      params: {},
    } as never)) as unknown as { data: { page: number; pages: number } };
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
});
