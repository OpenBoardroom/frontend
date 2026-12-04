import { data } from "react-router";
import { BallotList } from "~/components/BallotList";
import { Unavailable } from "~/components/Unavailable";
import { newYorkToday } from "~/lib/ballot";
import { canonicalUrl } from "~/lib/site";
import { loadBallot, pageHeaders } from "~/server/ballot";
import { cloudflareContext } from "~/server/cloudflare-context";
import { dbFromEnv } from "~/server/db/client";
import type { Route } from "./+types/ballot";

export async function loader({ context }: Route.LoaderArgs) {
  const { env } = context.get(cloudflareContext);
  const result = await loadBallot(dbFromEnv(env), newYorkToday());
  if (!result.ok) {
    return data({ rows: null }, { status: 503, headers: pageHeaders(false) });
  }
  return data({ rows: result.value }, { headers: pageHeaders(true) });
}

export function headers({ loaderHeaders }: Route.HeadersArgs) {
  return loaderHeaders;
}

export function meta(_: Route.MetaArgs) {
  return [
    { title: "Ballot · OpenBoardroom" },
    {
      name: "description",
      content:
        "Upcoming shareholder meetings of S&P 100 companies, soonest first, with each company's ballot.",
    },
    { property: "og:url", content: canonicalUrl("/ballot") },
  ];
}

export const links: Route.LinksFunction = () => [
  { rel: "canonical", href: canonicalUrl("/ballot") },
];

export default function Ballot({ loaderData }: Route.ComponentProps) {
  if (!loaderData.rows) return <Unavailable heading="Ballot" />;
  return (
    <main className="page">
      <div className="ob record">
        <h1>Ballot</h1>
        <p>Upcoming shareholder meetings, soonest first.</p>
        <BallotList rows={loaderData.rows} />
      </div>
    </main>
  );
}
