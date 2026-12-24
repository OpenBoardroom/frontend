import type { Selectable } from "kysely";
import type { Status } from "~/server/ballot";
import { COMPANY_NAMES } from "../content/company-names";
import { CORRECTION_FIELDS } from "../content/correction-fields";
import type { PublishedVoteResults } from "../server/db/schema";

/** A vote-results row with its counts as numbers (the database sends int8 as text). */
type CountKey =
  | "abstentions"
  | "broker_non_votes"
  | "votes_against"
  | "votes_for"
  | "votes_one_year"
  | "votes_three_years"
  | "votes_two_years"
  | "votes_withheld";

export type VoteResult = Omit<Selectable<PublishedVoteResults>, CountKey> & {
  [K in CountKey]: number | null;
};

export type ItemText = {
  kind: string;
  body: string | null;
  origin: string | null;
  reviewStatus: string;
};
export type Text = { body: string };

const NO_OUTCOME_NOTE =
  "The company's report gives the counts but doesn't state the outcome.";

const OUTCOME_LABELS: Record<string, string> = {
  passed: "Passed",
  failed: "Failed",
  elected: "Elected",
  not_elected: "Not elected",
  not_presented: "Not presented at the meeting",
  one_year: "Every year",
  two_years: "Every two years",
  three_years: "Every three years",
};

const CHECKED = "Drafted with AI from the proxy and checked by a person";
const UNCHECKED =
  "Drafted with AI from the proxy · not yet checked by a person";

/**
 * The arguments section's one label, over the texts it shows. Any unchecked
 * model text makes the whole label unchecked, so nothing unchecked reads as
 * checked; a checked model text covers a reviewer's text beside it. Unknown
 * origins, and a section showing no text, get no label (spec goal 3, #79).
 */
export function sectionNote(
  texts: Pick<ItemText, "origin" | "reviewStatus">[],
): string {
  const model = texts.filter((t) => t.origin === "model");
  if (model.some((t) => t.reviewStatus !== "approved")) return UNCHECKED;
  if (model.length > 0) return CHECKED;
  if (texts.some((t) => t.origin === "reviewer"))
    return "Written by a reviewer";
  return "";
}

const SHAREHOLDER_PENDING =
  "The summary and each side's arguments are being reviewed and will appear here. Until then, read both sides in the proxy statement";
const MANAGEMENT_PENDING =
  "The summary is being reviewed and will appear here. Until then, read the item in the proxy statement";

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export function proposerLine(i: {
  type: string;
  lead_filer: string | null;
  representative: string | null;
  co_filers: string[] | null;
}): string | null {
  if (i.type === "management") return null;
  if (i.lead_filer) {
    const co = i.co_filers ?? [];
    return co.length > 0
      ? `submitted by ${i.lead_filer}, with ${joinNames(co)}`
      : `submitted by ${i.lead_filer}`;
  }
  if (i.representative) {
    return `submitted by ${i.representative} on behalf of an unnamed client`;
  }
  return "submitted by a shareholder the company did not name";
}

/** Share of votes for among votes for or against, to one decimal place. */
export function shareFor(r: {
  votes_for: number | null;
  votes_against: number | null;
}): number | null {
  const total = (r.votes_for ?? 0) + (r.votes_against ?? 0);
  if (total === 0) return null;
  return Math.round(((r.votes_for ?? 0) / total) * 1000) / 10;
}

/** The company's own outcome, never one the site computes. */
export function resultLine(r: VoteResult): {
  outcome: string | null;
  note: string | null;
} {
  if (r.outcome === null) return { outcome: null, note: NO_OUTCOME_NOTE };
  return { outcome: OUTCOME_LABELS[r.outcome] ?? r.outcome, note: null };
}

/**
 * One side's argument: its text, "none" when a reviewer approved an empty
 * text (the filing has no statement from that side), or "pending" when no
 * text is approved yet. Only "none" may be shown as "posted no comment".
 */
export type Side =
  { state: "text"; text: Text } | { state: "none" } | { state: "pending" };
export type Who = "proponent" | "board";

export function sidePlaceholder(who: Who, state: "none" | "pending"): string {
  return state === "none"
    ? `The ${who} posted no comment.`
    : `The ${who}'s statement is still under review.`;
}

