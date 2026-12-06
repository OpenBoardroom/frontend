import type { ExploreFilters } from "~/server/ballot";

type Form = ExploreFilters["forms"][number];

const FORM_ALIASES: Record<string, Form> = {
  proxy: "proxy",
  "def 14a": "proxy",
  results: "results",
  "8-k": "results",
};

/** Tickers as EDGAR writes them: letters and digits, with dots or hyphens. */
const TICKER = /^[A-Z0-9][A-Z0-9.-]{0,9}$/;

function formOf(text: string): Form | null {
  return FORM_ALIASES[text.trim().toLowerCase().replace(/\s+/g, " ")] ?? null;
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
  const sort = url.searchParams.get("sort") === "az" ? "az" : "latest";
  return { companies, forms, sort };
}

/** The Explore address for a set of filters; the default sort is left out. */
export function exploreHref(f: ExploreFilters): string {
  const p = new URLSearchParams();
  for (const c of f.companies) p.append("company", c);
  for (const form of f.forms) p.append("form", form);
  if (f.sort === "az") p.set("sort", "az");
  const qs = p.toString();
  return qs ? `/explore?${qs}` : "/explore";
}

export type QueryMatch =
  | { kind: "company"; ticker: string }
  | { kind: "form"; form: Form };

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

/** Search text compared as typed, ignoring case and runs of spaces. */
function normalize(q: string): string {
  return q.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * The tag search text names exactly: a filing type, a ticker, or a company's
 * whole name, ignoring case and spacing. Anything else is a title search; the
 * suggestion list is where partial text finds a company. A name two tickers
 * share goes to the shorter ticker, then the earlier one alphabetically.
 */
export function exactMatch(q: string, companies: Company[]): QueryMatch | null {
  const text = normalize(q);
  if (!text) return null;
  const form = formOf(text);
  if (form) return { kind: "form", form };
  for (const test of [
    (c: Company) => c.ticker.toLowerCase() === text,
    (c: Company) => normalize(c.name) === text,
  ]) {
    const hit = companies.filter(test).sort(byTicker)[0];
    if (hit) return { kind: "company", ticker: hit.ticker };
  }
  return null;
}

/** A pattern for `ilike ... escape '\'` that finds the text anywhere, literally. */
export function likePattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export type Suggestion =
  | { kind: "company"; ticker: string; name: string }
  | { kind: "form"; form: Form };

/**
 * Suggestions for partial search text, best first: a filing type, then
 * companies by exact ticker, ticker prefix, name prefix, and name substring.
 */
export function suggestQuery(
  q: string,
  companies: Company[],
  limit = 8,
): Suggestion[] {
  const text = q.trim().toLowerCase();
  if (!text) return [];
  const out: Suggestion[] = [];
  const form = formOf(text);
  if (form) out.push({ kind: "form", form });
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
  return m.kind === "company"
    ? { ...f, companies: [...new Set([...f.companies, m.ticker])] }
    : { ...f, forms: [...new Set([...f.forms, m.form])] };
}
