import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { BallotList } from "../app/components/BallotList";
import { Pager } from "../app/components/Pager";
import { SiteFooter } from "../app/components/SiteFooter";

const html = (el: React.ReactElement) =>
  renderToStaticMarkup(createElement(MemoryRouter, null, el));

it("says no meetings are scheduled, and still links Explore, when the list is empty", () => {
  const out = html(createElement(BallotList, { rows: [] }));
  // Announced like the filtered empty state, so the two read the same way.
  expect(out).toContain('<p role="status">No meetings are scheduled yet.</p>');
  expect(out).toContain("Most S&amp;P 500 companies file in March and April.");
  expect(out).toContain('href="/explore"');
  expect(out).toContain(">Browse companies in Explore</a>");
});

it("says a tagged company has no upcoming meeting, and links its page", () => {
  const out = html(
    createElement(BallotList, {
      rows: [],
      tagged: [{ ticker: "AAPL", name: "Apple" }],
    }),
  );
  expect(out).toContain("No upcoming meetings for these companies.");
  // Its own list, and a link name that says where it leads.
  expect(out).toContain('<ul class="company-links">');
  expect(out).not.toContain("ballot-list");
  expect(out).toMatch(
    /<a href="\/company\/AAPL"[^>]*>Apple<span class="visually-hidden">, past votes<\/span><\/a>/,
  );
  expect(out).not.toContain("No meetings are scheduled yet.");
});

it("draws each meeting as a card: ticker and kind, name and date, items, proxy date", () => {
  const out = html(
    createElement(BallotList, {
      rows: [
        {
          ticker: "FIXT",
          name: "Fixture Upcoming",
          meetingDate: "2099-06-01",
          kind: "annual",
          itemCount: 2,
          proxyFiledAt: new Date("2099-04-01T12:00:00Z"),
        },
        {
          ticker: "ONE",
          name: "One Item",
          meetingDate: "2099-06-02",
          kind: "special",
          itemCount: 1,
          proxyFiledAt: null,
        },
      ],
    }),
  );
  expect(out).not.toContain("No meetings are scheduled yet.");
  expect(out.match(/class="list-card"/g)).toHaveLength(2);
  expect(out).toContain('<p class="meta">FIXT · Annual meeting</p>');
  expect(out).toMatch(
    /<a class="list-card-link" href="\/company\/FIXT"[^>]*>Fixture Upcoming · <span class="date">June 1, 2099<\/span><\/a>/,
  );
  expect(out).toContain('<p class="sum">2 items</p>');
  expect(out).toContain('<p class="side">Proxy filed Apr 1, 2099</p>');
  expect(out).toContain('<p class="meta">ONE · Special meeting</p>');
  expect(out).toContain('<p class="sum">1 item</p>');
  // No proxy date: no side text, rather than "null".
  expect(out.match(/class="side"/g)).toHaveLength(1);
});

it("the footer links the revision history", () => {
  const out = html(createElement(SiteFooter));
  expect(out).toContain("<footer");
  expect(out).toMatch(/<a href="\/corrections"[^>]*>Revision History<\/a>/);
});

describe("Pager (BR-76: the whole season, 50 meetings a page)", () => {
  const pager = (page: number, pages: number) =>
    html(
      createElement(Pager, {
        page,
        pages,
        href: (p: number) => `/ballot?page=${p}`,
      }),
    );

  it("shows nothing when everything fits on one page", () => {
    expect(pager(1, 1)).toBe("");
  });

  it("links the next page from the first, with no previous link", () => {
    const out = pager(1, 3);
    expect(out).toContain("Page 1 of 3");
    expect(out).toMatch(/<a href="\/ballot\?page=2"[^>]*>Next page<\/a>/);
    expect(out).not.toContain("Previous page");
    expect(out).toContain('aria-label="Pages"');
  });

  it("links both ways from a middle page, and only back from the last", () => {
    expect(pager(2, 3)).toMatch(/href="\/ballot\?page=1"[^>]*>Previous page</);
    expect(pager(2, 3)).toMatch(/href="\/ballot\?page=3"[^>]*>Next page</);
    expect(pager(3, 3)).not.toContain("Next page");
  });
});
