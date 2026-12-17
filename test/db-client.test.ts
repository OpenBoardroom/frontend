import type { Kysely } from "kysely";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDb, dbFromEnv, query } from "../app/server/db/client";
import type { DB } from "../app/server/db/schema";

const db = {} as Kysely<DB>;

afterEach(() => {
  vi.useRealTimers();
});

describe("query", () => {
  it("returns ok with the value", async () => {
    const result = await query(
      db,
      async () => 42,
      3000,
      () => {},
    );
    expect(result).toEqual({ ok: true, value: 42 });
  });

  it("turns a thrown error into unavailable", async () => {
    const result = await query(
      db,
      async () => {
        throw new Error("connection refused");
      },
      3000,
      () => {},
    );
    expect(result).toEqual({ ok: false, reason: "unavailable" });
  });

  it("times out after timeoutMs", async () => {
    vi.useFakeTimers();
    const log = vi.fn();
    const pending = query(db, () => new Promise<number>(() => {}), 50, log);
    await vi.advanceTimersByTimeAsync(60);
    expect(await pending).toEqual({ ok: false, reason: "unavailable" });
    expect(log).toHaveBeenCalledWith("DatabaseTimeout");
  });

  it("logs only the error class, never its message", async () => {
    const log = vi.fn();
    await query(
      db,
      async () => {
        throw new Error(
          "could not connect to postgres://web_ro:secret@host/db",
        );
      },
      3000,
      log,
    );
    expect(log).toHaveBeenCalledWith("Error");
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret");
  });

  it("adds a Postgres error's SQLSTATE code, never its message", async () => {
    // A SQLSTATE names the failure (e.g. 42703 undefined column) without data.
    const log = vi.fn();
    await query(
      db,
      async () => {
        throw Object.assign(new Error("column secret_col does not exist"), {
          name: "PostgresError",
          code: "42703",
        });
      },
      3000,
      log,
    );
    expect(log).toHaveBeenCalledWith("PostgresError 42703");
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret");
  });

  it("ignores a code that isn't a SQLSTATE", async () => {
    const log = vi.fn();
    await query(
      db,
      async () => {
        throw Object.assign(new Error("x"), { code: "ECONNREFUSED secret" });
      },
      3000,
      log,
    );
    expect(log).toHaveBeenCalledWith("Error");
  });
});

describe("createDb", () => {
  it("builds a client without connecting", () => {
    const client = createDb("postgres://web_ro:pw@127.0.0.1:1/openboardroom");
    expect(typeof client.selectFrom).toBe("function");
  });

  it("dbFromEnv reads the Hyperdrive connection string", () => {
    const client = dbFromEnv({
      HYPERDRIVE: {
        connectionString: "postgres://web_ro:pw@127.0.0.1:1/openboardroom",
      },
    });
    expect(typeof client.selectFrom).toBe("function");
  });
});
