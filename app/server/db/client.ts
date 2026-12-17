import { Kysely } from "kysely";
import { PostgresJSDialect } from "kysely-postgres-js";
import postgres from "postgres";
import type { DB } from "./schema";

/**
 * A database read's result. Pages render `unavailable` as a plain notice and
 * never as an error, and never show stale numbers as current (spec BR-47).
 */
export type DbResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: "unavailable" };

/** Raised when a read takes longer than its timeout. */
export class DatabaseTimeout extends Error {
  override name = "DatabaseTimeout";
}

/** The longest a page waits for the database before saying it's unavailable. */
export const DEFAULT_TIMEOUT_MS = 3000;

/**
 * A typed client over postgres.js. It connects lazily, on the first query.
 * Hyperdrive pools connections itself, so prepared statements and type
 * fetching are off (verify against the current Hyperdrive docs).
 */
export function createDb<D = DB>(connectionString: string): Kysely<D> {
  const sql = postgres(connectionString, {
    max: 5,
    fetch_types: false,
    prepare: false,
  });
  return new Kysely<D>({ dialect: new PostgresJSDialect({ postgres: sql }) });
}

/** The client for this Worker's Hyperdrive binding (read-only, as `web_ro`). */
export function dbFromEnv(env: {
  HYPERDRIVE: { connectionString: string };
}): Kysely<DB> {
  return createDb(env.HYPERDRIVE.connectionString);
}

/**
 * The error's class, plus its SQLSTATE when it carries one. Never the message:
 * a driver's message can hold a connection string or data.
 */
function describeError(error: unknown): string {
  if (!(error instanceof Error)) return typeof error;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)
    ? `${error.name} ${code}`
    : error.name;
}

/**
 * Run one read, turning any failure or a timeout into `unavailable`. Only the
 * error's class and SQLSTATE are logged (`describeError`).
 */
export async function query<T>(
  db: Kysely<DB>,
  run: (db: Kysely<DB>) => Promise<T>,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
  log: (errorClass: string) => void = (errorClass) =>
    console.error(`database unavailable: ${errorClass}`),
): Promise<DbResult<T>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new DatabaseTimeout()), timeoutMs);
  });
  try {
    return { ok: true, value: await Promise.race([run(db), timeout]) };
  } catch (error) {
    log(describeError(error));
    return { ok: false, reason: "unavailable" };
  } finally {
    clearTimeout(timer);
  }
}
