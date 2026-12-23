import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { CompanyList } from "../app/components/CompanyList";

const html = (el: React.ReactElement) =>
  renderToStaticMarkup(createElement(MemoryRouter, null, el));

const ROW = {
  ticker: "BRK-B",
  name: "Berkshire Hathaway",
  label: { text: "Results filed May 8", at: new Date("2026-05-08") },
  meetingDate: "2026-05-02",
  kind: "annual",
  itemCount: 5,
};

describe("CompanyList", () => {
  it("draws each company as a card: ticker and meeting, name, items, latest filing", () => {
    const out = html(createElement(CompanyList, { rows: [ROW], more: false }));
    expect(out).toContain('<ul class="explore-list">');
    expect(out).toContain('<p class="meta">BRK-B · 2026 annual meeting</p>');
    expect(out).toMatch(
      /<a class="list-card-link" href="\/company\/BRK-B"[^>]*>Berkshire Hathaway<\/a>/,
    );
    expect(out).toContain('<p class="sum">5 items</p>');
    expect(out).toContain('<p class="side">Results filed May 8</p>');
  });

  it("leaves the side empty with no filing label, and says when the list is cut", () => {
    const out = html(
      createElement(CompanyList, {
        rows: [{ ...ROW, label: null, itemCount: 1, kind: "special" }],
        more: true,
      }),
    );
    expect(out).toContain('<p class="meta">BRK-B · 2026 special meeting</p>');
    expect(out).toContain('<p class="sum">1 item</p>');
    expect(out).not.toContain('class="side"');
    expect(out).toContain("Showing the 50 companies with the latest filings.");
  });
});
