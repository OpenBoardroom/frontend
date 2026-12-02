import { type Kysely, sql } from "kysely";
import { type DbResult, dbFromEnv, query } from "./db/client";
import type { DB } from "./db/schema";

type HyperdriveEnv = { HYPERDRIVE?: { connectionString: string } };

const HEADERS = {
  "Cache-Control": "no-store",
  "content-type": "text/plain; charset=utf-8",
};

/**
 * The health check's read: a public view, plus `now()`. Hyperdrive doesn't
 * cache queries with volatile functions, so the check reaches the database
 * every time instead of answering from cache during an outage
 * (verify against Hyperdrive's caching docs).
 */
export function healthQuery(db: Kysely<DB>) {
  return db
    .selectFrom("published_meetings")
    .select(sql<Date>`now()`.as("checked_at"))
    .limit(1);
}

/**
 * `GET /healthz/db`: one uncached read of a public view, answered only `ok`
 * (200) or `unavailable` (503), never cached. Without a Hyperdrive binding the
 * database is unavailable by definition. The client is closed after the
 * response (`waitUntil`), so a timed-out read doesn't keep its connection.
 */
export async function healthz(
  env: HyperdriveEnv,
  deps: {
    query?: (
      db: Kysely<DB>,
      run: (db: Kysely<DB>) => Promise<unknown>,
    ) => Promise<DbResult<unknown>>;
    db?: (env: { HYPERDRIVE: { connectionString: string } }) => Kysely<DB>;
    waitUntil?: (promise: Promise<unknown>) => void;
  } = {},
): Promise<Response> {
  const binding = env.HYPERDRIVE;
  let result: DbResult<unknown> = { ok: false, reason: "unavailable" };
  if (binding) {
    const db = (deps.db ?? dbFromEnv)({ HYPERDRIVE: binding });
    try {
      result = await (deps.query ?? query)(db, (client) =>
        healthQuery(client).execute(),
      );
    } finally {
      const closing = db.destroy().catch(() => {});
      if (deps.waitUntil) deps.waitUntil(closing);
    }
  }
  return result.ok
    ? new Response("ok", { status: 200, headers: HEADERS })
    : new Response("unavailable", { status: 503, headers: HEADERS });
}
