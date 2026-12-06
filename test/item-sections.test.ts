import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { ExampleList } from "../app/components/ExampleList";
import { ItemDiscussion } from "../app/components/ItemDiscussion";
import { ItemFacts } from "../app/components/ItemFacts";
import type { ItemText } from "../app/lib/ballot";
import type { ItemPage } from "../app/server/ballot";

const html = (el: React.ReactElement) =>
  renderToStaticMarkup(createElement(MemoryRouter, null, el));

const t = (kind: string, body: string | null): ItemText => ({
  kind,
  body,
  origin: "model",
});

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
    // Only the fields ItemFacts reads; the rest of ItemFields is irrelevant here.
    const page = {
      ticker: "FIXT",
      cik: "1",
      companyName: "Fixture Co",
      meeting: { date: "2099-06-01", kind: "annual", proxyUrl: null },
      item: {
        type: "management",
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
      itemCount: 1,
      texts: [],
      results: [],
      corrections: [],
    } as unknown as ItemPage;
    const out = html(createElement(ItemFacts, { page, today: "2026-12-05" }));
    expect(out).toContain(">The facts</p>");
    expect(out).toContain('aria-label="The facts"');
    expect(out).not.toContain("from the company");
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

  it("words the result share as the live pages do", () => {
    const out = html(createElement(ExampleList));
    expect(out).toContain("14.2% of votes for or against were for");
    expect(out).not.toContain("of votes cast in favor");
  });
});
