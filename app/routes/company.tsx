import { data } from "react-router";
import { ExternalLink } from "~/components/ExternalLink";
import { ItemCard } from "~/components/ItemCard";
import { Unavailable } from "~/components/Unavailable";
import { formatDate, kindLabel, newYorkToday } from "~/lib/ballot";
import { canonicalUrl } from "~/lib/site";
import { loadCompany, pageHeaders, withDb } from "~/server/ballot";
import { cloudflareContext } from "~/server/cloudflare-context";
import type { Route } from "./+types/company";

export async function loader({ params, context }: Route.LoaderArgs) {
  const result = await withDb(context.get(cloudflareContext), (db) =>
    loadCompany(db, params.ticker),
  );
  if (!result.ok) {
    return data(
      { company: null, today: "" },
      { status: 503, headers: pageHeaders(false) },
    );
  }
  if (!result.value) throw data(null, { status: 404 });
  return data(
    { company: result.value, today: newYorkToday() },
    { headers: pageHeaders(true) },
  );
}

export function headers({ loaderHeaders }: Route.HeadersArgs) {
  return loaderHeaders;
}

export function meta({ data, params }: Route.MetaArgs) {
  const company = data?.company;
  const path = `/company/${company?.ticker ?? params.ticker.toUpperCase()}`;
  const canonical = {
    tagName: "link",
    rel: "canonical",
    href: canonicalUrl(path),
  };
  if (!company) return [{ title: "Company · OpenBoardroom" }, canonical];
  return [
    { title: `${company.name} (${company.ticker}) · OpenBoardroom` },
    {
      name: "description",
      content: `${company.name}'s ballot items at each published shareholder meeting, with the board's recommendation and the result of each vote.`,
    },
    { property: "og:url", content: canonicalUrl(path) },
    canonical,
  ];
}

/** The result column of an item's row: the company's own outcome, never one computed here. */

export default function Company({ loaderData }: Route.ComponentProps) {
  const { company, today } = loaderData;
  if (!company) return <Unavailable heading="Company" />;
  return (
    <main className="page">
      <div className="ob record">
        <h1>
          {company.name} ({company.ticker})
        </h1>
        {company.meetings.map((m) => (
          <section key={m.id} aria-labelledby={`meeting-${m.id}`}>
            <h2 id={`meeting-${m.id}`}>
              {kindLabel(m.kind)}, {formatDate(m.date, "long")}
            </h2>
            <p className="muted">
              {[m.time, m.format?.replaceAll("_", " ")]
                .filter(Boolean)
                .join(" · ")}
              {m.proxyUrl ? (
                <>
                  {" "}
                  <ExternalLink href={m.proxyUrl}>
                    Proxy statement ↗
                  </ExternalLink>
                </>
              ) : null}
              {m.resultsUrl ? (
                <>
                  {" "}
                  <ExternalLink href={m.resultsUrl}>
                    Results filing ↗
                  </ExternalLink>
                </>
              ) : null}
            </p>
            {m.items.map((item) => (
              <ItemCard key={item.item.id} page={item} today={today} />
            ))}
          </section>
        ))}
      </div>
    </main>
  );
}
