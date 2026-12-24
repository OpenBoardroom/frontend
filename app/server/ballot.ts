import {
  type Kysely,
  type Selectable,
  type SelectQueryBuilder,
  sql,
} from "kysely";
import {
  displayName,
  filingLabel,
  type ItemText,
  proxyLabel,
  type VoteResult,
} from "../lib/ballot";
import { titlePattern } from "../lib/explore";
import { type DbResult, dbFromEnv, query } from "./db/client";
import type {
  DB,
  PublicCorrections,
  PublishedBallotItems,
  PublishedItemTexts,
  PublishedVoteResults,
} from "./db/schema";

// Every read here goes through the published views and `public_corrections`,
// as `web_ro`, in a fixed number of statements per page (never one per row).

/**
 * Runs one page's reads on a fresh client, then closes it after the response
 * (`waitUntil`), whether the read answered, failed, or timed out, so a hung
 * read doesn't keep its connection (as `healthz` does).
 */
export async function withDb<T, D = DB>(
  cf: {
    env: { HYPERDRIVE: { connectionString: string } };
    ctx: { waitUntil: (promise: Promise<unknown>) => void };
  },
  run: (db: Kysely<D>) => Promise<T>,
  // The default suits only the read client (D = DB); other clients pass their own.
  makeDb: (env: {
    HYPERDRIVE: { connectionString: string };
  }) => Kysely<D> = dbFromEnv as unknown as (env: {
    HYPERDRIVE: { connectionString: string };
  }) => Kysely<D>,
): Promise<T> {
  const db = makeDb(cf.env);
  try {
    return await run(db);
  } finally {
    cf.ctx.waitUntil(db.destroy().catch(() => {}));
  }
}

/** Where a proposal stands: withdrawn, vote ahead, vote held but unreported, or reported. */
export type Status = "withdrawn" | "active" | "pending" | "closed";

/** Ballot's filters: no status or filing type, since every meeting is upcoming. */
export type BallotFilters = { companies: string[]; keywords: string[] };

export type ExploreFilters = {
  companies: string[];
  forms: ("proxy" | "results")[];
  statuses: Status[];
  /** Title text; an item's title must contain every one. */
  keywords: string[];
  sort: "latest" | "az";
};

export type ExploreRow = {
  ticker: string;
  name: string;
  label: { text: string; at: Date } | null;
  meetingDate: string;
  kind: string;
  itemCount: number;
};

export type ItemFields = Omit<Selectable<PublishedBallotItems>, "meeting_date">;

export type CompanyMeeting = {
  id: string;
  date: string;
  kind: string;
  time: string | null;
  format: string | null;
  proxyUrl: string | null;
  resultsUrl: string | null;
  /** Each item in full, as its own page loads it, for the item cards. */
  items: ItemPage[];
};

export type CompanyPage = {
  ticker: string;
  cik: string;
  name: string;
  meetings: CompanyMeeting[];
};

export type ItemCorrection = {
  id: string;
  field: string;
  before: unknown;
  after: unknown;
  reason: string;
  correctedAt: Date;
};

export type ItemPage = {
  ticker: string;
  cik: string;
  companyName: string;
  meeting: {
    id: string;
    date: string;
    kind: string;
    time: string | null;
    format: string | null;
    proxyUrl: string | null;
  };
  item: ItemFields;
  /** How many items the meeting has, for "Item 4 of 4". */
  itemCount: number;
  texts: ItemText[];
  results: VoteResult[];
  corrections: ItemCorrection[];
};

export type BallotRow = {
  ticker: string;
  name: string;
  meetingDate: string;
  kind: string;
  itemCount: number;
  /** "Proxy filed …", worded here so the page and its hydration agree. */
  proxyLabel: string | null;
};

export type CorrectionRow = ItemCorrection & {
  ticker: string;
  cik: string;
  companyName: string;
  meetingDate: string;
  number: string;
  title: string;
};

