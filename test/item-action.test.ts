import { beforeEach, describe, expect, it, vi } from "vitest";

// The item route's report action over stubbed reads and a stubbed submitReport.
const submitReport = vi.fn();
const loadItem = vi.fn();
const withDb = vi.fn(async (_cf: unknown, run: (db: unknown) => unknown) =>
  run({}),
);
vi.mock("../app/server/ballot", async (importOriginal) => {
  const real = await importOriginal<typeof import("../app/server/ballot")>();
  return {
    ...real,
    withDb: (cf: unknown, run: (db: unknown) => unknown) => withDb(cf, run),
    loadItem: (...args: unknown[]) => loadItem(...args),
  };
});
vi.mock("../app/server/reports", async (importOriginal) => {
  const real = await importOriginal<typeof import("../app/server/reports")>();
  return {
    ...real,
    submitReport: (...args: unknown[]) => submitReport(...args),
  };
});

const { action, headers } = await import("../app/routes/item");

type Result = {
  data: Record<string, unknown>;
  init: { status?: number; headers?: Record<string, string> } | null;
};

const URL_ = "https://openboardroom.org/company/COST/2026-01-15/4";
const env = {
  HYPERDRIVE: { connectionString: "ro" },
  HYPERDRIVE_REPORT: { connectionString: "report" },
  REPORT_LIMITER: { limit: async () => ({ success: true }) },
  TURNSTILE_SECRET_KEY: "secret",
};

const good = {
  part: "board_argument",
  body: "The board's argument leaves out the vote standard.",
  source: "",
  "cf-turnstile-response": "tok",
};

async function post(
  fields: Record<string, string> = good,
  headers: Record<string, string> = { Origin: "https://openboardroom.org" },
): Promise<Result | Response> {
  const body = new URLSearchParams(fields);
  const context = { get: () => ({ env, ctx: { waitUntil() {} } }) };
  return (await action({
    request: new Request(URL_, {
      method: "POST",
      body,
      headers: { "CF-Connecting-IP": "203.0.113.9", ...headers },
    }),
    context,
    params: {
      ticker: "COST",
      meetingDate: "2026-01-15",
      number: "4",
    },
  } as never)) as unknown as Result | Response;
}

describe("item report action", () => {
  beforeEach(() => {
    submitReport.mockReset();
    loadItem.mockReset();
    withDb.mockClear();
    loadItem.mockResolvedValue({ ok: true, value: { item: { id: "42" } } });
  });

  it("refuses a cross-site Origin with 403 and does not submit", async () => {
    const r = (await post(good, { Origin: "https://evil.example" })) as Result;
    expect(r.init?.status).toBe(403);
    expect(r.init?.headers?.["Cache-Control"]).toBe("no-store");
    expect(submitReport).not.toHaveBeenCalled();
  });

  it("refuses a missing Origin", async () => {
    const r = (await post(good, {})) as Result;
    expect(r.init?.status).toBe(403);
    expect(submitReport).not.toHaveBeenCalled();
  });

  it("gives 400 with errors and the reader's values for invalid fields", async () => {
    const r = (await post({
      ...good,
      body: "short",
      source: "http://x",
    })) as Result;
    expect(r.init?.status).toBe(400);
    expect(r.init?.headers?.["Cache-Control"]).toBe("no-store");
    expect(r.data.errors).toMatchObject({
      body: expect.any(String),
      source: expect.any(String),
    });
    expect(r.data.values).toEqual({
      part: "board_argument",
      body: "short",
      source: "http://x",
    });
    expect(submitReport).not.toHaveBeenCalled();
  });

  it.each([
    ["rate_limited", 429],
    ["invalid_token", 400],
    ["not_found", 404],
    ["busy", 503],
    ["unavailable", 503],
  ])("maps %s to %i, uncached, keeping the values", async (outcome, status) => {
    submitReport.mockResolvedValue(outcome);
    const r = (await post()) as Result;
    expect(r.init?.status).toBe(status);
    expect(r.init?.headers?.["Cache-Control"]).toBe("no-store");
    expect(r.data.values).toMatchObject({ body: good.body });
    expect(typeof r.data.message).toBe("string");
  });

  it("says the flood copy for busy", async () => {
    submitReport.mockResolvedValue("busy");
    const r = (await post()) as Result;
    expect(r.data.message).toBe(
      "We can't take more reports right now. Please try again later.",
    );
  });

  it("passes the server-resolved item id and the client key", async () => {
    submitReport.mockResolvedValue("sent");
    await post({ ...good, itemId: "999" });
    const [, input, key] = submitReport.mock.calls[0] as [
      unknown,
      { itemId: number },
      string,
    ];
    expect(input.itemId).toBe(42);
    expect(key).toBe("203.0.113.9");
  });

  it("redirects with 303 to the item URL plus ?reported=1, uncached", async () => {
    submitReport.mockResolvedValue("sent");
    const r = (await post()) as Response;
    expect(r.status).toBe(303);
    expect(r.headers.get("Location")).toBe(
      "/company/COST/2026-01-15/4?reported=1",
    );
    expect(r.headers.get("Cache-Control")).toBe("no-store");
  });

  it("gives 404 for an unknown item without submitting", async () => {
    loadItem.mockResolvedValue({ ok: true, value: null });
    const r = (await post()) as Result;
    expect(r.init?.status).toBe(404);
    expect(r.init?.headers?.["Cache-Control"]).toBe("no-store");
    expect(submitReport).not.toHaveBeenCalled();
  });

  it("gives 503 when the item can't be read", async () => {
    loadItem.mockResolvedValue({ ok: false, reason: "unavailable" });
    const r = (await post()) as Result;
    expect(r.init?.status).toBe(503);
    expect(submitReport).not.toHaveBeenCalled();
  });

  it("opens both database clients through withDb", async () => {
    submitReport.mockResolvedValue("sent");
    await post();
    const envs = withDb.mock.calls.map(
      (c) =>
        (c[0] as { env: Record<string, { connectionString: string }> }).env,
    );
    expect(envs.map((e) => e.HYPERDRIVE?.connectionString).sort()).toEqual([
      "report",
      "ro",
    ]);
  });
});

describe("item route headers()", () => {
  const args = (loaderHeaders: Headers, actionHeaders: Headers) =>
    ({ loaderHeaders, actionHeaders }) as never;

  it("sends the action's no-store when the action ran", () => {
    // On an action request the loader doesn't run, so loaderHeaders is empty.
    const out = headers(
      args(new Headers(), new Headers({ "Cache-Control": "no-store" })),
    );
    expect(new Headers(out).get("Cache-Control")).toBe("no-store");
  });

  it("still sends the loader's headers for a page view", () => {
    const out = headers(
      args(
        new Headers({ "Cache-Control": "public, max-age=60" }),
        new Headers(),
      ),
    );
    expect(new Headers(out).get("Cache-Control")).toBe("public, max-age=60");
  });
});
