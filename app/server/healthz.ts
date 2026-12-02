import { type Kysely, sql } from "kysely";
import { type DbResult, dbFromEnv, query } from "./db/client";
import type { DB } from "./db/schema";

type HyperdriveEnv = { HYPERDRIVE?: { connectionString: string } };

const HEADERS = {
  "Cache-Control": "no-store",
  "content-type": "text/plain; charset=utf-8",
};

/**
 * `GET /healthz/db`: one cheap read of a public view, answered only `ok` (200)
 * or `unavailable` (503), never cached. Without a Hyperdrive binding the
 * database is unavailable by definition.
 */
export async function healthz(
  env: HyperdriveEnv,
  deps: {
    query?: (
      db: Kysely<DB>,
      run: (db: Kysely<DB>) => Promise<unknown>,
    ) => Promise<DbResult<unknown>>;
    db?: (env: { HYPERDRIVE: { connectionString: string } }) => Kysely<DB>;
  } = {},
): Promise<Response> {
  const binding = env.HYPERDRIVE;
  let result: DbResult<unknown> = { ok: false, reason: "unavailable" };
  if (binding) {
    const db = (deps.db ?? dbFromEnv)({ HYPERDRIVE: binding });
    result = await (deps.query ?? query)(db, (client) =>
      client
        .selectFrom("published_meetings")
        .select(sql<number>`1`.as("one"))
        .limit(1)
        .execute(),
    );
  }
  return result.ok
    ? new Response("ok", { status: 200, headers: HEADERS })
    : new Response("unavailable", { status: 503, headers: HEADERS });
}
