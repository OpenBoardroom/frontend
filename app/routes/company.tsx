import { data, Link } from "react-router";
import { ExternalLink } from "~/components/ExternalLink";
import { Unavailable } from "~/components/Unavailable";
import {
  effectLabel,
  formatDate,
  kindLabel,
  newYorkToday,
  proposerLine,
  recommendationLabel,
  resultLine,
  shareFor,
  typeLabel,
} from "~/lib/ballot";
import { canonicalUrl } from "~/lib/site";
import {
  type CompanyItem,
  type CompanyMeeting,
  loadCompany,
  pageHeaders,
} from "~/server/ballot";
import { cloudflareContext } from "~/server/cloudflare-context";
import { dbFromEnv } from "~/server/db/client";
import type { Route } from "./+types/company";

export async function loader({ params, context }: Route.LoaderArgs) {
  const { env } = context.get(cloudflareContext);
  const result = await loadCompany(dbFromEnv(env), params.ticker);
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
function resultText(item: CompanyItem, meeting: CompanyMeeting, today: string) {
  if (item.status === "withdrawn") return "Withdrawn";
  const { results } = item;
  if (results.length === 0) {
    return meeting.date >= today
      ? `Vote on ${formatDate(meeting.date, "short")}`
      : "Results not published yet";
  }
  if (results.some((r) => r.nominee_name !== null)) {
    const stated = results.filter((r) => r.outcome !== null);
    if (stated.length === results.length) {
      return stated.every((r) => r.outcome === "elected")
        ? "All elected"
        : `${stated.filter((r) => r.outcome === "elected").length} of ${results.length} elected`;
    }
    return stated.length === 0
      ? "Counts only; the company states no outcome"
      : `Outcome stated for ${stated.length} of ${results.length} nominees`;
  }
  const [r] = results;
  if (!r) return "";
  const { outcome } = resultLine(r);
  const share = shareFor(r);
  const pct = share === null ? null : `${share.toFixed(1)}% for`;
  if (outcome === null) {
    return ["Outcome not stated", pct].filter(Boolean).join(" · ");
  }
  return [outcome, pct].filter(Boolean).join(" · ");
}

function ItemRow({
  item,
  meeting,
  ticker,
  today,
}: {
  item: CompanyItem;
  meeting: CompanyMeeting;
  ticker: string;
  today: string;
}) {
  const proposer = proposerLine({
    type: item.type,
    lead_filer: item.leadFiler,
    representative: item.representative,
    co_filers: item.coFilers,
  });
  const effect = effectLabel(item.effect);
  return (
    <li className="item-row">
      <p>
        {item.number}.{" "}
        <Link to={`/company/${ticker}/${meeting.date}/${item.number}`}>
          {item.title}
        </Link>
      </p>
      <p className="muted">
        {[typeLabel(item.type), effect, proposer].filter(Boolean).join(" · ")}
      </p>
      <p>
        Board recommends: {recommendationLabel(item.boardRecommendation)}
        {" · "}
        <strong>{resultText(item, meeting, today)}</strong>
      </p>
      {item.hasPendingChange ? (
        <p className="fine">A correction to this item is under review.</p>
      ) : null}
    </li>
  );
}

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
            <ul>
              {m.items.map((item) => (
                <ItemRow
                  key={item.id}
                  item={item}
                  meeting={m}
                  ticker={company.ticker}
                  today={today}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}
