import { beforeEach, describe, expect, it, vi } from "vitest";

// The Explore loader over stubbed reads: the company list answers, and the
// proposal query's answer is set per test.
const loadItems = vi.fn();
vi.mock("../app/server/ballot", async (importOriginal) => {
  const real = await importOriginal<typeof import("../app/server/ballot")>();
  return {
    ...real,
    withDb: (_cf: unknown, run: (db: unknown) => unknown) => run({}),
    loadExplore: async () => ({
      ok: true,
      value: {
        rows: [],
        companies: [{ ticker: "COST", name: "Costco Wholesale" }],
      },
    }),
    loadItems: (...args: unknown[]) => loadItems(...args),
  };
});

const { loader } = await import("../app/routes/explore");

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
});
