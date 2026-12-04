import { data, Link } from "react-router";
import { CorrectionEntry } from "~/components/CorrectionEntry";
import { Unavailable } from "~/components/Unavailable";
import { canonicalUrl } from "~/lib/site";
import { loadCorrections, pageHeaders } from "~/server/ballot";
import { cloudflareContext } from "~/server/cloudflare-context";
import { dbFromEnv } from "~/server/db/client";
import type { Route } from "./+types/corrections";

export async function loader({ context }: Route.LoaderArgs) {
  const { env } = context.get(cloudflareContext);
  const result = await loadCorrections(dbFromEnv(env));
  if (!result.ok) {
    return data(
      { corrections: null },
      { status: 503, headers: pageHeaders(false) },
    );
  }
  return data({ corrections: result.value }, { headers: pageHeaders(true) });
}

export function headers({ loaderHeaders }: Route.HeadersArgs) {
  return loaderHeaders;
}

export function meta(_: Route.MetaArgs) {
  return [
    { title: "Corrections · OpenBoardroom" },
    {
      name: "description",
      content:
        "Every correction made to a published ballot item: what changed, the value before and after, and the reason.",
    },
    { property: "og:url", content: canonicalUrl("/corrections") },
  ];
}

export const links: Route.LinksFunction = () => [
  { rel: "canonical", href: canonicalUrl("/corrections") },
];

export default function Corrections({ loaderData }: Route.ComponentProps) {
  const { corrections } = loaderData;
  if (!corrections) return <Unavailable heading="Corrections" />;
  return (
    <main className="page">
      <div className="ob record">
        <h1>Corrections</h1>
        <p>Every correction to a published ballot item, newest first.</p>
        {corrections.length === 0 ? (
          <p>No corrections have been published.</p>
        ) : (
          <ul className="corrections log">
            {corrections.map((c) => (
              <li key={c.id} id={c.id}>
                <p>
                  {c.companyName} ·{" "}
                  <Link
                    to={`/company/${c.ticker}/${c.meetingDate}/${c.number}`}
                  >
                    Item {c.number}: {c.title}
                  </Link>
                </p>
                <CorrectionEntry correction={c} cik={c.cik} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