export function discussionFor(
  type: string,
  texts: ItemText[],
): {
  summary: Text | null;
  proponent: Side | null;
  board: Side | null;
  showSides: boolean;
  pendingNote: string | null;
  /** The section's one status label; empty when it shows no text. */
  note: string;
} {
  const shown: ItemText[] = [];
  const text = (t: ItemText): Text | null => {
    if (!t.body?.trim()) return null;
    shown.push(t);
    return { body: t.body };
  };
  const find = (kind: string) => texts.find((x) => x.kind === kind);
  const side = (kind: string): Side => {
    const t = find(kind);
    if (!t) return { state: "pending" };
    const body = text(t);
    if (body) return { state: "text", text: body };
    // An empty text is "no comment" only once a person has checked it; an
    // unchecked model judgment that nothing was said isn't shown as fact.
    return t.reviewStatus === "approved"
      ? { state: "none" }
      : { state: "pending" };
  };
  const management = type === "management";
  const s = find("summary");
  const summary = s ? text(s) : null;
  const proponent = management ? null : side("proponent_argument");
  const board = management ? null : side("board_argument");
  const showSides = [proponent, board].some(
    (x) => x !== null && x.state !== "pending",
  );
  const pendingNote =
    summary || showSides
      ? null
      : management
        ? MANAGEMENT_PENDING
        : SHAREHOLDER_PENDING;
  return {
    summary,
    proponent,
    board,
    showSides,
    pendingNote,
    note: sectionNote(shown),
  };
}

export function fieldLabel(field: string): string {
  return CORRECTION_FIELDS[field] ?? field.replaceAll("_", " ");
}

export function formatCorrectionValue(v: unknown): string {
  if (v === null || v === undefined || v === "") return "(none)";
  if (Array.isArray(v)) return v.length === 0 ? "(none)" : v.join(", ");
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

/** True when two wordings differ only in case, quote marks, trailing punctuation or spacing. */
export function sameWording(a: string, b: string): boolean {
  const plain = (t: string) =>
    t
      .toLowerCase()
      .replace(/["'\u201c\u201d\u2018\u2019]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/[.,;:!]+$/, "")
      .trim();
  return plain(a) === plain(b);
}

/** Splits a correction's reason so each EDGAR accession number becomes a link to its filing. */
export function accessionLinks(
  reason: string,
  cik: string,
): { text: string; href?: string }[] {
  const parts: { text: string; href?: string }[] = [];
  const pattern = /\d{10}-\d{2}-\d{6}/g;
  const bareCik = cik.replace(/^0+/, "");
  let last = 0;
  for (const m of reason.matchAll(pattern)) {
    if (m.index > last) parts.push({ text: reason.slice(last, m.index) });
    parts.push({
      text: m[0],
      href: `https://www.sec.gov/Archives/edgar/data/${bareCik}/${m[0].replaceAll("-", "")}/`,
    });
    last = m.index + m[0].length;
  }
  if (last < reason.length) parts.push({ text: reason.slice(last) });
  return parts.length > 0 ? parts : [{ text: reason }];
}

const SUFFIXES = new Set([
  "INC",
  "CORP",
  "CORPORATION",
  "CO",
  "COMPANY",
  "LTD",
  "PLC",
  "LLC",
  "LP",
  "&",
]);

const SMALL_WORDS = new Set(["OF", "AND", "THE"]);

/** EDGAR's upper-case registrant name as the site shows it. */
export function displayName(companyName: string, ticker: string): string {
  const override = COMPANY_NAMES[ticker];
  if (override) return override;
  const words = companyName
    .toUpperCase()
    .replace(/[\\/][A-Z]*[\\/]?/g, " ")
    .replace(/[.,]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  while (words.length > 1 && SUFFIXES.has(words[words.length - 1] ?? "")) {
    words.pop();
  }
  return words
    .map((w, i) =>
      i > 0 && SMALL_WORDS.has(w)
        ? w.toLowerCase()
        : w.charAt(0) + w.slice(1).toLowerCase(),
    )
    .join(" ");
}

const NY = "America/New_York";

/**
 * Which filing sets a company's place in Explore, and its label. Only the
 * filing kinds in `forms` count; the later one wins and a tie goes to results.
 */
export function filingLabel(
  m: {
    proxy_filed_at: Date | null;
    results_filed_at: Date | null;
    results_amended: boolean | null;
  },
  forms: ("proxy" | "results")[],
  now: Date = new Date(),
): { text: string; at: Date } | null {
  const proxy = forms.includes("proxy") ? m.proxy_filed_at : null;
  const results = forms.includes("results") ? m.results_filed_at : null;
  if (!proxy && !results) return null;
  const useResults = results !== null && (proxy === null || results >= proxy);
  const at = (useResults ? results : proxy) as Date;
  const verb = useResults
    ? m.results_amended
      ? "Results amended"
      : "Results filed"
    : "Proxy filed";
  return { text: `${verb} ${filingDate(at, now)}`, at };
}

/** A filing's New York date, "Mar 3", with the year when it isn't this year's. */
function filingDate(at: Date, now: Date): string {
  const year = (d: Date) =>
    new Intl.DateTimeFormat("en-US", { timeZone: NY, year: "numeric" }).format(
      d,
    );
  return new Intl.DateTimeFormat("en-US", {
    timeZone: NY,
    month: "short",
    day: "numeric",
    ...(year(at) === year(now) ? {} : { year: "numeric" }),
  }).format(at);
}

/** "2026-01-15" as "January 15, 2026" (`long`) or "Jan 15" (`short`). Dates carry no time zone. */
export function formatDate(ymd: string, style: "long" | "short"): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: style === "long" ? "long" : "short",
    day: "numeric",
    ...(style === "long" ? { year: "numeric" } : {}),
  }).format(d);
}

/** A moment as New York's calendar day, e.g. "Dec 1, 2026". */
export function formatDay(d: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: NY,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(d);
}

/** Today's date in New York, as YYYY-MM-DD. */
export function newYorkToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: NY }).format(now);
}

