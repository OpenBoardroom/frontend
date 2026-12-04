import { Link } from "react-router";
import { formatDate, kindLabel } from "~/lib/ballot";
import type { BallotRow } from "~/server/ballot";

/** Upcoming meetings, soonest first, with the line about when most companies file. */
export function BallotList({ rows }: { rows: BallotRow[] }) {
  return (
    <>
      {rows.length === 0 ? (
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
        Most S&amp;P 100 companies file in March and April.{" "}
        <Link to="/explore">Browse companies in Explore</Link>
      </p>
    </>
  );
}
