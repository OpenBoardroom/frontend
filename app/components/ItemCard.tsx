import type { ReactNode } from "react";
import { cardResult, effectLabel, formatDate, typeLabel } from "~/lib/ballot";
import type { ItemPage } from "~/server/ballot";
import { CopyLink } from "./CopyLink";
import { ItemDiscussion } from "./ItemDiscussion";
import { ItemFacts } from "./ItemFacts";
import { CorrectionsLink } from "./ReportForm";
import { VoteBar } from "./VoteBar";

/**
 * One ballot item as the About page's example cards show it: a header with
 * the company, date, proposal number, title, what it asks and the result,
 * over the facts and the arguments. Closed on the company page; open on the
 * item's own page, where it is a plain box so its title keeps its h1 role
 * (a heading inside <summary> loses it). Every card ends with "Corrections?":
 * the open card shows `report`, the item page's reader-report section; a
 * closed one links to that section on the item's page.
 *
 * The meta line carries a copy-link icon. On the closed card it sits above
 * <summary>, in a wrapper that draws the card's border, because axe forbids
 * interactive content inside <summary>.
 */
export function ItemCard({
  page,
  today,
  open = false,
  report,
}: {
  page: ItemPage;
  today: string;
  open?: boolean;
  report?: ReactNode;
}) {
  const { item, meeting } = page;
  const title = item.title ?? "";
  const ask = item.request ?? item.source_quote;
  const { text, share } = cardResult(
    item.status ?? "",
    page.results,
    meeting.date,
    today,
  );
  const path = `/company/${page.ticker}/${meeting.date}/${item.number}`;
  // Several cards share a page, so each region is named for its item. Titles
  // recur every year ("Ratification of Auditor"); proposal and date don't.
  const closedContext = `Proposal ${item.number}, ${formatDate(meeting.date, "long")}`;
  const context = open ? undefined : closedContext;
  const meta = (
    <div className="meta-row">
      <p className="meta">
        {page.companyName} · {formatDate(meeting.date, "long")} · Proposal{" "}
        {item.number}
      </p>
      <CopyLink path={path} context={closedContext} />
    </div>
  );
  const head = (
    <>
      <div className="main">
        {open ? meta : null}
        {open ? <h1>{title}</h1> : <h3>{title}</h3>}
        {ask ? <p className="sum">{ask}</p> : null}
      </div>
      <div className="mini">
        {text}
        {share === null ? null : (
          <VoteBar
            size="small"
            pieces={[
              { key: "for", color: "c-for", pct: share },
              {
                key: "against",
                color: "c-against",
                pct: Math.round((100 - share) * 10) / 10,
              },
            ]}
          />
        )}
      </div>
    </>
  );
  const body = (
    <div className="body">
      {item.has_pending_change ? (
        <p>A correction to this item is under review.</p>
      ) : null}
      <p className="muted">
        {[typeLabel(item.type ?? ""), effectLabel(item.effect)]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <ItemFacts page={page} today={today} context={context} />
      <ItemDiscussion
        type={item.type ?? ""}
        texts={page.texts}
        proxyUrl={item.source_url ?? meeting.proxyUrl}
        corrections={page.corrections}
        context={context}
      />
      {open ? report : <CorrectionsLink path={path} context={closedContext} />}
    </div>
  );
  if (open) {
    return (
      <div className="item open">
        <div className="head">{head}</div>
        {body}
      </div>
    );
  }
  return (
    <div className="item-card">
      {meta}
      <details className="item">
        <summary>
          {head}
          <span className="chev" aria-hidden="true">
            ›
          </span>
        </summary>
        {body}
      </details>
    </div>
  );
}
