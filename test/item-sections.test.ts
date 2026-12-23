import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { ExampleList } from "../app/components/ExampleList";
import { ItemCard } from "../app/components/ItemCard";
import { ItemDiscussion } from "../app/components/ItemDiscussion";
import { ItemFacts } from "../app/components/ItemFacts";
import type { ItemText } from "../app/lib/ballot";
import type { ItemPage } from "../app/server/ballot";

const html = (el: React.ReactElement) =>
  renderToStaticMarkup(createElement(MemoryRouter, null, el));

// Only the fields the item components read; the rest of ItemFields is
// irrelevant here.
const fixturePage = (over: Record<string, unknown> = {}): ItemPage =>
  ({
    ticker: "FIXT",
    cik: "1",
    companyName: "Fixture Co",
    meeting: { id: "1", date: "2099-06-01", kind: "annual", proxyUrl: null },
    item: {
      number: "2",
      title: "Ratification of Auditor",
      type: "management",
      effect: null,
      request: "Ratify the auditor.",
      source_quote: null,
      source_url: null,
      lead_filer: null,
      representative: null,
      co_filers: null,
      board_recommendation: "for",
      recommendation_quote: null,
      vote_standard_text: null,
      vote_standard_quote: null,
      nominees: null,
      status: "active",
    },
    itemCount: 2,
    texts: [],
    results: [],
    corrections: [],
    ...over,
  }) as unknown as ItemPage;

const t = (kind: string, body: string | null): ItemText => ({
  kind,
  body,
  origin: "model",
  reviewStatus: "approved",
});

const withStatus = (
  kind: string,
  body: string,
  reviewStatus: string,
): ItemText => ({ kind, body, origin: "model", reviewStatus });

const discussion = (type: string, texts: ItemText[]) =>
  html(
    createElement(ItemDiscussion, {
      type,
      texts,
      proxyUrl: "https://www.sec.gov/proxy.htm",
      corrections: [],
    }),
  );

describe("ItemDiscussion", () => {
  it("labels the section The arguments and puts the proponents before the board, in columns", () => {
    const out = discussion("shareholder", [
      t("summary", "SUMMARY"),
      t("proponent_argument", "PROPONENT-TEXT"),
      t("board_argument", "BOARD-TEXT"),
    ]);
    expect(out).toContain(">The arguments</p>");
    expect(out).toContain('aria-label="The arguments"');
    expect(out).not.toContain("State of discussion");
    expect(out).toContain('class="sides"');
    const proponents = out.indexOf('class="side-by">Proponents<');
    const board = out.indexOf('class="side-by">Board<');
    expect(proponents).toBeGreaterThan(-1);
    expect(board).toBeGreaterThan(proponents);
    expect(out.indexOf("PROPONENT-TEXT")).toBeGreaterThan(proponents);
    expect(out.indexOf("PROPONENT-TEXT")).toBeLessThan(board);
    expect(out.indexOf("BOARD-TEXT")).toBeGreaterThan(board);
    expect(out.indexOf("In brief:")).toBeLessThan(out.indexOf('class="sides"'));
    expect(out).not.toContain("argues</p>");
  });

  it("shows one label, last, and the cautious one on a mixed section", () => {
    const out = discussion("shareholder", [
      withStatus("summary", "SUMMARY", "approved"),
      withStatus("proponent_argument", "PROPONENT-TEXT", "pending"),
      withStatus("board_argument", "BOARD-TEXT", "approved"),
    ]);
    const checked = "Drafted with AI from the proxy and checked by a person";
    const pending =
      "Drafted with AI from the proxy · not yet checked by a person";
    expect(out.split(pending)).toHaveLength(2);
    expect(out).not.toContain(checked);
    // After both sides, as the section's last element.
    expect(out.indexOf(pending)).toBeGreaterThan(out.indexOf("BOARD-TEXT"));
    expect(out).toMatch(
      /<p class="fine">Drafted with AI from the proxy · not yet checked by a person\. <a href="\/#how"[^>]*>How\?<\/a><\/p><\/section>$/,
    );
  });

  it("shows no label when the section shows no text", () => {
    const out = discussion("shareholder", [
      t("proponent_argument", null),
      t("board_argument", null),
    ]);
    expect(out).toContain("The board posted no comment.");
    expect(out).not.toContain("How?");
  });

  it("says the board posted no comment when its approved text is empty", () => {
    const out = discussion("shareholder", [
      t("proponent_argument", "P"),
      t("board_argument", null),
    ]);
    expect(out).toContain("The board posted no comment.");
    expect(out).not.toContain("still under review");
  });

  it("says the board's statement is under review when none is approved", () => {
    const out = discussion("shareholder", [t("proponent_argument", "P")]);
    expect(out).toContain("The board&#x27;s statement is still under review.");
    expect(out).not.toContain("posted no comment");
  });

  it("shows a management item's summary without columns", () => {
    const out = discussion("management", [t("summary", "S")]);
    expect(out).toContain("S");
    expect(out).not.toContain('class="sides"');
    expect(out).not.toContain('class="side-by"');
  });

  it("keeps the pending note and proxy link when nothing is approved", () => {
    const out = discussion("shareholder", []);
    expect(out).toContain("are being reviewed and will appear here");
    expect(out).toContain('href="https://www.sec.gov/proxy.htm"');
    expect(out).not.toContain('class="sides"');
  });
});

