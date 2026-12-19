import { data, Link, redirect } from "react-router";
import { ExploreFilters } from "~/components/ExploreFilters";
import { Unavailable } from "~/components/Unavailable";
import { formatDate, kindLabel, newYorkToday } from "~/lib/ballot";
import {
  addKeyword,
  addMatch,
  exactMatch,
  exploreHref,
  KEYWORDS_MAX,
  parseExplore,
} from "~/lib/explore";
import { canonicalUrl, searchQuery } from "~/lib/site";
import {
  type ItemHit,
  loadExplore,
  loadItems,
  pageHeaders,
  withDb,
} from "~/server/ballot";
import { cloudflareContext } from "~/server/cloudflare-context";
import type { Route } from "./+types/explore";

const NO_STORE = pageHeaders(false);
/** Shorter text would match nearly every title. */
const MIN_SEARCH = 2;

export async function loader({ request, context }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const asked = parseExplore(url);
  const q = searchQuery(url);

  // One read, with no company filter: an unknown ticker is dropped below and
  // the rows narrowed here, so a dropped tag never costs a second query.
  const result = await withDb(context.get(cloudflareContext), (db) =>
    loadExplore(db, { ...asked, companies: [] }),
  );
  if (!result.ok) {
    return data(
      { unavailable: true as const },
      { status: 503, headers: NO_STORE },
    );
  }
  // A company tag that names no published company is dropped, not shown.
  const known = new Set(result.value.companies.map((c) => c.ticker));
  const filters = {
    ...asked,
    companies: asked.companies.filter((c) => known.has(c)),
  };

  let keywordsFull = false;
  if (q) {
    // An exact company, filing type, or status adds that tag; other text a
    // keyword tag. Either way the typed text leaves the address.
    const match = exactMatch(q, result.value.companies);
    const next = match ? addMatch(filters, match) : addKeyword(filters, q);
    const typed = q.trim().toLowerCase().replace(/\s+/g, " ");
    const repeat = filters.keywords.some((k) => k.toLowerCase() === typed);
    // A new keyword past the limit stays on the page with a message; a
    // repeat is already visible as a tag, so it just drops.
    keywordsFull =
      !match &&
      next === filters &&
      !repeat &&
      Array.from(q.trim()).length >= MIN_SEARCH &&
      filters.keywords.length >= KEYWORDS_MAX;
    if (
      !keywordsFull &&
      (next !== filters || Array.from(q.trim()).length >= MIN_SEARCH)
    ) {
      throw redirect(exploreHref(next), { status: 302, headers: NO_STORE });
    }
  }
  // Left here: too-short text, or a keyword past the limit. Both say so,
  // uncached, and show the page as is.
  const tooShort = Boolean(q) && !keywordsFull;
  const headers = q ? NO_STORE : pageHeaders(true);

  const base = {
    unavailable: false as const,
    filters,
    companies: result.value.companies,
    tooShort,
    keywordsFull,
  };
  if (filters.keywords.length === 0 && filters.statuses.length === 0) {
    const rows =
      filters.companies.length === 0
        ? result.value.rows
        : result.value.rows.filter((r) =>
            filters.companies.includes(r.ticker.toUpperCase()),
          );
    return data({ ...base, rows, items: null }, { headers });
  }

  const found = await withDb(context.get(cloudflareContext), (db) =>
    loadItems(db, filters, newYorkToday()),
  );
  if (!found.ok) {
    return data(
      { unavailable: true as const },
      { status: 503, headers: NO_STORE },
    );
  }
  return data({ ...base, rows: [], items: found.value }, { headers });
}

export function headers({ loaderHeaders }: Route.HeadersArgs) {
  return loaderHeaders;
}

export function meta(_: Route.MetaArgs) {
  return [
    { title: "Explore · OpenBoardroom" },
    {
      name: "description",
      content:
        "S&P 500 companies (S&P 100 for 2026 meetings), ordered by their latest proxy or results filing. Filter by company, proposal title, status, or filing type.",
    },
    { property: "og:url", content: canonicalUrl("/explore") },
  ];
}

export const links: Route.LinksFunction = () => [
  { rel: "canonical", href: canonicalUrl("/explore") },
];

/** Proposals bounded by every tag, in the fixed date, ticker, number order. */
function ProposalResults({
  items,
}: {
  items: { rows: ItemHit[]; more: boolean };
}) {
  return (
    <section aria-labelledby="proposal-results" className="title-results">
      <h2 id="proposal-results">Proposals</h2>
      {items.rows.length === 0 ? (
        <p role="status">No proposals match these filters.</p>
      ) : (
        <>
          <ul className="title-list">
            {items.rows.map((h) => (
              <li key={`${h.ticker}-${h.meetingDate}-${h.number}`}>
                <p className="muted">
                  {h.companyName} · {formatDate(h.meetingDate, "long")} ·
                  Proposal {h.number}
                </p>
                <Link to={`/company/${h.ticker}/${h.meetingDate}/${h.number}`}>
                  {h.title}
                </Link>
              </li>
            ))}
          </ul>
          {items.more ? (
            <p role="status">
              Showing the first 50. Add a company to narrow the list.
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}

export default function Explore({ loaderData }: Route.ComponentProps) {
  if (loaderData.unavailable) return <Unavailable heading="Explore" />;
  const { filters, companies, rows, items, tooShort, keywordsFull } =
    loaderData;
  return (
    <main className="page">
      <div className="ob record">
        <h1>Explore</h1>
        <ExploreFilters
          filters={filters}
          companies={companies}
          listing={items ? "proposals" : "companies"}
        />
        {keywordsFull ? (
          <p role="status">
            You can use up to 5 keywords. Remove one to add another.
          </p>
        ) : null}
        {tooShort ? (
          <p role="status">
            Type at least 2 characters to search proposal titles.
          </p>
        ) : null}
        {items ? <ProposalResults items={items} /> : null}
        {items ? null : (
          <ul className="explore-list">
            {rows.map((r) => (
              <li key={r.ticker}>
                {r.label && `${r.label.text} · `}
                <Link to={`/company/${r.ticker}`}>{r.name}</Link> ({r.ticker}) ·{" "}
                {r.meetingDate.slice(0, 4)} {kindLabel(r.kind).toLowerCase()} ·{" "}
                {r.itemCount} {r.itemCount === 1 ? "item" : "items"}
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