const DATE = sql<string>`to_char(meeting_date, 'YYYY-MM-DD')`;
// Item numbers are text ("10" sorts before "2"), so order by their digits first.
// The doubled backslash reaches SQL as \D: Kysely uses the cooked string, so a
// single one would arrive as the letter D and "4A" would fail the cast.
export const ITEM_ORDER = sql`nullif(regexp_replace(number, '\\D', '', 'g'), '')::int`;

/** A view column the view's definition never leaves null. */
function must<T>(v: T | null | undefined): T {
  if (v === null || v === undefined) throw new Error("unexpected null");
  return v;
}

const num = (v: string | null): number | null =>
  v === null ? null : Number(v);

function toVoteResult(r: Selectable<PublishedVoteResults>): VoteResult {
  return {
    ...r,
    abstentions: num(r.abstentions),
    broker_non_votes: num(r.broker_non_votes),
    votes_against: num(r.votes_against),
    votes_for: num(r.votes_for),
    votes_one_year: num(r.votes_one_year),
    votes_three_years: num(r.votes_three_years),
    votes_two_years: num(r.votes_two_years),
    votes_withheld: num(r.votes_withheld),
  };
}

const upper = (s: string) => s.toUpperCase();

type TextRow = Pick<
  Selectable<PublishedItemTexts>,
  "ballot_item_id" | "kind" | "body" | "origin" | "review_status"
>;
type CorrectionDbRow = Pick<
  Selectable<PublicCorrections>,
  | "ballot_item_id"
  | "id"
  | "field"
  | "before"
  | "after"
  | "reason"
  | "corrected_at"
>;

const TEXT_COLUMNS = [
  "ballot_item_id",
  "kind",
  "body",
  "origin",
  "review_status",
] as const;
const CORRECTION_COLUMNS = [
  "ballot_item_id",
  "id",
  "field",
  "before",
  "after",
  "reason",
  "corrected_at",
] as const;

/** One item as its page and its card show it, from rows already read. */
function toItemPage(
  row: Selectable<PublishedBallotItems>,
  meeting: ItemPage["meeting"],
  itemCount: number,
  texts: TextRow[],
  results: Selectable<PublishedVoteResults>[],
  corrections: CorrectionDbRow[],
): ItemPage {
  const { meeting_date: _date, ...item } = row;
  return {
    ticker: must(item.ticker),
    cik: must(item.cik),
    companyName: displayName(must(item.company_name), must(item.ticker)),
    meeting,
    item,
    itemCount,
    texts: texts.map((t) => ({
      kind: must(t.kind),
      body: t.body,
      origin: t.origin,
      reviewStatus: must(t.review_status),
    })),
    results: results.map(toVoteResult),
    corrections: corrections.map((c) => ({
      id: must(c.id),
      field: must(c.field),
      before: c.before,
      after: c.after,
      reason: must(c.reason),
      correctedAt: must(c.corrected_at),
    })),
  };
}

/** Rows grouped by their ballot item, keeping the rows' order. */
function byItem<T extends { ballot_item_id: string | null }>(
  rows: T[],
): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const r of rows) {
    const id = must(r.ballot_item_id);
    map.set(id, [...(map.get(id) ?? []), r]);
  }
  return map;
}

