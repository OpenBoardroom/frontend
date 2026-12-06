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

function Quote({ text }: { text: string }) {
  return <span className="fine"> “{text}”</span>;
}

/** Layer 1: what the filings say about the item, each fact quoted and linked to its source. */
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
  const proxy = item.source_url ?? meeting.proxyUrl;
  const proxyLink = proxy ? (
    <>
      {" · "}
      <ExternalLink href={proxy}>proxy ↗</ExternalLink>
    </>
  ) : null;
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
            {proxyLink}
          </Row>
          {proposer ? (
            <Row label="Submitted by">
              {proposer.replace(/^submitted by /, "")}
              <CorrectedNote
                corrections={corrections}
                fields={["lead_filer", "representative", "co_filers"]}
              />
              {proxyLink}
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
            {proxyLink}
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
              {proxyLink}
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
        </tbody>
      </table>
    </section>
  );
}