describe("ItemFacts", () => {
  it("labels the section The facts", () => {
    const page = fixturePage();
    const out = html(createElement(ItemFacts, { page, today: "2026-12-05" }));
    expect(out).toContain(">The facts</p>");
    expect(out).toContain('aria-label="The facts"');
    expect(out).not.toContain("from the company");
  });

  const result = (id: string, url: string | null) => ({
    id,
    nominee_name: null,
    outcome: "passed",
    votes_for: 10,
    votes_against: 1,
    abstentions: null,
    votes_withheld: null,
    broker_non_votes: null,
    votes_one_year: null,
    votes_two_years: null,
    votes_three_years: null,
    outcome_quote: null,
    source_url: url,
  });
  const PROXY = "https://www.sec.gov/proxy.htm";
  const RESULTS = "https://www.sec.gov/8k.htm";
  const sourcesRow = (out: string) =>
    out.slice(out.lastIndexOf("<tr>"), out.lastIndexOf("</tr>"));

  it("links each filing once, in a last Sources row", () => {
    const base = fixturePage();
    const page = fixturePage({
      item: {
        ...base.item,
        source_url: PROXY,
        source_quote: "Ratify the auditor",
        recommendation_quote: "FOR",
        vote_standard_text: "A majority of votes cast",
        type: "shareholder",
        lead_filer: "A Filer",
      },
      meeting: { ...base.meeting, date: "2026-01-15" },
      results: [result("1", RESULTS), result("2", RESULTS)],
    });
    const out = html(createElement(ItemFacts, { page, today: "2026-12-05" }));
    expect(out).not.toContain("proxy ↗");
    expect(out).not.toContain("Results filing");
    expect(out.split(`href="${PROXY}"`)).toHaveLength(2);
    expect(out.split(`href="${RESULTS}"`)).toHaveLength(2);
    const row = sourcesRow(out);
    expect(row).toContain('<th scope="row">Sources</th>');
    expect(row).toMatch(/>Proxy statement ↗<.* · <a [^>]*>Vote results ↗</);
  });

  it("falls back to the meeting's proxy and numbers several results filings", () => {
    const base = fixturePage();
    const page = fixturePage({
      meeting: { ...base.meeting, date: "2026-01-15", proxyUrl: PROXY },
      results: [result("1", RESULTS), result("2", "https://x.test/8ka.htm")],
    });
    const row = sourcesRow(
      html(createElement(ItemFacts, { page, today: "2026-12-05" })),
    );
    expect(row).toContain(`href="${PROXY}"`);
    expect(row).toContain(">Vote results 1 ↗<");
    expect(row).toContain(">Vote results 2 ↗<");
  });

  it("lists a filing once even when the proxy and results share it", () => {
    const base = fixturePage();
    const page = fixturePage({
      meeting: { ...base.meeting, date: "2026-01-15", proxyUrl: PROXY },
      results: [result("1", PROXY)],
    });
    const row = sourcesRow(
      html(createElement(ItemFacts, { page, today: "2026-12-05" })),
    );
    expect(row.split(`href="${PROXY}"`)).toHaveLength(2);
    expect(row).not.toContain("Vote results");
  });

  it("leaves out Sources when there is no filing link", () => {
    const out = html(
      createElement(ItemFacts, { page: fixturePage(), today: "2026-12-05" }),
    );
    expect(out).not.toContain("Sources");
  });
});

