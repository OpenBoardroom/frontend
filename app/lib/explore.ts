import type { ExploreFilters, Status } from "~/server/ballot";

export type { Status };

type Form = ExploreFilters["forms"][number];

/** Every way of naming a filing type, in suggestion order within each type. */
const FORM_ALIASES: [string, Form][] = [
  ["proxy", "proxy"],
  ["proxy statement", "proxy"],
  ["def 14a", "proxy"],
  ["def14a", "proxy"],
  ["results", "results"],
  ["vote results", "results"],
  ["8-k", "results"],
  ["8-k/a", "results"],
];

export const STATUS_NAME: Record<Status, string> = {
  withdrawn: "Withdrawn",
  active: "Active",
  pending: "Pending",
  closed: "Closed",
};
const STATUSES = Object.keys(STATUS_NAME) as Status[];

/** Tickers as EDGAR writes them: letters and digits, with dots or hyphens. */
const TICKER = /^[A-Z0-9][A-Z0-9.-]{0,9}$/;

/** Keyword limits: shorter text matches nearly every title; more bounds the query. */
const KEYWORD_MIN = 2;
const KEYWORD_MAX = 200;
export const KEYWORDS_MAX = 5;

/** Text compared as typed, ignoring case and runs of spaces. */
function normalize(q: string): string {
  return q.trim().toLowerCase().replace(/\s+/g, " ");
}

function formOf(text: string): Form | null {
  const t = normalize(text);
  return FORM_ALIASES.find(([alias]) => alias === t)?.[1] ?? null;
}

function statusOf(text: string): Status | null {
  const t = normalize(text);
  return STATUSES.find((s) => s === t) ?? null;
}

/** A keyword as stored: spaces tidied, capped, or null if too short. */
function tidyKeyword(raw: string): string | null {
  const k = Array.from(
    raw
      .replace(/(?!\s)\p{Cc}/gu, "")
      .trim()
      .replace(/\s+/g, " "),
  )
    .slice(0, KEYWORD_MAX)
    .join("")
    // The cut can land on a space.
    .trimEnd();
  return Array.from(k).length >= KEYWORD_MIN ? k : null;
}

/** The filters with one more keyword, unless it's too short, a repeat, or one too many. */
export function addKeyword(f: ExploreFilters, text: string): ExploreFilters {
  const k = tidyKeyword(text);
  if (
    !k ||
    f.keywords.length >= KEYWORDS_MAX ||
    f.keywords.some((x) => x.toLowerCase() === k.toLowerCase())
  ) {
    return f;
  }
  return { ...f, keywords: [...f.keywords, k] };
}

/**
 * The filters in an Explore address. The address is untrusted, so anything
 * unrecognized is dropped rather than passed on.
 */
export function parseExplore(url: URL): ExploreFilters {
  const companies: string[] = [];
  for (const raw of url.searchParams.getAll("company")) {
    const t = raw.trim().toUpperCase();
    if (TICKER.test(t) && !companies.includes(t)) companies.push(t);
  }
  const forms: Form[] = [];
  for (const raw of url.searchParams.getAll("form")) {
    const f = formOf(raw);
    if (f && !forms.includes(f)) forms.push(f);
  }
  const statuses: Status[] = [];
  for (const raw of url.searchParams.getAll("status")) {
    const st = statusOf(raw);
    if (st && !statuses.includes(st)) statuses.push(st);
  }
  const sort = url.searchParams.get("sort") === "az" ? "az" : "latest";
  let f: ExploreFilters = { companies, forms, statuses, keywords: [], sort };
  for (const raw of url.searchParams.getAll("keyword")) f = addKeyword(f, raw);
  return f;
}

/** The Explore address for a set of filters; the default sort is left out. */
export function exploreHref(f: ExploreFilters): string {
  const p = new URLSearchParams();
  for (const c of f.companies) p.append("company", c);
  for (const form of f.forms) p.append("form", form);
  for (const st of f.statuses) p.append("status", st);
  for (const k of f.keywords) p.append("keyword", k);
  if (f.sort === "az") p.set("sort", "az");
  const qs = p.toString();
  return qs ? `/explore?${qs}` : "/explore";
}

