import { data, redirect } from "react-router";
import { CompanyList } from "~/components/CompanyList";
import { ProposalList } from "~/components/ProposalList";
import { SearchFilters } from "~/components/SearchFilters";
import { Unavailable } from "~/components/Unavailable";
import { newYorkToday } from "~/lib/ballot";
import {
  EXPLORE_SEARCH,
  exploreHref,
  filtersTitle,
  parseExplore,
  resolveQuery,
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
/** Companies the default listing shows (spec 2026-12-18 §5). */
const COMPANY_LIMIT = 50;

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

  const resolved = resolveQuery(filters, q, result.value.companies);
  if (resolved.redirect) {
    throw redirect(exploreHref(resolved.redirect), {
      status: 302,
      headers: NO_STORE,
    });
  }
  // Left here: too-short text, or a keyword past the limit. Both say so,
  // uncached, and show the page as is.
  const { tooShort, keywordsFull } = resolved;
  const headers = q ? NO_STORE : pageHeaders(true);

  const base = {
    unavailable: false as const,
    filters,
    companies: result.value.companies,
    tooShort,
    keywordsFull,
  };
  if (filters.keywords.length === 0 && filters.statuses.length === 0) {
    const matched =
      filters.companies.length === 0
        ? result.value.rows
        : result.value.rows.filter((r) =>
            filters.companies.includes(r.ticker.toUpperCase()),
          );
    // Filter first, then cap: a named company is shown wherever it ranks.
    const rows = matched.slice(0, COMPANY_LIMIT);
    const more = matched.length > COMPANY_LIMIT;
    return data({ ...base, rows, more, items: null }, { headers });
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
  return data(
    { ...base, rows: [], more: false, items: found.value },
    { headers },
  );
}

export function headers({ loaderHeaders }: Route.HeadersArgs) {
  return loaderHeaders;
}

export function meta({ data }: Route.MetaArgs) {
  // The tags in the title, so filtered pages differ in tabs and history.
  const tags = data && !data.unavailable ? filtersTitle(data.filters) : "";
  return [
    {
      title: tags
        ? `Explore: ${tags} · OpenBoardroom`
        : "Explore · OpenBoardroom",
    },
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
    <ProposalList rows={items.rows} empty="No proposals match these filters.">
      {items.more ? (
        <p role="status">
          Showing the first 50. Add a company to narrow the list.
        </p>
      ) : null}
    </ProposalList>
  );
}

export default function Explore({ loaderData }: Route.ComponentProps) {
  if (loaderData.unavailable) return <Unavailable heading="Explore" />;
  const { filters, companies, rows, more, items, tooShort, keywordsFull } =
    loaderData;
  return (
    <main className="page">
      <div className="ob record">
        <h1>Explore</h1>
        <SearchFilters
          config={EXPLORE_SEARCH}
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
        {items ? null : <CompanyList rows={rows} more={more} />}
      </div>
    </main>
  );
}
