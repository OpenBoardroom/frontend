import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { ListCard } from "../app/components/ListCard";

const html = (el: React.ReactElement) =>
  renderToStaticMarkup(createElement(MemoryRouter, null, el));

describe("ListCard", () => {
  it("renders its slots, with the title alone as the link", () => {
    const out = html(
      createElement(ListCard, {
        to: "/company/BRK-B",
        meta: "BRK-B · 2026 annual meeting",
        title: "Berkshire Hathaway",
        sum: "5 items",
        side: "Results filed May 8",
      }),
    );
    expect(out).toMatch(/^<div class="list-card">/);
    expect(out).toContain('<p class="meta">BRK-B · 2026 annual meeting</p>');
    expect(out).toMatch(
      /<a class="list-card-link" href="\/company\/BRK-B"[^>]*>Berkshire Hathaway<\/a>/,
    );
    expect(out).toContain('<p class="sum">5 items</p>');
    expect(out).toContain('<p class="side">Results filed May 8</p>');
    expect(out).toContain('<span class="chev" aria-hidden="true">›</span>');
  });

  it("leaves out an empty sum or side", () => {
    const out = html(
      createElement(ListCard, {
        to: "/x",
        meta: "m",
        title: "t",
        side: null,
      }),
    );
    expect(out).not.toContain('class="sum"');
    expect(out).not.toContain('class="side"');
  });
});
