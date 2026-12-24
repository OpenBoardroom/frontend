import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { ProposalList } from "../app/components/ProposalList";

const html = (el: React.ReactElement) =>
  renderToStaticMarkup(createElement(MemoryRouter, null, el));

const ROW = {
  ticker: "BRK-B",
  companyName: "Berkshire Hathaway",
  meetingDate: "2026-05-02",
  number: "2",
  title: "Report on Political Contributions",
  withdrawn: false,
};

describe("ProposalList", () => {
  it("says so, as a status, when nothing matches", () => {
    const out = html(
      createElement(ProposalList, { rows: [], empty: "Nothing here." }),
    );
    expect(out).toContain('<p role="status">Nothing here.</p>');
    expect(out).toContain(">Proposals</h2>");
  });

  it("draws a withdrawn proposal as a card marked on the side", () => {
    const out = html(
      createElement(ProposalList, {
        rows: [{ ...ROW, withdrawn: true }],
        empty: "",
      }),
    );
    expect(out).toContain('class="list-card"');
    expect(out).toContain(
      '<p class="meta">Berkshire Hathaway · May 2, 2026 · Proposal 2</p>',
    );
    expect(out).toMatch(
      /<a class="list-card-link" href="\/company\/BRK-B\/2026-05-02\/2"[^>]*>Report on Political Contributions<\/a>/,
    );
    expect(out).toContain('<p class="side">Withdrawn</p>');
  });

  it("leaves the mark off other proposals", () => {
    const out = html(
      createElement(ProposalList, {
        rows: [ROW, { ...ROW, number: "4", withdrawn: false }],
        empty: "",
      }),
    );
    expect(out).not.toContain("Withdrawn");
  });
});
