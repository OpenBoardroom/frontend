import { BALLOT_SEARCH_LABEL, SEARCH_LABEL } from "~/content/pages";
import type { BallotFilters, ExploreFilters, Status } from "~/server/ballot";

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

function parseCompanies(url: URL): string[] {
  const companies: string[] = [];
  for (const raw of url.searchParams.getAll("company")) {
    const t = raw.trim().toUpperCase();
    if (TICKER.test(t) && !companies.includes(t)) companies.push(t);
  }
  return companies;
}

/**
 * The filters in an Explore address. The address is untrusted, so anything
 * unrecognized is dropped rather than passed on.
 */
export function parseExplore(url: URL): ExploreFilters {
  const companies = parseCompanies(url);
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

/** The filters in a Ballot address: companies and keywords; the rest is dropped. */
export function parseBallot(url: URL): BallotFilters {
  let f = asSearch({ companies: parseCompanies(url), keywords: [] });
  for (const raw of url.searchParams.getAll("keyword")) f = addKeyword(f, raw);
  return { companies: f.companies, keywords: f.keywords };
}

/** The Ballot address for a set of filters and a page; page 1 is left out. */
export function ballotHref(f: BallotFilters, page = 1): string {
  const p = new URLSearchParams();
  for (const c of f.companies) p.append("company", c);
  for (const k of f.keywords) p.append("keyword", k);
  if (page > 1) p.set("page", String(page));
  const qs = p.toString();
  return qs ? `/ballot?${qs}` : "/ballot";
}

/** Ballot's filters in the shape the shared search box works on. */
export function asSearch(f: BallotFilters): ExploreFilters {
  return { ...f, forms: [], statuses: [], sort: "latest" };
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
export function exactMatch(
  q: string,
  companies: Company[],
  kinds: readonly SuggestionKind[] = ALL_KINDS,
): QueryMatch | null {
  const text = normalize(q);
  if (!text) return null;
  const form = kinds.includes("form") ? formOf(text) : null;
  if (form) return { kind: "form", form };
  const status = kinds.includes("status") ? statusOf(text) : null;
  if (status) return { kind: "status", status };
  if (!kinds.includes("company")) return null;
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

export type SuggestionKind = Suggestion["kind"];
export const ALL_KINDS: readonly SuggestionKind[] = [
  "form",
  "status",
  "company",
];

/**
 * Suggestions for partial search text, best first: filing types whose names
 * start with it, then statuses, then companies by exact ticker, ticker prefix,
 * name prefix, and name substring.
 */
export function suggestQuery(
  q: string,
  companies: Company[],
  limit = 8,
  kinds: readonly SuggestionKind[] = ALL_KINDS,
): Suggestion[] {
  const text = q.trim().toLowerCase();
  if (!text) return [];
  const out: Suggestion[] = [];
  const prefix = normalize(text);
  for (const [alias, form] of FORM_ALIASES) {
    if (
      kinds.includes("form") &&
      alias.startsWith(prefix) &&
      !out.some((s) => s.kind === "form" && s.form === form)
    ) {
      out.push({ kind: "form", form });
    }
  }
  for (const status of STATUSES) {
    if (kinds.includes("status") && status.startsWith(prefix)) {
      out.push({ kind: "status", status });
    }
  }
  const seen = new Set<string>();
  for (const test of kinds.includes("company") ? companyTests(text) : []) {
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

/** Shorter search text would match nearly every title. */
const MIN_SEARCH = 2;

export type Resolved =
  | { redirect: ExploreFilters }
  | { redirect: null; keywordsFull: boolean; tooShort: boolean };

/**
 * What a page does with typed search text. An exact company, filing type, or
 * status (of the allowed kinds) adds that tag; other text a keyword tag.
 * Either way the page redirects so the typed text leaves the address. It
 * stays, saying why, on text too short to search or a keyword past the limit;
 * a repeated keyword is already a tag, so it just redirects.
 */
export function resolveQuery(
  filters: ExploreFilters,
  q: string,
  companies: Company[],
  kinds: readonly SuggestionKind[] = ALL_KINDS,
): Resolved {
  if (!q) return { redirect: null, keywordsFull: false, tooShort: false };
  const match = exactMatch(q, companies, kinds);
  const next = match ? addMatch(filters, match) : addKeyword(filters, q);
  const long = Array.from(q.trim()).length >= MIN_SEARCH;
  const repeat = filters.keywords.some((k) => k.toLowerCase() === normalize(q));
  const keywordsFull =
    !match &&
    next === filters &&
    !repeat &&
    long &&
    filters.keywords.length >= KEYWORDS_MAX;
  if (!keywordsFull && (next !== filters || long)) return { redirect: next };
  return { redirect: null, keywordsFull, tooShort: !keywordsFull };
}

const FORM_TITLE = { proxy: "Proxy", results: "Results" } as const;

/**
 * The tags as a page title names them, in the order they show: companies,
 * filing types, statuses, then keywords in quotes. Empty without tags.
 */
export function filtersTitle(f: ExploreFilters): string {
  return [
    ...f.companies,
    ...f.forms.map((form) => FORM_TITLE[form]),
    ...f.statuses.map((st) => STATUS_NAME[st]),
    ...f.keywords.map((k) => `“${k}”`),
  ].join(", ");
}

/** How a page sets up the shared search box (components/SearchFilters). */
export type SearchConfig = {
  /** Where the plain form submits, and the page in-flight tags belong to. */
  action: "/explore" | "/ballot";
  inputId: string;
  /** The tag kinds the page allows, for suggestions. */
  kinds: readonly SuggestionKind[];
  href: (f: ExploreFilters) => string;
  parse: (url: URL) => ExploreFilters;
  label: string;
  /** The last option's text, before the quoted search text. */
  titleOption: string;
  sortLinks: boolean;
};

export const EXPLORE_SEARCH: SearchConfig = {
  action: "/explore",
  inputId: "explore-search",
  kinds: ALL_KINDS,
  href: exploreHref,
  parse: parseExplore,
  label: SEARCH_LABEL,
  titleOption: "Search proposal titles for",
  sortLinks: true,
};

export const BALLOT_SEARCH: SearchConfig = {
  action: "/ballot",
  inputId: "ballot-search",
  kinds: ["company"],
  href: (f) => ballotHref(f),
  parse: (url) => asSearch(parseBallot(url)),
  label: BALLOT_SEARCH_LABEL,
  titleOption: "Search upcoming proposal titles for",
  sortLinks: false,
};
