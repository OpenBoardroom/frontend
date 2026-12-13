import type { Kysely } from "kysely";
import { describe, expect, it, vi } from "vitest";
import type { DB } from "../app/server/db/schema";
import {
  parseReport,
  type ReportDB,
  type ReportInput,
  submitReport,
  turnstileVerifier,
} from "../app/server/reports";

function form(fields: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

const good = {
  part: "summary",
  body: "This summary misstates the vote standard.",
  source: "https://www.sec.gov/Archives/x",
  "cf-turnstile-response": "tok",
};

describe("parseReport", () => {
  it.each(["summary", "proponent_argument", "board_argument", "facts"])(
    "accepts the part %s",
    (part) => {
      const r = parseReport(form({ ...good, part }), 7);
      expect(r).toEqual({
        ok: true,
        value: {
          itemId: 7,
          part,
          body: good.body,
          source: good.source,
          token: "tok",
        },
      });
    },
  );

  it("rejects a missing or unknown part", () => {
    const { part: _, ...rest } = good;
    expect(parseReport(form(rest), 1)).toMatchObject({
      ok: false,
      errors: { part: expect.any(String) },
    });
    expect(parseReport(form({ ...good, part: "other" }), 1).ok).toBe(false);
  });

  it("counts the body in code points, 10 to 2,000", () => {
    expect(parseReport(form({ ...good, body: "123456789" }), 1).ok).toBe(false);
    expect(parseReport(form({ ...good, body: "1234567890" }), 1).ok).toBe(true);
    expect(parseReport(form({ ...good, body: "😀".repeat(2000) }), 1).ok).toBe(
      true,
    );
    expect(
      parseReport(form({ ...good, body: "a".repeat(2001) }), 1),
    ).toMatchObject({
      ok: false,
      errors: { body: expect.any(String) },
    });
    expect(parseReport(form({ ...good, body: "😀".repeat(2001) }), 1).ok).toBe(
      false,
    );
  });

  it("rejects a non-https source and one over 500 characters", () => {
    expect(parseReport(form({ ...good, source: "http://x" }), 1)).toMatchObject(
      {
        ok: false,
        errors: { source: expect.any(String) },
      },
    );
    const long = `https://${"a".repeat(493)}`;
    expect(long.length).toBe(501);
    expect(parseReport(form({ ...good, source: long }), 1).ok).toBe(false);
    expect(
      parseReport(form({ ...good, source: `https://${"a".repeat(492)}` }), 1)
        .ok,
    ).toBe(true);
  });

  it("rejects a missing token", () => {
    const { "cf-turnstile-response": _, ...rest } = good;
    expect(parseReport(form(rest), 1)).toMatchObject({
      ok: false,
      errors: { token: expect.any(String) },
    });
  });

  it("trims the body and turns an empty source into null", () => {
    const r = parseReport(
      form({ ...good, body: `  ${good.body}\n `, source: "  " }),
      1,
    );
    expect(r).toMatchObject({
      ok: true,
      value: { body: good.body, source: null },
    });
  });

  it("treats a file upload as missing text", () => {
    const f = form(good);
    f.set("body", new File(["x"], "x.txt"));
    expect(parseReport(f, 1).ok).toBe(false);
  });
});

const input: ReportInput = {
  itemId: 5,
  part: "facts",
  body: "The vote standard is wrong.",
  source: null,
  token: "tok",
};

/** A fake Kysely: `published` rows for the read, `insert` behavior for the write. */
function fakes(opts: {
  published?: boolean;
  insert?: () => Promise<unknown>;
  limited?: boolean;
  valid?: boolean;
}) {
  const insertExecute = vi.fn(opts.insert ?? (async () => ({})));
  const values = vi.fn(() => ({ execute: insertExecute }));
  const reportDb = {
    insertInto: vi.fn(() => ({ values })),
  } as unknown as Kysely<ReportDB>;
  const readDb = {
    selectFrom: () => ({
      select: () => ({
        where: () => ({
          executeTakeFirst: async () =>
            opts.published === false ? undefined : { id: "5" },
        }),
      }),
    }),
  } as unknown as Kysely<DB>;
  const limiter = {
    limit: vi.fn(async () => ({ success: !opts.limited })),
  };
  const verify = vi.fn(async () => opts.valid !== false);
  return {
    deps: { readDb, reportDb, limiter, verify },
    values,
    limiter,
    verify,
    insertExecute,
  };
}

describe("submitReport", () => {
  it("is rate_limited when the limiter refuses, without verifying or inserting", async () => {
    const f = fakes({ limited: true });
    expect(await submitReport(f.deps, input, "1.2.3.4")).toBe("rate_limited");
    expect(f.limiter.limit).toHaveBeenCalledWith({ key: "1.2.3.4" });
    expect(f.verify).not.toHaveBeenCalled();
    expect(f.insertExecute).not.toHaveBeenCalled();
  });

  it("is invalid_token when verification fails", async () => {
    const f = fakes({ valid: false });
    expect(await submitReport(f.deps, input, "k")).toBe("invalid_token");
    expect(f.insertExecute).not.toHaveBeenCalled();
  });

  it("is not_found for an unpublished item", async () => {
    const f = fakes({ published: false });
    expect(await submitReport(f.deps, input, "k")).toBe("not_found");
    expect(f.insertExecute).not.toHaveBeenCalled();
  });

  it("is busy when the database says the report limit is reached", async () => {
    const f = fakes({
      insert: async () => {
        throw Object.assign(new Error("report limit reached"), {
          code: "P0001",
        });
      },
    });
    expect(await submitReport(f.deps, input, "k")).toBe("busy");
  });

  it("is unavailable for any other database error", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const f = fakes({
      insert: async () => {
        throw new Error("connection refused");
      },
    });
    expect(await submitReport(f.deps, input, "k")).toBe("unavailable");
    expect(JSON.stringify(log.mock.calls)).not.toContain(input.body);
    log.mockRestore();
  });

  it("is sent otherwise, inserting only the four columns", async () => {
    const f = fakes({});
    expect(await submitReport(f.deps, input, "k")).toBe("sent");
    expect(f.values).toHaveBeenCalledWith({
      ballot_item_id: 5,
      part: "facts",
      body: input.body,
      source_url: null,
    });
  });
});

