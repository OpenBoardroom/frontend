// License: CC BY-NC-SA 4.0 plus an additional permission (see README.md, "License").
// The site's navigation and the Roadmap page's copy
// (spec 2026-11-26-site-navigation-shell-design.md).

export type NavLink = { label: string; to: string };
export type Page = { title: string; description: string };

export const NAV_LINKS: readonly NavLink[] = [
  { label: "About", to: "/" },
  { label: "Ballot", to: "/ballot" },
  { label: "Explore", to: "/explore" },
  { label: "Roadmap", to: "/roadmap" },
];

export const SEARCH_LABEL =
  "Search companies, proposal titles, statuses, or filing types";

/** Ballot's box: every meeting is upcoming, so no status or filing type. */
export const BALLOT_SEARCH_LABEL = "Search companies or proposal titles";

export const PAGES: { roadmap: Page } = {
  // Spec 2026-11-29-roadmap-page-design.md.
  roadmap: {
    title: "Roadmap",
    description:
      "What OpenBoardroom is building, why each step matters to shareholders, and when, by proxy season.",
  },
};

export const ROADMAP_INTRO = "What we're building, why it matters, and when.";
