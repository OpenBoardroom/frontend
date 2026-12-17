import { Link } from "react-router";
import {
  discussionFor,
  type ItemText,
  type Side,
  sidePlaceholder,
  type Who,
} from "~/lib/ballot";
import type { ItemCorrection } from "~/server/ballot";
import { ExternalLink } from "./ExternalLink";
import { CorrectedNote } from "./ItemFacts";

/** The end of each pending note, which becomes the link's text. */
const LINKED = "the proxy statement";

/**
 * Layer 2: each side's case, in a box set apart from the facts. Management
 * items show the summary only. Shareholder items show the proponents and the
 * board in two equal columns, as on the About page's preview, rendered by the
 * same markup so neither side gets more weight.
 */
export function ItemDiscussion({
  type,
  texts,
  proxyUrl,
  corrections,
  context,
}: {
  type: string;
  texts: ItemText[];
  proxyUrl: string | null;
  corrections: ItemCorrection[];
  /** Added to the region's name where several items share a page. */
  context?: string;
}) {
  const { summary, proponent, board, showSides, pendingNote } = discussionFor(
    type,
    texts,
  );
  const sides: [Who, string, Side | null][] = [
    ["proponent", "Proponents", proponent],
    ["board", "Board", board],
  ];
  /** A text's own label, so a page mixing checked and unchecked texts says which is which. */
  const label = (text: { originNote: string }) =>
    text.originNote ? (
      <p className="fine">
        {text.originNote}. <Link to="/#how">How?</Link>
      </p>
    ) : null;
  return (
    <section
      className="panel alt"
      aria-label={context ? `The arguments, ${context}` : "The arguments"}
    >
      <p className="layer">The arguments</p>
      {pendingNote ? (
        <p>
          {proxyUrl && pendingNote.endsWith(LINKED) ? (
            <>
              {pendingNote.slice(0, -LINKED.length)}
              <ExternalLink href={proxyUrl}>{LINKED} ↗</ExternalLink>
            </>
          ) : (
            pendingNote
          )}
        </p>
      ) : (
        <>
          {summary ? (
            <p>
              <strong>In brief:</strong> {summary.body}
              <CorrectedNote corrections={corrections} fields={["summary"]} />
            </p>
          ) : null}
          {summary ? label(summary) : null}
          {showSides ? (
            <div className="sides">
              {sides.map(([who, heading, side]) => (
                <div className="side" key={who}>
                  <p className="side-by">{heading}</p>
                  {side?.state === "text" ? (
                    <>
                      <p>{side.text.body}</p>
                      {label(side.text)}
                    </>
                  ) : (
                    <p className="muted">
                      {sidePlaceholder(who, side?.state ?? "pending")}
                    </p>
                  )}
                </div>
              ))}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