export function formatCount(n: number): string {
  return n.toLocaleString("en-US");
}

export function kindLabel(kind: string): string {
  return kind === "special" ? "Special meeting" : "Annual meeting";
}

export function typeLabel(type: string): string {
  return type === "management" ? "Management proposal" : "Shareholder proposal";
}

/** Binding, or advisory (which includes precatory proposals). */
export function effectLabel(effect: string | null): string | null {
  if (effect === null) return null;
  return effect === "binding" ? "Binding" : "Advisory (not binding)";
}

const RECOMMENDATIONS: Record<string, string> = {
  for: "For",
  against: "Against",
  abstain: "Abstain",
  none: "No recommendation",
  for_each_nominee: "For each nominee",
  one_year: "One year",
  two_years: "Two years",
  three_years: "Three years",
};

export function recommendationLabel(r: string | null): string {
  if (r === null) return "No recommendation";
  return RECOMMENDATIONS[r] ?? r.replaceAll("_", " ");
}

/**
 * Where an item stands, by the same rules as its card's result line: withdrawn
 * first, then reported (a published result), then whether its meeting is
 * still ahead (today counts as ahead) or has passed unreported.
 */
export function itemStatus(
  status: string,
  hasResult: boolean,
  meetingDate: string,
  today: string,
): Status {
  if (status === "withdrawn") return "withdrawn";
  if (hasResult) return "closed";
  return meetingDate >= today ? "active" : "pending";
}

/**
 * The result line on an item's collapsed card, and the share for its small
 * bar when the item had a single for/against vote. The outcome is always the
 * company's own; the site never computes one.
 */
export function cardResult(
  status: string,
  results: VoteResult[],
  meetingDate: string,
  today: string,
): { text: string; share: number | null } {
  const only = (text: string) => ({ text, share: null });
  // The same rule as the status filters, so a card never contradicts them.
  switch (itemStatus(status, results.length > 0, meetingDate, today)) {
    case "withdrawn":
      return only("Withdrawn");
    case "active":
      return only(`Vote on ${formatDate(meetingDate, "short")}`);
    case "pending":
      return only("Results not published yet");
    case "closed":
      break;
  }
  if (results.some((r) => r.nominee_name !== null)) {
    const stated = results.filter((r) => r.outcome !== null);
    if (stated.length === results.length) {
      const elected = stated.filter((r) => r.outcome === "elected").length;
      return only(
        elected === results.length
          ? "All elected"
          : `${elected} of ${results.length} elected`,
      );
    }
    return only(
      stated.length === 0
        ? "Counts only; the company states no outcome"
        : `Outcome stated for ${stated.length} of ${results.length} nominees`,
    );
  }
  const [r] = results;
  if (!r) return only("");
  const { outcome } = resultLine(r);
  const share = shareFor(r);
  const pct = share === null ? null : `${share.toFixed(1)}% for`;
  return {
    text: [outcome ?? "Outcome not stated", pct].filter(Boolean).join(" · "),
    share,
  };
}

/** A meeting's "Proxy filed …" line, worded as Explore's labels; null without a date. */
export function proxyLabel(
  at: Date | null,
  now: Date = new Date(),
): string | null {
  return at ? `Proxy filed ${filingDate(at, now)}` : null;
}
