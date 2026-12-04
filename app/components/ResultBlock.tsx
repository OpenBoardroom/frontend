import {
  formatCount,
  resultLine,
  shareFor,
  type VoteResult,
} from "~/lib/ballot";
import { ExternalLink } from "./ExternalLink";
import { VoteBar } from "./VoteBar";

function counts(r: VoteResult): string[] {
  const frequency =
    r.votes_one_year !== null ||
    r.votes_two_years !== null ||
    r.votes_three_years !== null;
  const parts: [string, number | null][] = frequency
    ? [
        ["1 year", r.votes_one_year],
        ["2 years", r.votes_two_years],
        ["3 years", r.votes_three_years],
      ]
    : [
        ["For", r.votes_for],
        ["Against", r.votes_against],
      ];
  parts.push(
    ["Abstain", r.abstentions],
    ["Withheld", r.votes_withheld],
    ["Broker non-votes", r.broker_non_votes],
  );
  return parts.flatMap(([label, n]) =>
    n === null ? [] : [`${label} ${formatCount(n)}`],
  );
}

/**
 * One vote result: the company's own outcome (or the note that it states
 * none), the share of votes for among votes for or against with its bar, the
 * counts, and the results filing. The site never computes an outcome.
 */
export function ResultBlock({
  result,
  name,
}: {
  result: VoteResult;
  /** A director nominee's name. */
  name?: string;
}) {
  const { outcome, note } = resultLine(result);
  const share = shareFor(result);
  const list = counts(result);
  const shareText = `${(share ?? 0).toFixed(1)}% of votes for or against were for`;
  return (
    <div className="result-block">
      {name ? <p className="side-by">{name}</p> : null}
      {outcome ? (
        <p>
          <strong>{outcome}</strong>
          {share === null ? null : ` · ${shareText}`}
        </p>
      ) : (
        <>
          <p>{note}</p>
          {share === null ? null : <p>{shareText}</p>}
        </>
      )}
      {share === null ? null : (
        <VoteBar
          size="small"
          pieces={[
            { key: "for", color: "c-for", pct: share },
            {
              key: "against",
              color: "c-against",
              pct: Math.round((100 - share) * 10) / 10,
            },
          ]}
        />
      )}
      {list.length > 0 ? (
        <p className="legend">
          {list.map((c) => (
            <span key={c}>{c}</span>
          ))}
        </p>
      ) : null}
      {result.outcome_quote ? (
        <p className="fine">“{result.outcome_quote}”</p>
      ) : null}
      {result.source_url ? (
        <p className="fine">
          <ExternalLink href={result.source_url}>Results filing ↗</ExternalLink>
        </p>
      ) : null}
    </div>
  );
}
