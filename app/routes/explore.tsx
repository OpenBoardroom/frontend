import { data, Link, redirect } from "react-router";
import { ExploreFilters } from "~/components/ExploreFilters";
import { Unavailable } from "~/components/Unavailable";
import { kindLabel } from "~/lib/ballot";
import { exploreHref, matchQuery, parseExplore } from "~/lib/explore";
import { canonicalUrl, searchQuery } from "~/lib/site";
import { loadExplore, pageHeaders } from "~/server/ballot";
import { cloudflareContext } from "~/server/cloudflare-context";
import { dbFromEnv } from "~/server/db/client";
import type { Route } from "./+types/explore";

const NO_STORE = pageHeaders(false);

export async function loader({ request, context }: Route.LoaderArgs) {
  const { env } = context.get(cloudflareContext);
  const db = dbFromEnv(env);
  const url = new URL(request.url);
  const asked = parseExplore(url);
  const q = searchQuery(url);

  let result = await loadExplore(db, asked);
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
  if (filters.companies.length !== asked.companies.length) {
    result = await loadExplore(db, filters);
    if (!result.ok) {
      return data(
        { unavailable: true as const },
        { status: 503, headers: NO_STORE },
      );
    }
  }

  if (q) {
    const match = matchQuery(q, result.value.companies);
    if (match) {
      const next =
        match.kind === "company"
          ? {
              ...filters,
              companies: [...new Set([...filters.companies, match.ticker])],
            }
          : { ...filters, forms: [...new Set([...filters.forms, match.form])] };
      throw redirect(exploreHref(next), { status: 302, headers: NO_STORE });
    }
  }

  return data(
    {
      unavailable: false as const,
      filters,
      rows: result.value.rows,
      noMatch: q || null,
    },
    { headers: q ? NO_STORE : pageHeaders(true) },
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

export default function Explore({ loaderData }: Route.ComponentProps) {
  if (loaderData.unavailable) return <Unavailable heading="Explore" />;
  const { filters, rows, noMatch } = loaderData;
  return (
    <main className="page">
      <div className="ob record">
        <h1>Explore</h1>
        <ExploreFilters filters={filters} />
        {/* The query is untrusted: rendered as JSX text only. */}
        {noMatch && (
          <p role="status" className="no-match">
            Nothing matches '<bdi>{noMatch}</bdi>'
          </p>
        )}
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