describe("ExampleList", () => {
  it("matches the item page's labels", () => {
    const out = html(createElement(ExampleList));
    expect(out).toContain(">The facts</p>");
    expect(out).toContain(">The arguments</p>");
    expect(out).toContain(">Community</span>");
    expect(out).toContain('class="side-by">Proponents<');
    expect(out).toContain('class="side-by">Board<');
    expect(out).not.toMatch(/\d · (The facts|The arguments|Community)/);
    expect(out).not.toContain("argues</p>");
  });

  it("ends each example with a Corrections? section that explains reports, with no form", () => {
    const out = html(createElement(ExampleList));
    const sections = out.split('<details class="panel report">').slice(1);
    expect(sections).toHaveLength(3);
    for (const s of sections) {
      const section = s.slice(0, s.indexOf("</details>"));
      expect(section).toContain(">Corrections?</span>");
      expect(section).toContain("Reports are anonymous");
      expect(section).not.toContain("<form");
      expect(section).not.toContain("<select");
    }
  });

  it("lays each example out as the live card, with a copy link to its anchor", () => {
    const out = html(createElement(ExampleList));
    const cards = out.split('<div class="item-card" id="').slice(1);
    expect(cards).toHaveLength(3);
    expect(out).not.toContain('<details class="item" id=');
    for (const c of cards) {
      const id = c.slice(0, c.indexOf('"'));
      const above = c.slice(0, c.indexOf('<details class="item">'));
      expect(above).toContain('class="meta"');
      expect(above).toMatch(
        new RegExp(
          `<a [^>]*href="/#${id}"[^>]*>.*Copy link to the example, Proposal \\d+, [A-Z][a-z]+ \\d+, \\d{4}</span></a>`,
          "s",
        ),
      );
      const summary = c.slice(c.indexOf("<summary"), c.indexOf("</summary>"));
      expect(summary).not.toContain("<a ");
    }
  });

  it("words the result share as the live pages do", () => {
    const out = html(createElement(ExampleList));
    expect(out).toContain("14.2% of votes for or against were for");
    expect(out).not.toContain("of votes cast in favor");
  });
});

