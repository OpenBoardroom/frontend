import { data, Link } from "react-router";
import { CorrectionEntry } from "~/components/CorrectionEntry";
import { ItemCard } from "~/components/ItemCard";
import { Unavailable } from "~/components/Unavailable";
import { formatDate, kindLabel, newYorkToday } from "~/lib/ballot";
import { canonicalUrl } from "~/lib/site";
import { loadItem, pageHeaders, withDb } from "~/server/ballot";
import { cloudflareContext } from "~/server/cloudflare-context";
import type { Route } from "./+types/item";

export async function loader({ params, context }: Route.LoaderArgs) {
  const result = await withDb(context.get(cloudflareContext), (db) =>
    loadItem(db, params.ticker, params.meetingDate, params.number),
  );
  if (!result.ok) {
    return data(
      { page: null, today: "" },
      { status: 503, headers: pageHeaders(false) },
    );
  }
  if (!result.value) throw data(null, { status: 404 });
  return data(
    { page: result.value, today: newYorkToday() },
    { headers: pageHeaders(true) },
  );
}

export function headers({ loaderHeaders }: Route.HeadersArgs) {
  return loaderHeaders;
}

export function meta({ data, params }: Route.MetaArgs) {
  const page = data?.page;
  const ticker = page?.ticker ?? params.ticker.toUpperCase();
  const path = `/company/${ticker}/${params.meetingDate}/${params.number}`;
  const canonical = {
    tagName: "link",
    rel: "canonical",
    href: canonicalUrl(path),
  };
  if (!page) {
    return [{ title: "Ballot item · OpenBoardroom" }, canonical];
  }
  const title = page.item.title ?? "";
  const when = `${kindLabel(page.meeting.kind)}, ${formatDate(page.meeting.date, "long")}`;
  const description = `${page.companyName}, ${when}, item ${page.item.number}: what it asks, who submitted it, the board's recommendation, and the result.`;
  return [
    { title: `${title} · ${page.companyName} · OpenBoardroom` },
    { name: "description", content: description },
    { property: "og:url", content: canonicalUrl(path) },
    canonical,
  ];
}

export default function Item({ loaderData }: Route.ComponentProps) {
  const { page, today } = loaderData;
  if (!page) return <Unavailable heading="Ballot item" />;
  const { item, meeting, corrections } = page;
  return (
    <main className="page">
      <div className="ob record">
        <p className="muted">
          <Link to={`/company/${page.ticker}`}>{page.companyName}</Link>
          {` · ${kindLabel(meeting.kind)}, ${formatDate(meeting.date, "long")} · Item ${item.number} of ${page.itemCount}`}
        </p>
        {item.status === "withdrawn" ? (
          <p>
            <strong>Withdrawn</strong>
          </p>
        ) : null}
        {item.has_pending_change ? (
          <p>A correction to this item is under review.</p>
        ) : null}
        <ItemCard page={page} today={today} open />
        {corrections.length > 0 ? (
          <section aria-labelledby="own-corrections">
            <h2 id="own-corrections">Corrections to this item</h2>
            <ul className="corrections">
              {corrections.map((c) => (
                <li key={c.id}>
                  <CorrectionEntry correction={c} cik={page.cik} />
                </li>
              ))}
            </ul>
            <p>
              <Link to="/corrections">All corrections</Link>
            </p>
          </section>
        ) : null}
      </div>
    </main>
  );
}
