import { data } from "react-router";
import { BallotList } from "~/components/BallotList";
import { Unavailable } from "~/components/Unavailable";
import { addDays, newYorkToday } from "~/lib/ballot";
import { canonicalUrl } from "~/lib/site";
import {
  type BallotView,
  loadBallot,
  pageHeaders,
  withDb,
} from "~/server/ballot";
import { cloudflareContext } from "~/server/cloudflare-context";
import type { Route } from "./+types/ballot";

export async function loader({ context, request }: Route.LoaderArgs) {
  const view: BallotView =
    new URL(request.url).searchParams.get("later") === "1" ? "later" : "soon";
  const today = newYorkToday();
  const from = addDays(today, 30);
  const result = await withDb(context.get(cloudflareContext), (db) =>
    loadBallot(db, today, view),
  );
  if (!result.ok) {
    return data(
      { rows: null, view, from },
      { status: 503, headers: pageHeaders(false) },
    );
  }
  return data(
    { rows: result.value, view, from },
    { headers: pageHeaders(true) },
  );
}

export function headers({ loaderHeaders }: Route.HeadersArgs) {
  return loaderHeaders;
}

const path = (view: BallotView) =>
  view === "later" ? "/ballot?later=1" : "/ballot";

export function meta({ data }: Route.MetaArgs) {
  return [
    { title: "Ballot · OpenBoardroom" },
    {
      name: "description",
      content:
        "Upcoming shareholder meetings of S&P 500 companies, soonest first, with each company's ballot.",
    },
    { property: "og:url", content: canonicalUrl(path(data?.view ?? "soon")) },
    {
      tagName: "link",
      rel: "canonical",
      href: canonicalUrl(path(data?.view ?? "soon")),
    },
  ];
}

export default function Ballot({ loaderData }: Route.ComponentProps) {
  if (!loaderData.rows) return <Unavailable heading="Ballot" />;
  return (
    <main className="page">
      <div className="ob record">
        <h1>Ballot</h1>
        <p>
          {loaderData.view === "later"
            ? "Later shareholder meetings, soonest first."
            : "Shareholder meetings in the next 30 days, soonest first."}
        </p>
        <BallotList
          rows={loaderData.rows}
          view={loaderData.view}
          from={loaderData.from}
        />
      </div>
    </main>
  );
}