export function loadCompany(
  db: Kysely<DB>,
  ticker: string,
): Promise<DbResult<CompanyPage | null>> {
  return query(db, async (db) => {
    const meetings = await db
      .selectFrom("published_meetings")
      .select([
        "id",
        "ticker",
        "cik",
        "company_name",
        "kind",
        "meeting_time",
        "format",
        "source_url",
        "results_source_url",
        DATE.as("date"),
      ])
      .where(sql<string>`upper(ticker)`, "=", upper(ticker))
      .orderBy("meeting_date", "desc")
      .orderBy("id", "desc")
      .execute();
    const first = meetings[0];
    if (!first) return null;
    const meetingIds = meetings.map((m) => must(m.id));
    const items = await db
      .selectFrom("published_ballot_items")
      .selectAll()
      .where("meeting_id", "in", meetingIds)
      .orderBy(ITEM_ORDER)
      .orderBy("id")
      .execute();
    const itemIds = items.map((i) => must(i.id));
    const [texts, results, corrections] =
      itemIds.length === 0
        ? [[], [], []]
        : await Promise.all([
            db
              .selectFrom("published_item_texts")
              .select(TEXT_COLUMNS)
              .where("ballot_item_id", "in", itemIds)
              .orderBy("kind")
              .execute(),
            db
              .selectFrom("published_vote_results")
              .selectAll()
              .where("ballot_item_id", "in", itemIds)
              .orderBy("nominee_position")
              .orderBy("id")
              .execute(),
            db
              .selectFrom("public_corrections")
              .select(CORRECTION_COLUMNS)
              .where("ballot_item_id", "in", itemIds)
              .orderBy("corrected_at", "desc")
              .orderBy("id", "desc")
              .execute(),
          ]);
    const textsByItem = byItem(texts);
    const resultsByItem = byItem(results);
    const correctionsByItem = byItem(corrections);
    return {
      ticker: must(first.ticker),
      cik: must(first.cik),
      name: displayName(must(first.company_name), must(first.ticker)),
      meetings: meetings.map((m): CompanyMeeting => {
        const own = items.filter((i) => i.meeting_id === m.id);
        const meeting = {
          id: must(m.id),
          date: m.date,
          kind: must(m.kind),
          time: m.meeting_time,
          format: m.format,
          proxyUrl: m.source_url,
        };
        return {
          ...meeting,
          resultsUrl: m.results_source_url,
          items: own.map((i) => {
            const id = must(i.id);
            return toItemPage(
              i,
              meeting,
              own.length,
              textsByItem.get(id) ?? [],
              resultsByItem.get(id) ?? [],
              correctionsByItem.get(id) ?? [],
            );
          }),
        };
      }),
    };
  });
}

export function loadItem(
  db: Kysely<DB>,
  ticker: string,
  meetingDate: string,
  number: string,
): Promise<DbResult<ItemPage | null>> {
  return query(db, async (db) => {
    const row = await db
      .selectFrom("published_ballot_items")
      .selectAll()
      .where(sql<string>`upper(ticker)`, "=", upper(ticker))
      .where(DATE, "=", meetingDate)
      .where("number", "=", number)
      .executeTakeFirst();
    if (!row) return null;
    const itemId = must(row.id);
    const meetingId = must(row.meeting_id);
    const [meeting, count, texts, results, corrections] = await Promise.all([
      db
        .selectFrom("published_meetings")
        .select(["id", "kind", "meeting_time", "format", "source_url"])
        .where("id", "=", meetingId)
        .executeTakeFirstOrThrow(),
      db
        .selectFrom("published_ballot_items")
        .select(sql<string>`count(*)`.as("n"))
        .where("meeting_id", "=", meetingId)
        .executeTakeFirstOrThrow(),
      db
        .selectFrom("published_item_texts")
        .select(TEXT_COLUMNS)
        .where("ballot_item_id", "=", itemId)
        .orderBy("kind")
        .execute(),
      db
        .selectFrom("published_vote_results")
        .selectAll()
        .where("ballot_item_id", "=", itemId)
        .orderBy("nominee_position")
        .orderBy("id")
        .execute(),
      db
        .selectFrom("public_corrections")
        .select(CORRECTION_COLUMNS)
        .where("ballot_item_id", "=", itemId)
        .orderBy("corrected_at", "desc")
        .orderBy("id", "desc")
        .execute(),
    ]);
    return toItemPage(
      row,
      {
        id: must(meeting.id),
        date: meetingDate,
        kind: must(meeting.kind),
        time: meeting.meeting_time,
        format: meeting.format,
        proxyUrl: meeting.source_url,
      },
      Number(count.n),
      texts,
      results,
      corrections,
    );
  });
}

export type ItemHit = {
  ticker: string;
  companyName: string;
  meetingDate: string;
  number: string;
  title: string;
  withdrawn: boolean;
};

/** The most proposals one list shows. */
const ITEM_LIMIT = 50;

