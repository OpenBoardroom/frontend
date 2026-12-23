import { Link } from "react-router";
import { formatDate } from "~/lib/ballot";
import type { ItemHit } from "~/server/ballot";

/**
 * Proposals a search found, in the order given, each linking to its item
 * page. Ballot marks the withdrawn ones; Explore's rows don't say.
 */
export function ProposalList({
  rows,
  empty,
  children,
}: {
  rows: (ItemHit & { withdrawn?: boolean })[];
  empty: string;
  /** Shown after a non-empty list, inside the section. */
  children?: React.ReactNode;
}) {
  return (
    <section aria-labelledby="proposal-results" className="title-results">
      <h2 id="proposal-results">Proposals</h2>
      {rows.length === 0 ? (
        <p role="status">{empty}</p>
      ) : (
        <>
          <ul className="title-list">
            {rows.map((h) => (
              <li key={`${h.ticker}-${h.meetingDate}-${h.number}`}>
                <p className="muted">
                  {h.companyName} · {formatDate(h.meetingDate, "long")} ·
                  Proposal {h.number}
                  {h.withdrawn ? " · Withdrawn" : null}
                </p>
                <Link to={`/company/${h.ticker}/${h.meetingDate}/${h.number}`}>
                  {h.title}
                </Link>
              </li>
            ))}
          </ul>
          {children}
        </>
      )}
    </section>
  );
}