describe("ItemCard", () => {
  const TODAY = "2026-12-05";
  const summaryOf = (out: string) =>
    out.slice(out.indexOf("<summary"), out.indexOf("</summary>"));

  it("is a closed card whose header has the meta line, title, ask, and result", () => {
    const out = html(
      createElement(ItemCard, { page: fixturePage(), today: TODAY }),
    );
    expect(out.startsWith('<div class="item-card">')).toBe(true);
    // The meta line and its copy link sit above the summary: axe forbids
    // interactive content inside <summary>.
    const above = out.slice(0, out.indexOf('<details class="item">'));
    expect(above).toContain("Fixture Co · June 1, 2099 · Proposal 2");
    expect(above).toMatch(
      /<a [^>]*href="\/company\/FIXT\/2099-06-01\/2"[^>]*>.*Copy link to Proposal 2, June 1, 2099<\/span><\/a>/s,
    );
    const head = summaryOf(out);
    expect(head).toContain("<h3>Ratification of Auditor</h3>");
    expect(head).toContain("Ratify the auditor.");
    expect(head).toContain("Vote on Jun 1");
    // axe: no interactive content inside <summary>.
    expect(head).not.toContain("<a ");
  });

  it("opens to the facts and arguments, named for the item, and ends with Corrections?", () => {
    const out = html(
      createElement(ItemCard, { page: fixturePage(), today: TODAY }),
    );
    const body = out.slice(out.indexOf("</summary>"));
    // Named by proposal and date: titles such as this one recur every year.
    expect(body).toContain('aria-label="The facts, Proposal 2, June 1, 2099"');
    expect(body).toContain(
      'aria-label="The arguments, Proposal 2, June 1, 2099"',
    );
    expect(body).not.toContain("Open this item’s page");
    // Last in the body: a link into the item page's open section.
    expect(body).toMatch(
      /<a [^>]*href="\/company\/FIXT\/2099-06-01\/2\?correct=1#corrections"[^>]*>.*Corrections\?.*<\/a><\/div><\/details><\/div>$/s,
    );
    expect(body).toContain(
      'aria-label="Corrections?, Proposal 2, June 1, 2099"',
    );
  });

  it("says when a correction to the item is under review", () => {
    const base = fixturePage();
    const page = fixturePage({
      item: { ...base.item, has_pending_change: true },
    });
    const out = html(createElement(ItemCard, { page, today: TODAY }));
    expect(out.slice(out.indexOf("</summary>"))).toContain(
      "A correction to this item is under review.",
    );
    expect(
      html(createElement(ItemCard, { page: base, today: TODAY })),
    ).not.toContain("under review.</p>");
  });

  it("draws the small bar for a single for/against result", () => {
    const page = fixturePage({
      meeting: { id: "1", date: "2026-01-15", kind: "annual", proxyUrl: null },
      results: [
        {
          id: "9",
          nominee_name: null,
          outcome: "failed",
          votes_for: 4058782,
          votes_against: 279690631,
          abstentions: null,
          votes_withheld: null,
          broker_non_votes: null,
          votes_one_year: null,
          votes_two_years: null,
          votes_three_years: null,
          outcome_quote: null,
          source_url: null,
        },
      ],
    });
    const head = summaryOf(
      html(createElement(ItemCard, { page, today: TODAY })),
    );
    expect(head).toContain("Failed · 1.4% for");
    expect(head).toContain('class="mini"');
    expect(head).toMatch(/class="[^"]*bar/);
  });

  it("renders open on the item page, with an h1 and plain region names", () => {
    const out = html(
      createElement(ItemCard, {
        page: fixturePage(),
        today: TODAY,
        open: true,
      }),
    );
    expect(out).not.toContain("<details");
    expect(out).toContain("<h1>Ratification of Auditor</h1>");
    const head = out.slice(0, out.indexOf("<h1>"));
    expect(head).toContain("Fixture Co · June 1, 2099 · Proposal 2");
    expect(head).toContain("Copy link to Proposal 2, June 1, 2099");
    expect(out).toContain('aria-label="The facts"');
    expect(out).toContain('aria-label="The arguments"');
    expect(out).not.toContain("Open this item’s page");
  });

  it("renders the report slot last in the open card only", () => {
    const report = createElement("details", { className: "report" });
    const open = html(
      createElement(ItemCard, {
        page: fixturePage(),
        today: TODAY,
        open: true,
        report,
      }),
    );
    const slot = open.indexOf('<details class="report">');
    expect(slot).toBeGreaterThan(open.indexOf('aria-label="The arguments"'));
    // Last in the body: only the body's and the card's closing tags follow.
    expect(open.slice(slot)).toBe(
      '<details class="report"></details></div></div>',
    );
    const closed = html(
      createElement(ItemCard, { page: fixturePage(), today: TODAY, report }),
    );
    expect(closed).not.toContain('class="report"');
  });
});
