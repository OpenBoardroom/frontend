import type { Kysely } from "kysely";
import { DatabaseTimeout, DEFAULT_TIMEOUT_MS, query } from "./db/client";
import type { ReportDB as GeneratedReportDB } from "./db/report-schema";
import type { DB } from "./db/schema";

/** web_report may insert these four columns and nothing else, and cannot select. */
export type ReportDB = {
  reader_reports: Pick<
    GeneratedReportDB["reader_reports"],
    "ballot_item_id" | "part" | "body" | "source_url"
  >;
};

// Reader reports: validation, the Turnstile check, and the insert. Nothing here
// logs or stores the client key or the reader's text.

export type ReportPart =
  | "summary"
  | "proponent_argument"
  | "board_argument"
  | "facts";

export type ReportInput = {
  itemId: number;
  part: ReportPart;
  body: string;
  source: string | null;
  token: string;
};

type ReportField = "part" | "body" | "source" | "token";

const PARTS: readonly ReportPart[] = [
  "summary",
  "proponent_argument",
  "board_argument",
  "facts",
];
const BODY_MIN = 10;
const BODY_MAX = 2000;
const SOURCE_MAX = 500;

function text(form: FormData, name: string): string | null {
  const v = form.get(name);
  return typeof v === "string" ? v : null;
}

/** Validates the report form. Lengths count code points, as the database's checks do. */
export function parseReport(
  form: FormData,
  itemId: number,
):
  | { ok: true; value: ReportInput }
  | { ok: false; errors: Partial<Record<ReportField, string>> } {
  const errors: Partial<Record<ReportField, string>> = {};

  const part = text(form, "part");
  if (part === null || !PARTS.includes(part as ReportPart)) {
    errors.part = "Choose which part is wrong.";
  }

  const body = (text(form, "body") ?? "").trim();
  const bodyLength = Array.from(body).length;
  if (bodyLength < BODY_MIN || bodyLength > BODY_MAX) {
    errors.body = `Describe the problem in ${BODY_MIN} to ${BODY_MAX.toLocaleString("en-US")} characters.`;
  }

  const rawSource = (text(form, "source") ?? "").trim();
  const source = rawSource === "" ? null : rawSource;
  if (
    source !== null &&
    (!source.startsWith("https://") || Array.from(source).length > SOURCE_MAX)
  ) {
    errors.source = `A source must be a link starting with https:// and at most ${SOURCE_MAX} characters.`;
  }

  const token = text(form, "cf-turnstile-response") ?? "";
  if (token === "") errors.token = "Complete the anti-spam check.";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: { itemId, part: part as ReportPart, body, source, token },
  };
}

export type ReportOutcome =
  | "sent"
  | "rate_limited"
  | "invalid_token"
  | "not_found"
  | "busy"
  | "unavailable";

export type ReportDeps = {
  readDb: Kysely<DB>;
  reportDb: Kysely<ReportDB>;
  limiter: { limit(o: { key: string }): Promise<{ success: boolean }> };
  verify: (token: string) => Promise<boolean>;
};

/** The trigger's refusal when too many reports are open (SQLSTATE P0001). */
function isFloodBound(error: unknown): boolean {
  return (
    error instanceof Error && error.message.includes("report limit reached")
  );
}

/**
 * Applies one report in the action's order: rate limit, Turnstile, published
 * item (as `web_ro`), then insert (as `web_report`, which cannot read back, so
 * no `returning`). `clientKey` is used only for the limiter, never logged.
 */
export async function submitReport(
  deps: ReportDeps,
  input: ReportInput,
  clientKey: string,
): Promise<ReportOutcome> {
  try {
    const { success } = await deps.limiter.limit({ key: clientKey });
    if (!success) return "rate_limited";
  } catch (error) {
    // Fail closed: without the limiter the flood bound is gone.
    console.error(
      `report limiter failed: ${error instanceof Error ? error.name : typeof error}`,
    );
    return "unavailable";
  }

  if (!(await deps.verify(input.token))) return "invalid_token";

  if (!Number.isSafeInteger(input.itemId) || input.itemId < 1) {
    return "not_found";
  }
  const found = await query(deps.readDb, (db) =>
    db
      .selectFrom("published_ballot_items")
      .select("id")
      .where("id", "=", String(input.itemId))
      .executeTakeFirst(),
  );
  if (!found.ok) return "unavailable";
  if (!found.value) return "not_found";

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new DatabaseTimeout()), DEFAULT_TIMEOUT_MS);
  });
  try {
    await Promise.race([
      deps.reportDb
        .insertInto("reader_reports")
        .values({
          ballot_item_id: input.itemId,
          part: input.part,
          body: input.body,
          source_url: input.source,
        })
        .execute(),
      timeout,
    ]);
    return "sent";
  } catch (error) {
    if (isFloodBound(error)) return "busy";
    // Only the class: a driver's message can echo the report or a connection string.
    console.error(
      `report insert failed: ${error instanceof Error ? error.name : typeof error}`,
    );
    return "unavailable";
  } finally {
    clearTimeout(timer);
  }
}

const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const VERIFY_TIMEOUT_MS = 3000;

/**
 * Checks a Turnstile token with Cloudflare. Any failure (non-200, network
 * error, timeout, unreadable answer) is a refusal, never a pass. `remoteip` is
 * left out so the client's address isn't sent on.
 */
export function turnstileVerifier(
  secret: string,
  fetcher: typeof fetch = fetch,
): (token: string) => Promise<boolean> {
  return async (token) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), VERIFY_TIMEOUT_MS);
    try {
      const response = await fetcher(SITEVERIFY, {
        method: "POST",
        body: new URLSearchParams({ secret, response: token }),
        signal: controller.signal,
      });
      if (response.status !== 200) return false;
      const answer = (await response.json()) as { success?: unknown };
      return answer.success === true;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  };
}