export type QueryMatch =
  | { kind: "company"; ticker: string }
  | { kind: "form"; form: Form }
  | { kind: "status"; status: Status };

type Company = { ticker: string; name: string };

const byTicker = (a: Company, b: Company) =>
  a.ticker.length - b.ticker.length || a.ticker.localeCompare(b.ticker);

/** Company tests in precedence order: exact ticker, ticker prefix, name prefix, name substring. */
function companyTests(text: string): ((c: Company) => boolean)[] {
  return [
    (c) => c.ticker.toLowerCase() === text,
    (c) => c.ticker.toLowerCase().startsWith(text),
    (c) => c.name.toLowerCase().startsWith(text),
    (c) => c.name.toLowerCase().includes(text),
  ];
}

/**
 * The tag search text names exactly: a filing type, a status, a ticker, or a company's
 * whole name, ignoring case and spacing. Anything else is a title search; the
 * suggestion list is where partial text finds a company. A name two tickers
 * share goes to the shorter ticker, then the earlier one alphabetically.
 */
export function exactMatch(q: string, companies: Company[]): QueryMatch | null {
  const text = normalize(q);
  if (!text) return null;
  const form = formOf(text);
  if (form) return { kind: "form", form };
  const status = statusOf(text);
  if (status) return { kind: "status", status };
  for (const test of [
    (c: Company) => c.ticker.toLowerCase() === text,
    (c: Company) => normalize(c.name) === text,
  ]) {
    const hit = companies.filter(test).sort(byTicker)[0];
    if (hit) return { kind: "company", ticker: hit.ticker };
  }
  return null;
}

/**
 * A Postgres regular expression for `title ~* ...` that finds the text,
 * literally, where a word starts, so "ai" doesn't find "chair". In a Postgres
 * regular expression a backslash before a character that isn't a letter or
 * digit makes it literal, so escaping every such character leaves the reader
 * no way to add a class, an escape or an option. Text that starts with a
 * symbol can't start a word, so it matches anywhere instead of nowhere.
 */
export function titlePattern(text: string): string {
  const literal = text.replace(/[^\p{L}\p{N}\s]/gu, (c) => `\\${c}`);
  return /^[\p{L}\p{N}]/u.test(text) ? `\\m${literal}` : literal;
}

export type Suggestion =
  | { kind: "company"; ticker: string; name: string }
  | { kind: "form"; form: Form }
  | { kind: "status"; status: Status };

/**
 * Suggestions for partial search text, best first: filing types whose names
 * start with it, then statuses, then companies by exact ticker, ticker prefix,
 * name prefix, and name substring.
 */
export function suggestQuery(
  q: string,
  companies: Company[],
  limit = 8,
): Suggestion[] {
  const text = q.trim().toLowerCase();
  if (!text) return [];
  const out: Suggestion[] = [];
  const prefix = normalize(text);
  for (const [alias, form] of FORM_ALIASES) {
    if (
      alias.startsWith(prefix) &&
      !out.some((s) => s.kind === "form" && s.form === form)
    ) {
      out.push({ kind: "form", form });
    }
  }
  for (const status of STATUSES) {
    if (status.startsWith(prefix)) out.push({ kind: "status", status });
  }
  const seen = new Set<string>();
  for (const test of companyTests(text)) {
    for (const c of companies.filter(test).sort(byTicker)) {
      if (seen.has(c.ticker)) continue;
      seen.add(c.ticker);
      out.push({ kind: "company", ticker: c.ticker, name: c.name });
    }
  }
  return out.slice(0, limit);
}

/** The filters with one more company or filing type, once. */
export function addMatch(f: ExploreFilters, m: QueryMatch): ExploreFilters {
  switch (m.kind) {
    case "company":
      return { ...f, companies: [...new Set([...f.companies, m.ticker])] };
    case "form":
      return { ...f, forms: [...new Set([...f.forms, m.form])] };
    case "status":
      return { ...f, statuses: [...new Set([...f.statuses, m.status])] };
  }
}
