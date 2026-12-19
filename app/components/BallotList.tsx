import { Link } from "react-router";
import { formatDate, kindLabel } from "~/lib/ballot";
import type { BallotRow, BallotView } from "~/server/ballot";

/**
 * Upcoming meetings, soonest first: the next 30 days, or the meetings from
 * `from` on, each with a plain link to the other view.
 */
export function BallotList({
  rows,
  view,
  from,
}: {
  rows: BallotRow[];
  view: BallotView;
  from: string;
}) {
  return (
    <>
      {view === "later" ? (
        <p>
          Meetings from {formatDate(from, "long")} on.{" "}
          <Link to="/ballot">Next 30 days</Link>
        </p>
      ) : null}
      {rows.length === 0 ? (
        <p>
          {view === "soon"
            ? "No meetings in the next 30 days."
            : "No later meetings are scheduled yet."}
        </p>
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
      {view === "soon" ? (
        <p>
          <Link to="/ballot?later=1">Later meetings</Link>
        </p>
      ) : null}
      <p className="muted">
        Most S&amp;P 500 companies file in March and April.{" "}
        <Link to="/explore">Browse companies in Explore</Link>
      </p>
    </>
  );
}
