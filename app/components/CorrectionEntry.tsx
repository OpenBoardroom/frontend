import {
  accessionLinks,
  fieldLabel,
  formatCorrectionValue,
  formatDay,
} from "~/lib/ballot";
import type { ItemCorrection } from "~/server/ballot";
import { ExternalLink } from "./ExternalLink";

/** One correction in the log's form: date and field, before and after, and the reason with its filing linked. */
export function CorrectionEntry({
  correction: c,
  cik,
}: {
  correction: ItemCorrection;
  cik: string;
}) {
  return (
    <>
      <strong>
        {formatDay(c.correctedAt)} · {fieldLabel(c.field)}
      </strong>
      <br />
      Before: {formatCorrectionValue(c.before)}
      <br />
      After: {formatCorrectionValue(c.after)}
      <br />
      Reason:{" "}
      {accessionLinks(c.reason, cik).map((part, i) =>
        part.href ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: the parts are a fixed split of one string, and the same accession can appear twice.
          <ExternalLink href={part.href} key={i}>
            {part.text}
          </ExternalLink>
        ) : (
          part.text
        ),
      )}
    </>
  );
}
