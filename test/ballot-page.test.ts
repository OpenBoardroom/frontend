import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { expect, it } from "vitest";
import { BallotList } from "../app/components/BallotList";
import { SiteFooter } from "../app/components/SiteFooter";

const html = (el: React.ReactElement) =>
  renderToStaticMarkup(createElement(MemoryRouter, null, el));

it("says no meetings are scheduled, and still links Explore, when the list is empty", () => {
  const out = html(createElement(BallotList, { rows: [] }));
  expect(out).toContain("No meetings are scheduled yet.");
  expect(out).toContain("Most S&amp;P 100 companies file in March and April.");
  expect(out).toContain('href="/explore"');
  expect(out).toContain(">Browse companies in Explore</a>");
});

it("lists each meeting with its date, company link, kind, and item count", () => {
  const out = html(
    createElement(BallotList, {
      rows: [
        {
          ticker: "FIXT",
          name: "Fixture Upcoming Co (FIXT)",
          meetingDate: "2099-06-01",
          kind: "annual",
          itemCount: 2,
        },
        {
          ticker: "ONE",
          name: "One Item Co (ONE)",
          meetingDate: "2099-06-02",
          kind: "special",
          itemCount: 1,
        },
      ],
    }),
  );
  expect(out).not.toContain("No meetings are scheduled yet.");
  expect(out).toMatch(
    /<a href="\/company\/FIXT"[^>]*>Fixture Upcoming Co \(FIXT\)<\/a>/,
  );
  expect(out).toContain("June 1, 2099");
  expect(out).toContain("Annual meeting");
  expect(out).toContain("2 items");
  expect(out).toContain("Special meeting");
  expect(out).toContain("1 item<");
});

it("the footer links the correction log", () => {
  const out = html(createElement(SiteFooter));
  expect(out).toContain("<footer");
  expect(out).toMatch(/<a href="\/corrections"[^>]*>Corrections<\/a>/);
});