// A published result exists for the item: the vote is reported.
const HAS_RESULT = sql<boolean>`exists (select 1 from published_vote_results r where r.ballot_item_id = published_ballot_items.id)`;

/**
 * Each status as SQL, by the same rules as `itemStatus`; the integration test
 * holds the two together for every seeded item.
 */
function statusSql(st: Status, today: string) {
  const live = sql`status <> 'withdrawn'`;
  switch (st) {
    case "withdrawn":
      return sql<boolean>`status = 'withdrawn'`;
    case "active":
      // A published result closes an item even on its meeting day.
      return sql<boolean>`(${live} and meeting_date >= ${today}::date and not ${HAS_RESULT})`;
    case "pending":
      return sql<boolean>`(${live} and meeting_date < ${today}::date and not ${HAS_RESULT})`;
    case "closed":
      return sql<boolean>`(${live} and ${HAS_RESULT})`;
  }
}

/** Items whose title has every keyword, at any of the companies. */
function narrowItems<O>(
  q: SelectQueryBuilder<DB, "published_ballot_items", O>,
  f: BallotFilters,
): SelectQueryBuilder<DB, "published_ballot_items", O> {
  let out = q;
  for (const k of f.keywords) {
    out = out.where(sql<boolean>`title ~* ${titlePattern(k)}`);
  }
  if (f.companies.length > 0) {
    out = out.where(sql<string>`upper(ticker)`, "in", f.companies.map(upper));
  }
  return out;
}

/**
 * Published proposals bounded by every filter: any of the companies, any of
 * the statuses, every keyword at the start of a word in the title
 * (case-insensitive, every character literal), and, for the Results filing type alone, a published result.
 * Ordered by meeting date, newest first, then ticker and item number: nothing
 * about an item ranks it. `today` is New York's date (YYYY-MM-DD).
 */
export function loadItems(
  db: Kysely<DB>,
  f: ExploreFilters,
  today: string,
): Promise<DbResult<{ rows: ItemHit[]; more: boolean }>> {
  return query(db, async (db) => {
    let q = narrowItems(
      db
        .selectFrom("published_ballot_items")
        .select([
          "ticker",
          "company_name",
          "number",
          "title",
          "status",
          DATE.as("date"),
        ]),
      f,
    );
    // Every item comes from a proxy, so only Results alone narrows.
    if (f.forms.includes("results") && !f.forms.includes("proxy")) {
      q = q.where(HAS_RESULT);
    }
    if (f.statuses.length > 0) {
      q = q.where(
        sql<boolean>`(${sql.join(
          f.statuses.map((st) => statusSql(st, today)),
          sql` or `,
        )})`,
      );
    }
    const rows = await q
      .orderBy("meeting_date", "desc")
      .orderBy("ticker")
      .orderBy(ITEM_ORDER)
      .orderBy("id")
      .limit(ITEM_LIMIT + 1)
      .execute();
    return {
      rows: rows.slice(0, ITEM_LIMIT).map((r) => ({
        ticker: must(r.ticker),
        companyName: displayName(must(r.company_name), must(r.ticker)),
        meetingDate: r.date,
        number: must(r.number),
        title: must(r.title),
        withdrawn: r.status === "withdrawn",
      })),
      more: rows.length > ITEM_LIMIT,
    };
  });
}

/** Meetings a Ballot page lists. */
export const BALLOT_PAGE_SIZE = 50;

/**
 * One page (from 1) of the meetings on or after `today` (YYYY-MM-DD, New
 * York's date), soonest first, with how many there are in all. With
 * `companies`, only theirs.
 */
