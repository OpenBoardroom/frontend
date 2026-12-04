import { data, Link } from "react-router";
import { ExternalLink } from "~/components/ExternalLink";
import { ItemDiscussion } from "~/components/ItemDiscussion";
import { ItemFacts } from "~/components/ItemFacts";
import { Unavailable } from "~/components/Unavailable";
import {
  accessionLinks,
  effectLabel,
  fieldLabel,
  formatCorrectionValue,
  formatDate,
  formatDay,
  kindLabel,
  newYorkToday,
  typeLabel,
} from "~/lib/ballot";
import { canonicalUrl } from "~/lib/site";
import { loadItem, pageHeaders } from "~/server/ballot";
import { cloudflareContext } from "~/server/cloudflare-context";
import { dbFromEnv } from "~/server/db/client";
import type { Route } from "./+types/item";

export async function loader({ params, context }: Route.LoaderArgs) {
  const { env } = context.get(cloudflareContext);
  const result = await loadItem(
    dbFromEnv(env),
    params.ticker,
    params.meetingDate,
    params.number,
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
  const effect = effectLabel(item.effect);
  return (
    <main className="page">
      <div className="ob record">
        <p className="muted">
          <Link to={`/company/${page.ticker}`}>{page.companyName}</Link>
          {` · ${kindLabel(meeting.kind)}, ${formatDate(meeting.date, "long")} · Item ${item.number} of ${page.itemCount}`}
        </p>
        <h1>{item.title}</h1>
        <p>
          {[typeLabel(item.type ?? ""), effect].filter(Boolean).join(" · ")}
        </p>
        {item.status === "withdrawn" ? (
          <p>
            <strong>Withdrawn</strong>
          </p>
        ) : null}
        {item.has_pending_change ? (
          <p>A correction to this item is under review.</p>
        ) : null}
        <ItemFacts page={page} today={today} />
        <ItemDiscussion
          type={item.type ?? ""}
          texts={page.texts}
          proxyUrl={item.source_url ?? meeting.proxyUrl}
          corrections={corrections}
        />
        {corrections.length > 0 ? (
          <section aria-labelledby="own-corrections">
            <h2 id="own-corrections">Corrections to this item</h2>
            <ul className="corrections">
              {corrections.map((c) => (
                <li key={c.id}>
                  <strong>
                    {formatDay(c.correctedAt)} · {fieldLabel(c.field)}
                  </strong>
                  <br />
                  Before: {formatCorrectionValue(c.before)}
                  <br />
                  After: {formatCorrectionValue(c.after)}
                  <br />
                  Reason:{" "}
                  {accessionLinks(c.reason, page.cik).map((part) =>
                    part.href ? (
                      <ExternalLink href={part.href} key={part.text}>
                        {part.text}
                      </ExternalLink>
                    ) : (
                      part.text
                    ),
                  )}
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
