import { Link } from "react-router";
import { ListCard } from "~/components/ListCard";
import { filingLabel, formatDate, kindLabel } from "~/lib/ballot";
import type { BallotRow } from "~/server/ballot";

/**
 * Upcoming meetings, soonest first, with the line about when most companies
 * file. When tagged companies have none, their pages hold their past votes.
 */
export function BallotList({
  rows,
  tagged = [],
}: {
  rows: BallotRow[];
  tagged?: { ticker: string; name: string }[];
}) {
  return (
    <>
      {rows.length === 0 && tagged.length > 0 ? (
        <>
          <p role="status">No upcoming meetings for these companies.</p>
          <ul className="company-links">
            {tagged.map((c) => (
              <li key={c.ticker}>
                <Link to={`/company/${c.ticker}`}>
                  {c.name}
                  <span className="visually-hidden">, past votes</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : rows.length === 0 ? (
        <p role="status">No meetings are scheduled yet.</p>
      ) : (
        <ul className="ballot-list">
          {rows.map((r) => (
            <li key={`${r.ticker}-${r.meetingDate}-${r.kind}`}>
              <ListCard
                to={`/company/${r.ticker}`}
                meta={`${r.ticker} · ${kindLabel(r.kind)}`}
                title={
                  <>
                    {r.name} ·{" "}
                    <span className="date">
                      {formatDate(r.meetingDate, "long")}
                    </span>
                  </>
                }
                sum={`${r.itemCount} ${r.itemCount === 1 ? "item" : "items"}`}
                side={
                  filingLabel(
                    {
                      proxy_filed_at: r.proxyFiledAt,
                      results_filed_at: null,
                      results_amended: null,
                    },
                    ["proxy"],
                  )?.text
                }
              />
            </li>
          ))}
        </ul>
      )}
      <p className="muted">
        Most S&amp;P 500 companies file in March and April.{" "}
        <Link to="/explore">Browse companies in Explore</Link>
      </p>
    </>
  );
}
