import { Link } from "react-router";
import { formatDate, kindLabel } from "~/lib/ballot";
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
          <ul className="ballot-list">
            {tagged.map((c) => (
              <li key={c.ticker}>
                <Link to={`/company/${c.ticker}`}>{c.name}</Link>
              </li>
            ))}
          </ul>
        </>
      ) : rows.length === 0 ? (
        <p>No meetings are scheduled yet.</p>
      ) : (
        <ul className="ballot-list">
          {rows.map((r) => (
            <li key={`${r.ticker}-${r.meetingDate}-${r.kind}`}>
              {formatDate(r.meetingDate, "long")} ·{" "}
              <Link to={`/company/${r.ticker}`}>{r.name}</Link> ·{" "}
              {kindLabel(r.kind)} · {r.itemCount}{" "}
              {r.itemCount === 1 ? "item" : "items"}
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
