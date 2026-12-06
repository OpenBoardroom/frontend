import { data, Link, redirect } from "react-router";
import { ExploreFilters } from "~/components/ExploreFilters";
import { Unavailable } from "~/components/Unavailable";
import { formatDate, kindLabel } from "~/lib/ballot";
import { addMatch, exactMatch, exploreHref, parseExplore } from "~/lib/explore";
import { canonicalUrl, searchQuery } from "~/lib/site";
import {
  loadExplore,
  loadTitleSearch,
  pageHeaders,
  type TitleHit,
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

  if (q) {
    const match = exactMatch(q, result.value.companies);
    if (match) {
      const next = addMatch(filters, match);
      throw redirect(exploreHref(next), { status: 302, headers: NO_STORE });
    }
  }

  const rows =
    filters.companies.length === 0
      ? result.value.rows
      : result.value.rows.filter((r) =>
          filters.companies.includes(r.ticker.toUpperCase()),
        );
  const base = {
    unavailable: false as const,
    filters,
    companies: result.value.companies,
    rows,
  };
  if (!q)
    return data({ ...base, search: null }, { headers: pageHeaders(true) });

  // Anything but an exact match searches proposal titles, within the
  // company tags (filing types don't apply to items).
  const text = q.trim();
  if (text.length < MIN_SEARCH) {
    return data(
      { ...base, search: { text, tooShort: true, rows: [], more: false } },
      { headers: NO_STORE },
    );
  }
  const found = await withDb(context.get(cloudflareContext), (db) =>
    loadTitleSearch(db, text, filters.companies),
  );
  if (!found.ok) {
    return data(
      { unavailable: true as const },
      { status: 503, headers: NO_STORE },
    );
  }
  return data(
    { ...base, search: { text, tooShort: false, ...found.value } },
    { headers: NO_STORE },
  );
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
        "S&P 100 companies, ordered by their latest proxy or results filing. Filter by company or filing type.",
    },
    { property: "og:url", content: canonicalUrl("/explore") },
  ];
}

export const links: Route.LinksFunction = () => [
  { rel: "canonical", href: canonicalUrl("/explore") },
];

/** The query is untrusted: it is rendered as JSX text only, isolated in <bdi>. */
function TitleResults({
  search,
}: {
  search: { text: string; tooShort: boolean; rows: TitleHit[]; more: boolean };
}) {
  const quoted = (
    <>
      '<bdi>{search.text}</bdi>'
    </>
  );
  return (
    <section aria-labelledby="title-results" className="title-results">
      <h2 id="title-results">Proposal titles containing {quoted}</h2>
      {search.tooShort ? (
        <p role="status">
          Type at least 2 characters to search proposal titles.
        </p>
      ) : search.rows.length === 0 ? (
        <p role="status">No proposal titles contain {quoted}</p>
      ) : (
        <>
          <ul className="title-list">
            {search.rows.map((h) => (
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
          {search.more ? (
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
  const { filters, companies, rows, search } = loaderData;
  return (
    <main className="page">
      <div className="ob record">
        <h1>Explore</h1>
        <ExploreFilters filters={filters} companies={companies} />
        {search ? <TitleResults search={search} /> : null}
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
      </div>
    </main>
  );
}
