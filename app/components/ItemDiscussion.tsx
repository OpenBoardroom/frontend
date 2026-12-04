import { Link } from "react-router";
import { discussionFor, type ItemText } from "~/lib/ballot";
import type { ItemCorrection } from "~/server/ballot";
import { ExternalLink } from "./ExternalLink";
import { CorrectedNote } from "./ItemFacts";

/**
 * Layer 2: each side's case, in a box set apart from the facts. Management
 * items show the summary only. The proponent's text always comes first, then
 * the board's, with the same markup for each.
 */
export function ItemDiscussion({
  type,
  texts,
  proxyUrl,
  corrections,
}: {
  type: string;
  texts: ItemText[];
  proxyUrl: string | null;
  corrections: ItemCorrection[];
}) {
  const { summary, proponent, board, pendingNote } = discussionFor(type, texts);
  const notes = new Set(
    [summary, proponent, board].flatMap((t) =>
      t?.originNote ? [t.originNote] : [],
    ),
  );
  return (
    <section className="panel alt" aria-labelledby="discussion-label">
      <p className="layer" id="discussion-label">
        State of discussion · each side's case, in its own terms
      </p>
      {pendingNote ? (
        <p>
          {pendingNote}
          {proxyUrl ? (
            <>
              {" "}
              <ExternalLink href={proxyUrl}>↗</ExternalLink>
            </>
          ) : null}
        </p>
      ) : (
        <>
          {summary ? (
            <p>
              <strong>In brief:</strong> {summary.body}
              <CorrectedNote corrections={corrections} fields={["summary"]} />
            </p>
          ) : null}
          {proponent ? <p>{proponent.body}</p> : null}
          {board ? <p>{board.body}</p> : null}
          {[...notes].map((note) => (
            <p className="fine" key={note}>
              {note}. <Link to="/#how">How?</Link>
            </p>
          ))}
        </>
      )}
    </section>
  );
}