export function loadBallot(
  db: Kysely<DB>,
  today: string,
  page: number,
  companies: string[] = [],
): Promise<DbResult<{ rows: BallotRow[]; total: number }>> {
  const companyFilter =
    companies.length > 0
      ? sql`and upper(m.ticker) in (${sql.join(companies.map(upper))})`
      : sql``;
  return query(db, async (db) => {
    const counted = await sql<{ total: string }>`
      select count(*) as total from published_meetings m
      where m.meeting_date >= ${today}::date ${companyFilter}`.execute(db);
    const rows = await sql<{
      ticker: string;
      company_name: string;
      date: string;
      kind: string;
      item_count: string;
      proxy_filed_at: Date | null;
    }>`
      select m.ticker, m.company_name, to_char(m.meeting_date, 'YYYY-MM-DD') as date,
             m.kind, m.proxy_filed_at, count(i.id) as item_count
      from published_meetings m
      left join published_ballot_items i on i.meeting_id = m.id
      where m.meeting_date >= ${today}::date ${companyFilter}
      group by m.id, m.ticker, m.company_name, m.meeting_date, m.kind, m.proxy_filed_at
      order by m.meeting_date, m.ticker, m.id
      limit ${BALLOT_PAGE_SIZE} offset ${(page - 1) * BALLOT_PAGE_SIZE}`.execute(
      db,
    );
    const total = Number(counted.rows[0]?.total ?? 0);
    return {
      total,
      rows: rows.rows.map((r) => ({
        ticker: r.ticker,
        name: displayName(r.company_name, r.ticker),
        meetingDate: r.date,
        kind: r.kind,
        itemCount: Number(r.item_count),
        proxyLabel: proxyLabel(r.proxy_filed_at),
      })),
    };
  });
}

/**
 * One row per company, ordered in SQL by its latest filing of the chosen kinds
 * (both when `forms` is empty). A company with none of them is left out when
 * a kind is chosen.
 */
export function loadExplore(
  db: Kysely<DB>,
  f: ExploreFilters,
): Promise<
  DbResult<{
    rows: ExploreRow[];
    companies: { ticker: string; name: string }[];
  }>
> {
  const proxy = f.forms.length === 0 || f.forms.includes("proxy");
  const results = f.forms.length === 0 || f.forms.includes("results");
  const key =
    proxy && results
      ? sql`greatest(a.proxy_filed_at, a.results_filed_at)`
      : proxy
        ? sql`a.proxy_filed_at`
        : sql`a.results_filed_at`;
  const companyFilter =
    f.companies.length > 0
      ? sql`and upper(a.ticker) in (${sql.join(f.companies.map(upper))})`
      : sql``;
  const kindFilter = f.forms.length > 0 ? sql`and ${key} is not null` : sql``;
  return query(db, async (db) => {
    const [rows, all] = await Promise.all([
      sql<{
        ticker: string;
        company_name: string;
        proxy_filed_at: Date | null;
        results_filed_at: Date | null;
        results_amended: boolean | null;
        date: string;
        kind: string;
        item_count: string;
      }>`
        with agg as (
          select ticker, max(company_name) as company_name,
                 max(proxy_filed_at) as proxy_filed_at,
                 max(results_filed_at) as results_filed_at,
                 (array_agg(results_amended order by results_filed_at desc nulls last))[1] as results_amended
          from published_meetings group by ticker),
        latest as (
          select distinct on (ticker) ticker, id, meeting_date, kind
          from published_meetings order by ticker, meeting_date desc, id desc)
        select a.ticker, a.company_name, a.proxy_filed_at, a.results_filed_at, a.results_amended,
               to_char(l.meeting_date, 'YYYY-MM-DD') as date, l.kind,
               (select count(*) from published_ballot_items i where i.meeting_id = l.id) as item_count
        from agg a join latest l on l.ticker = a.ticker
        where true ${companyFilter} ${kindFilter}
        order by ${key} desc nulls last, a.ticker`.execute(db),
      companyList(db),
    ]);
    const forms =
      f.forms.length === 0 ? (["proxy", "results"] as const) : f.forms;
    const out = rows.rows.map(
      (r): ExploreRow => ({
        ticker: r.ticker,
        name: displayName(r.company_name, r.ticker),
        label: filingLabel(r, [...forms]),
        meetingDate: r.date,
        kind: r.kind,
        itemCount: Number(r.item_count),
      }),
    );
    if (f.sort === "az") out.sort((a, b) => a.name.localeCompare(b.name));
    return { rows: out, companies: all };
  });
}

