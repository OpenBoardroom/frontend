import { data, Link } from "react-router";
import { CorrectionEntry } from "~/components/CorrectionEntry";
import { Unavailable } from "~/components/Unavailable";
import { canonicalUrl } from "~/lib/site";
import { loadCorrections, pageHeaders, withDb } from "~/server/ballot";
import { cloudflareContext } from "~/server/cloudflare-context";
import type { Route } from "./+types/corrections";

export async function loader({ context }: Route.LoaderArgs) {
  const result = await withDb(context.get(cloudflareContext), (db) =>
    loadCorrections(db),
  );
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
    { title: "Revision History · OpenBoardroom" },
    {
      name: "description",
      content:
        "Every change made to a ballot item after it was published: what changed, the value before and after, and the reason.",
    },
    { property: "og:url", content: canonicalUrl("/corrections") },
  ];
}

export const links: Route.LinksFunction = () => [
  { rel: "canonical", href: canonicalUrl("/corrections") },
];

export default function Corrections({ loaderData }: Route.ComponentProps) {
  const { corrections } = loaderData;
  if (!corrections) return <Unavailable heading="Revision History" />;
  return (
    <main className="page">
      <div className="ob record">
        <h1>Revision History</h1>
        <p>
          Every change made to a ballot item after it was published, newest
          first. Each entry shows what changed, the value before and after, and
          the reason, with its source.
        </p>
        {corrections.length === 0 ? (
          <p>No published ballot item has been changed.</p>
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