describe("turnstileVerifier", () => {
  const ok = (body: unknown, status = 200) =>
    vi.fn(async () => new Response(JSON.stringify(body), { status }));

  it("is true on success and sends only secret and response", async () => {
    const fetcher = ok({ success: true });
    expect(await turnstileVerifier("sec", fetcher)("tok")).toBe(true);
    const [url, init] = fetcher.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    );
    expect(init.method).toBe("POST");
    const body = new URLSearchParams(String(init.body));
    expect(body.get("secret")).toBe("sec");
    expect(body.get("response")).toBe("tok");
    expect(body.has("remoteip")).toBe(false);
  });

  it("is false on success:false, a 500, a thrown fetch, or malformed JSON", async () => {
    expect(await turnstileVerifier("s", ok({ success: false }))("t")).toBe(
      false,
    );
    expect(await turnstileVerifier("s", ok({ success: true }, 500))("t")).toBe(
      false,
    );
    const thrower = vi.fn(async () => {
      throw new Error("net");
    });
    expect(await turnstileVerifier("s", thrower)("t")).toBe(false);
    const junk = vi.fn(async () => new Response("<html>", { status: 200 }));
    expect(await turnstileVerifier("s", junk)("t")).toBe(false);
  });

  it("is false on a timeout of 3,000 ms", async () => {
    vi.useFakeTimers();
    try {
      const hang = vi.fn(
        (_u: unknown, init?: RequestInit) =>
          new Promise<Response>((_, reject) => {
            init?.signal?.addEventListener("abort", () =>
              reject(new Error("aborted")),
            );
          }),
      );
      const p = turnstileVerifier("s", hang as unknown as typeof fetch)("t");
      await vi.advanceTimersByTimeAsync(2999);
      let settled = false;
      p.then(() => {
        settled = true;
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(await p).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