/** Every company with a published meeting, by display name. */
async function companyList(
  db: Kysely<DB>,
): Promise<{ ticker: string; name: string }[]> {
  const rows = await db
    .selectFrom("published_meetings")
    .select(["ticker", "company_name"])
    .distinct()
    .execute();
  return rows
    .map((c) => ({
      ticker: must(c.ticker),
      name: displayName(must(c.company_name), must(c.ticker)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Every company with a published meeting, for search suggestions. */
export function loadCompanies(
  db: Kysely<DB>,
): Promise<DbResult<{ ticker: string; name: string }[]>> {
  return query(db, companyList);
}

/** Ballot's proposal hits: the same shape as Explore's. */
export type UpcomingHit = ItemHit;

/**
 * One page (from 1) of the proposals at meetings on or after `today` whose
 * title has every keyword, at any of the companies, soonest first, with how
 * many there are in all. Withdrawn ones are included, marked.
 */
export function loadUpcomingItems(
  db: Kysely<DB>,
  f: BallotFilters,
  today: string,
  page: number,
): Promise<DbResult<{ rows: UpcomingHit[]; total: number }>> {
  return query(db, async (db) => {
    const upcoming = sql<boolean>`meeting_date >= ${today}::date`;
    const [counted, rows] = await Promise.all([
      narrowItems(
        db
          .selectFrom("published_ballot_items")
          .select(sql<string>`count(*)`.as("total")),
        f,
      )
        .where(upcoming)
        .executeTakeFirstOrThrow(),
      narrowItems(
        db
          .selectFrom("published_ballot_items")
          .select([
            "ticker",
            "company_name",
            "number",
            "title",
            "status",
            DATE.as("date"),
          ]),
        f,
      )
        .where(upcoming)
        .orderBy("meeting_date")
        .orderBy("ticker")
        .orderBy(ITEM_ORDER)
        .orderBy("id")
        .limit(BALLOT_PAGE_SIZE)
        .offset((page - 1) * BALLOT_PAGE_SIZE)
        .execute(),
    ]);
    return {
      total: Number(counted.total),
      rows: rows.map((r) => ({
        ticker: must(r.ticker),
        companyName: displayName(must(r.company_name), must(r.ticker)),
        meetingDate: r.date,
        number: must(r.number),
        title: must(r.title),
        withdrawn: r.status === "withdrawn",
      })),
    };
  });
}

/** Every published correction, newest first. */
export function loadCorrections(
  db: Kysely<DB>,
): Promise<DbResult<CorrectionRow[]>> {
  return query(db, async (db) => {
    const rows = await sql<{
      id: string;
      ticker: string;
      cik: string;
      company_name: string;
      date: string;
      number: string;
      title: string;
      field: string;
      before: unknown;
      after: unknown;
      reason: string;
      corrected_at: Date;
    }>`
      select c.id, c.ticker, m.cik, m.company_name,
             to_char(c.meeting_date, 'YYYY-MM-DD') as date,
             c.number, c.title, c.field, c.before, c.after, c.reason, c.corrected_at
      from public_corrections c
      join published_meetings m on m.ticker = c.ticker and m.meeting_date = c.meeting_date
      order by c.corrected_at desc, c.id desc`.execute(db);
    return rows.rows.map((r) => ({
      id: r.id,
      ticker: r.ticker,
      cik: r.cik,
      companyName: displayName(r.company_name, r.ticker),
      meetingDate: r.date,
      number: r.number,
      title: r.title,
      field: r.field,
      before: r.before,
      after: r.after,
      reason: r.reason,
      correctedAt: r.corrected_at,
    }));
  });
}

/** Cache headers for a data page: shared for a few minutes when it rendered, never when the database was unavailable. */
export function pageHeaders(ok: boolean): HeadersInit {
  return {
    "Cache-Control": ok ? "public, max-age=60, s-maxage=300" : "no-store",
  };
}
