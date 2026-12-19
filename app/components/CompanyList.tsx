import { Link } from "react-router";
import { kindLabel } from "~/lib/ballot";
import type { ExploreRow } from "~/server/ballot";

/** Explore's company listing; `more` says the list was cut at its limit. */
export function CompanyList({
  rows,
  more,
}: {
  rows: ExploreRow[];
  more: boolean;
}) {
  return (
    <>
      <ul className="explore-list">
        {rows.map((r) => (
          <li key={r.ticker}>
            {r.label && `${r.label.text} · `}
            <Link to={`/company/${r.ticker}`}>{r.name}</Link> ({r.ticker}) ·{" "}
            {r.meetingDate.slice(0, 4)} {kindLabel(r.kind).toLowerCase()} ·{" "}
            {r.itemCount} {r.itemCount === 1 ? "item" : "items"}
          </li>
        ))}
      </ul>
      {more ? (
        <p role="status">
          Showing the 50 companies with the latest filings. Add a company to see
          others.
        </p>
      ) : null}
    </>
  );
}
