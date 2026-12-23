import { ListCard } from "~/components/ListCard";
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
            <ListCard
              to={`/company/${r.ticker}`}
              meta={`${r.ticker} · ${r.meetingDate.slice(0, 4)} ${kindLabel(r.kind).toLowerCase()}`}
              title={r.name}
              sum={`${r.itemCount} ${r.itemCount === 1 ? "item" : "items"}`}
              side={r.label?.text}
            />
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
