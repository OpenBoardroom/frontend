import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { expect, it } from "vitest";
import { BallotList } from "../app/components/BallotList";
import { SiteFooter } from "../app/components/SiteFooter";

const html = (el: React.ReactElement) =>
  renderToStaticMarkup(createElement(MemoryRouter, null, el));

it("soon view with no rows says none in 30 days and links later meetings", () => {
  const out = html(
    createElement(BallotList, { rows: [], view: "soon", from: "2027-02-14" }),
  );
  expect(out).toContain("No meetings in the next 30 days.");
  expect(out).toMatch(/<a href="\/ballot\?later=1"[^>]*>Later meetings<\/a>/);
  expect(out).toContain("Most S&amp;P 500 companies file in March and April.");
  expect(out).toContain(">Browse companies in Explore</a>");
});

it("later view states its start date and links back", () => {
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
      ],
      view: "later",
      from: "2027-02-14",
    }),
  );
  expect(out).toContain("Meetings from February 14, 2027 on.");
  expect(out).toMatch(/<a href="\/ballot"[^>]*>Next 30 days<\/a>/);
  expect(out).not.toContain("Later meetings");
  expect(out).toContain("June 1, 2099");
});

it("later view with no rows says none scheduled", () => {
  const out = html(
    createElement(BallotList, { rows: [], view: "later", from: "2027-02-14" }),
  );
  expect(out).toContain("No later meetings are scheduled yet.");
  expect(out).not.toContain("No meetings in the next 30 days.");
  expect(out).toContain("Most S&amp;P 500 companies file in March and April.");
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
      view: "soon",
      from: "2099-07-01",
    }),
  );
  expect(out).not.toContain("No meetings in the next 30 days.");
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

it("the Ballot intro says which meetings each view lists", async () => {
  const { default: Ballot } = await import("../app/routes/ballot");
  const page = (view: "soon" | "later") =>
    html(
      createElement(Ballot, {
        loaderData: { rows: [], view, from: "2027-02-14" },
      } as never),
    );
  expect(page("soon")).toContain(
    "Shareholder meetings in the next 30 days, soonest first.",
  );
  expect(page("later")).toContain("Later shareholder meetings, soonest first.");
});
