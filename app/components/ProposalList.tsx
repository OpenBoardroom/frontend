import { ListCard } from "~/components/ListCard";
import { formatDate } from "~/lib/ballot";
import type { ItemHit } from "~/server/ballot";

/**
 * Proposals a search found, in the order given, each a card linking to its
 * item page, with withdrawn ones marked.
 */
export function ProposalList({
  rows,
  empty,
  children,
}: {
  rows: ItemHit[];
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
                <ListCard
                  to={`/company/${h.ticker}/${h.meetingDate}/${h.number}`}
                  meta={`${h.companyName} · ${formatDate(h.meetingDate, "long")} · Proposal ${h.number}`}
                  title={h.title}
                  side={h.withdrawn ? "Withdrawn" : null}
                />
              </li>
            ))}
          </ul>
          {children}
        </>
      )}
    </section>
  );
}
