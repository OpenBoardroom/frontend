import type { ReactNode } from "react";
import { Link } from "react-router";
import {
  formatDate,
  formatDay,
  proposerLine,
  recommendationLabel,
  sameWording,
} from "~/lib/ballot";
import type { ItemCorrection, ItemPage } from "~/server/ballot";
import { ExternalLink } from "./ExternalLink";
import { ResultBlock } from "./ResultBlock";

/** "Corrected <date>", linking to the log entry, beside a fact one of `fields` changed. */
export function CorrectedNote({
  corrections,
  fields,
  bare = false,
}: {
  corrections: ItemCorrection[];
  fields: string[];
  /** Stands alone, with no " · " before it. */
  bare?: boolean;
}) {
  const latest = corrections
    .filter((c) => fields.includes(c.field))
    .sort((a, b) => b.correctedAt.getTime() - a.correctedAt.getTime())[0];
  if (!latest) return null;
  return (
    <>
      {bare ? null : " · "}
      <Link to={`/corrections#${latest.id}`}>
        Corrected {formatDay(latest.correctedAt)}
      </Link>
    </>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <tr>
      <th scope="row">{label}</th>
      <td>{children}</td>
    </tr>
  );
}

/**
 * Each filing behind the card, once: the proxy, then every distinct results
 * filing. Results come in ballot order, not filing order, so several results
 * filings are numbered rather than called amended.
 */
function sourceLinks(
  proxy: string | null,
  results: { source_url: string | null }[],
): [string, string][] {
  const filings = [
    ...new Set(results.flatMap((r) => (r.source_url ? [r.source_url] : []))),
  ].filter((href) => href !== proxy);
  return [
    ...(proxy ? [["Proxy statement", proxy] as [string, string]] : []),
    ...filings.map((href, i): [string, string] => [
      filings.length > 1 ? `Vote results ${i + 1}` : "Vote results",
      href,
    ]),
  ];
}

function Quote({ text }: { text: string }) {
  return <span className="fine"> “{text}”</span>;
}

/** Layer 1: what the filings say about the item, each fact quoted, with the filings linked once under Sources. */
export function ItemFacts({
  page,
  today,
  context,
}: {
  page: ItemPage;
  today: string;
  /** Added to the region's name where several items share a page. */
  context?: string;
}) {
  const { item, meeting, results, corrections } = page;
  const sources = sourceLinks(item.source_url ?? meeting.proxyUrl, results);
  const proposer = proposerLine({
    type: item.type ?? "",
    lead_filer: item.lead_filer,
    representative: item.representative,
    co_filers: item.co_filers,
  });
  const nominees = item.nominees ?? [];
  const upcoming = meeting.date >= today;
  const hasNominees = results.some((r) => r.nominee_name !== null);
  return (
    <section
      className="panel"
      aria-label={context ? `The facts, ${context}` : "The facts"}
    >
      <p className="layer">The facts</p>
      <table>
        <tbody>
          <Row label="What it asks">
            {item.request ?? item.source_quote}
            {item.request && item.source_quote ? (
              <Quote text={item.source_quote} />
            ) : null}
          </Row>
          {proposer ? (
            <Row label="Submitted by">
              {proposer.replace(/^submitted by /, "")}
              <CorrectedNote
                corrections={corrections}
                fields={["lead_filer", "representative", "co_filers"]}
              />
            </Row>
          ) : null}
          <Row label="Board recommends">
            {recommendationLabel(item.board_recommendation)}.
            {item.recommendation_quote ? (
              <Quote text={item.recommendation_quote} />
            ) : null}
            <CorrectedNote
              corrections={corrections}
              fields={["board_recommendation"]}
            />
          </Row>
          {item.vote_standard_text ? (
            <Row label="To pass">
              {item.vote_standard_text}
              {item.vote_standard_quote &&
              !sameWording(
                item.vote_standard_quote,
                item.vote_standard_text,
              ) ? (
                <Quote text={item.vote_standard_quote} />
              ) : null}
              <CorrectedNote
                corrections={corrections}
                fields={["vote_standard_text", "vote_base"]}
              />
            </Row>
          ) : null}
          {nominees.length > 0 && !hasNominees ? (
            <Row label="Nominees">
              {nominees.join(", ")}
              <CorrectedNote corrections={corrections} fields={["nominees"]} />
            </Row>
          ) : null}
          {item.status === "withdrawn" ? null : results.length > 0 ? (
            <Row label="Result">
              {hasNominees ? (
                <>
                  {corrections.some((c) => c.field === "nominees") ? (
                    <p>
                      <CorrectedNote
                        bare
                        corrections={corrections}
                        fields={["nominees"]}
                      />
                    </p>
                  ) : null}
                  <ul aria-label="Nominees" className="nominees">
                    {results.map((r) => (
                      <li key={r.id}>
                        <ResultBlock
                          result={r}
                          name={r.nominee_name ?? undefined}
                        />
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                results.map((r) => <ResultBlock key={r.id} result={r} />)
              )}
            </Row>
          ) : upcoming ? (
            <Row label="Vote">Vote on {formatDate(meeting.date, "long")}</Row>
          ) : (
            <Row label="Result">Results not published yet</Row>
          )}
          {sources.length > 0 ? (
            <Row label="Sources">
              {sources.map(([label, href], i) => (
                <span key={href}>
                  {i > 0 ? " · " : null}
                  <ExternalLink href={href}>{label} ↗</ExternalLink>
                </span>
              ))}
            </Row>
          ) : null}
        </tbody>
      </table>
    </section>
  );
}
