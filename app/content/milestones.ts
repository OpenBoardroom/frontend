// License: CC BY-NC-SA 4.0 plus an additional permission (see README.md, "License").
// The roadmap's milestones (spec 2026-11-29-roadmap-page-design.md). Written for
// supporters and shareholders: why each one matters and when, anchored to proxy
// seasons. A done milestone gives its month; a future one gives a season, never
// a date (enforced by `timingProblem` in app/lib/roadmap.ts). The list is in
// status order, as the timeline shows it (enforced by `orderProblem`). Quinn
// edits this list by PR, and every line is checked against the handbook's
// content neutrality rules.
export type Milestone = {
  title: string;
  why: string;
  status: "done" | "in-progress" | "next" | "later";
  when: string;
};

export const MILESTONES: Milestone[] = [
  {
    title: "Foundations",
    why: "Open code and public working rules, so anyone can see how the platform is built, and a plan to move it to nonprofit ownership.",
    status: "done",
    when: "November 2026",
  },
  {
    title: "Ballot data for the S&P 100",
    why: "Every 2026 proxy statement for the S&P 100 is turned into ballot items, each linked to the filing it came from.",
    status: "done",
    when: "November 2026",
  },
  {
    title: "Review and vote results",
    why: "Each summary is drafted by an AI model and published with its status until a person checks it. Vote results are matched to each company's own report.",
    status: "done",
    when: "November 2026",
  },
  {
    title: "Public site with real ballot items",
    why: "See what's on each company's ballot, who proposed each item, and the board's recommendation, with the source for every fact.",
    status: "done",
    when: "December 2026",
  },
  {
    title: "Data-quality checks for vote disclosures",
    why: "Published checks, the same for every company, of whether vote standards and results are disclosed and labelled where readers and tools can find them.",
    status: "in-progress",
    when: "later",
  },
  {
    title: "Nonprofit ownership",
    why: "The code, data and accounts move from Boardroom LLC to a nonprofit, so no private owner controls the platform.",
    status: "in-progress",
    when: "later",
  },
  {
    title: "Ballot data for the S&P 500",
    why: "Ballots for the rest of the S&P 500 are added as their proxy statements arrive.",
    status: "in-progress",
    when: "during the 2027 season",
  },
  {
    title: "Launch for the 2027 proxy season",
    why: "Upcoming S&P 500 ballots appear as companies file their proxy statements, so shareholders can read them before they vote.",
    status: "next",
    when: "during the 2027 season",
  },
  {
    title: "2026 ballots for the S&P 500",
    why: "Last season's ballots and results for each company, so this year's votes can be read against them.",
    status: "later",
    when: "later",
  },
  {
    title: "Discussion threads, sharing, and accounts",
    why: "Discussion threads with replies on each ballot item, non-binding polls of what readers think, watchlists, and notifications, with an account to take part.",
    status: "later",
    when: "later",
  },
];
