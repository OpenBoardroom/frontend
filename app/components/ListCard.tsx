import type { ReactNode } from "react";
import { Link } from "react-router";

/**
 * One row of a listing (companies, meetings, proposals), drawn like the
 * company page's item cards. The title's link is stretched over the card in
 * CSS, so the whole card is clickable while the link's name stays the title.
 */
export function ListCard({
  to,
  meta,
  title,
  sum,
  side,
}: {
  to: string;
  meta: ReactNode;
  title: ReactNode;
  sum?: ReactNode;
  side?: ReactNode;
}) {
  return (
    <div className="list-card">
      <div className="main">
        <p className="meta">{meta}</p>
        <p className="ttl">
          <Link className="list-card-link" to={to}>
            {title}
          </Link>
        </p>
        {sum ? <p className="sum">{sum}</p> : null}
      </div>
      {side ? <p className="side">{side}</p> : null}
      <span className="chev" aria-hidden="true">
        ›
      </span>
    </div>
  );
}
