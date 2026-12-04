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

/**
 * The best match for search text: a filing type, then a company by exact
 * ticker, ticker prefix, name prefix, or name substring. Ties go to the
 * shorter ticker, then the earlier one alphabetically.
 */
export function matchQuery(
  q: string,
  companies: { ticker: string; name: string }[],
): QueryMatch | null {
  const text = q.trim().toLowerCase();
  if (!text) return null;
  const form = formOf(text);
  if (form) return { kind: "form", form };
  const byTicker = (a: { ticker: string }, b: { ticker: string }) =>
    a.ticker.length - b.ticker.length || a.ticker.localeCompare(b.ticker);
  const tests: ((c: { ticker: string; name: string }) => boolean)[] = [
    (c) => c.ticker.toLowerCase() === text,
    (c) => c.ticker.toLowerCase().startsWith(text),
    (c) => c.name.toLowerCase().startsWith(text),
    (c) => c.name.toLowerCase().includes(text),
  ];
  for (const test of tests) {
    const hit = companies.filter(test).sort(byTicker)[0];
    if (hit) return { kind: "company", ticker: hit.ticker };
  }
  return null;
}
