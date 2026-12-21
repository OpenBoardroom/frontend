/**
 * Plain labels for the internal column names a correction can touch, shown in
 * the revision history. Each label names the field; none says whether the
 * correction helps or hurts anyone.
 */
export const CORRECTION_FIELDS: Record<string, string> = {
  vote_standard_text: "What it takes to pass",
  status: "Status",
  lead_filer: "Submitted by",
  representative: "Represented by",
  nominees: "Nominees",
  summary: "Summary",
  vote_base: "Votes counted toward the result",
};
