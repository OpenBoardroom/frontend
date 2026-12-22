import type { Kysely } from "kysely";
import { useState } from "react";
import {
  data,
  Link,
  redirect,
  useLocation,
  useSearchParams,
} from "react-router";
import { CorrectionEntry } from "~/components/CorrectionEntry";
import { ItemCard } from "~/components/ItemCard";
import { ReportSection } from "~/components/ReportForm";
import { Unavailable } from "~/components/Unavailable";
import { formatDate, kindLabel, newYorkToday } from "~/lib/ballot";
import { canonicalUrl } from "~/lib/site";
import { loadItem, pageHeaders, withDb } from "~/server/ballot";
import { cloudflareContext } from "~/server/cloudflare-context";
import { createDb } from "~/server/db/client";
import {
  parseReport,
  type ReportDB,
  submitReport,
  turnstileVerifier,
} from "~/server/reports";
import type { Route } from "./+types/item";

export async function loader({ params, context }: Route.LoaderArgs) {
  const result = await withDb(context.get(cloudflareContext), (db) =>
    loadItem(db, params.ticker, params.meetingDate, params.number),
  );
  if (!result.ok) {
    return data(
      { page: null, today: "", siteKey: "" },
      { status: 503, headers: pageHeaders(false) },
    );
  }
  if (!result.value) throw data(null, { status: 404 });
  return data(
    {
      page: result.value,
      today: newYorkToday(),
      siteKey: context.get(cloudflareContext).env.TURNSTILE_SITE_KEY,
    },
    { headers: pageHeaders(true) },
  );
}

const NO_STORE = { "Cache-Control": "no-store" };
const FLOOD_COPY =
  "We can't take more reports right now. Please try again later.";

type ReportValues = { part: string; body: string; source: string };

function refuse(
  status: number,
  values: ReportValues,
  extra: { message?: string; errors?: Record<string, string> },
) {
  return data({ ...extra, values }, { status, headers: NO_STORE });
}

/**
 * A reader's report on this item. Same-site Origin first; then the item's id is
 * resolved here from the URL (never from the form), fields are validated, and
 * `submitReport` applies the rate limit, Turnstile, the published check and the
 * insert. Both database clients close after the response. The client's address
 * and the report text are never logged.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const cf = context.get(cloudflareContext);
  if (request.headers.get("Origin") !== new URL(request.url).origin) {
    return data(null, { status: 403, headers: NO_STORE });
  }
  const form = await request.formData();
  const field = (name: string) => {
    const v = form.get(name);
    return typeof v === "string" ? v : "";
  };
  const values = {
    part: field("part"),
    body: field("body"),
    source: field("source"),
  };

  const outcome = await withDb(cf, (readDb) =>
    withDb(
      { ...cf, env: { HYPERDRIVE: cf.env.HYPERDRIVE_REPORT } },
      async (reportDb: Kysely<ReportDB>) => {
        const found = await loadItem(
          readDb,
          params.ticker,
          params.meetingDate,
          params.number,
        );
        if (!found.ok) return "unavailable" as const;
        if (!found.value) return "not_found" as const;
        const parsed = parseReport(form, Number(found.value.item.id));
        if (!parsed.ok) return parsed;
        return submitReport(
          {
            readDb,
            reportDb,
            limiter: cf.env.REPORT_LIMITER,
            verify: turnstileVerifier(cf.env.TURNSTILE_SECRET_KEY),
          },
          parsed.value,
          request.headers.get("CF-Connecting-IP") ?? "unknown",
        );
      },
      (env) => createDb<ReportDB>(env.HYPERDRIVE.connectionString),
    ),
  );

  if (typeof outcome === "object") {
    return refuse(400, values, { errors: outcome.errors });
  }
  switch (outcome) {
    case "sent": {
      const { ticker, meetingDate, number } = params;
      return redirect(
        `/company/${ticker}/${meetingDate}/${number}?reported=1`,
        { status: 303, headers: NO_STORE },
      );
    }
    case "rate_limited":
      return refuse(429, values, {
        message:
          "Too many reports from this connection. Please try again in a minute.",
      });
    case "invalid_token":
      return refuse(400, values, {
        message: "The anti-spam check didn't pass. Please try again.",
      });
    case "not_found":
      return refuse(404, values, {
        message: "This item isn't available, so the report wasn't sent.",
      });
    case "busy":
      return refuse(503, values, { message: FLOOD_COPY });
    default:
      return refuse(503, values, {
        message: "The report couldn't be saved. Please try again later.",
      });
  }
}

// On an action request the loader doesn't run, so loaderHeaders is empty: the
// action's own headers (no-store) must be what goes out.
export function headers({ loaderHeaders, actionHeaders }: Route.HeadersArgs) {
  return actionHeaders.has("Cache-Control") ? actionHeaders : loaderHeaders;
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

export default function Item({ loaderData, actionData }: Route.ComponentProps) {
  const { page, today, siteKey } = loaderData;
  const [search] = useSearchParams();
  const failed = actionData != null;
  const sent = search.get("reported") === "1";
  // From a card's Corrections? link on another page.
  const correcting = search.get("correct") === "1";
  const { pathname, key } = useLocation();
  // What the reader last did with "Corrections?", for this location only. The
  // route stays mounted across a send, a refusal and a move between items; each
  // is a new location, so the section goes back to its default (open after a
  // send, a refusal or a card's link, else closed) in the same render that
  // shows the new page, rather than in an effect a frame later.
  const [reporting, setReporting] = useState<{
    key: string;
    open: boolean;
  } | null>(null);
  if (!page) return <Unavailable heading="Ballot item" />;
  const { item, meeting, corrections } = page;
  const open =
    reporting?.key === key ? reporting.open : failed || sent || correcting;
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
        <ItemCard
          page={page}
          today={today}
          open
          report={
            <ReportSection
              key={pathname}
              siteKey={siteKey}
              sent={sent}
              result={actionData ?? null}
              open={open}
              onToggle={(next) => setReporting({ key, open: next })}
              visit={key}
              focusFirst={correcting}
            />
          }
        />
        {corrections.length > 0 ? (
          <section aria-labelledby="own-corrections">
            <h2 id="own-corrections">Revision history for this item</h2>
            <ul className="corrections">
              {corrections.map((c) => (
                <li key={c.id}>
                  <CorrectionEntry correction={c} cik={page.cik} />
                </li>
              ))}
            </ul>
            <p>
              <Link to="/corrections">Full revision history</Link>
            </p>
          </section>
        ) : null}
      </div>
    </main>
  );
}
