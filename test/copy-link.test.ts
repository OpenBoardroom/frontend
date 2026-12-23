import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CopyLink, copyUrl } from "../app/components/CopyLink";

describe("CopyLink", () => {
  it("renders a plain link to the item page, named for the item", () => {
    const out = renderToStaticMarkup(
      createElement(CopyLink, {
        path: "/company/FIXT/2099-06-01/2",
        context: "Proposal 2, June 1, 2099",
      }),
    );
    expect(out).toMatch(
      /<a [^>]*href="\/company\/FIXT\/2099-06-01\/2"[^>]*>.*Copy link to Proposal 2, June 1, 2099<\/span><\/a>/s,
    );
    // The live region exists from the start, so its later text is announced.
    // Styled as a success message once it has text.
    expect(out).toContain('<span class="copy-done" aria-live="polite">');
    expect(out).not.toContain("Link copied");
  });
});

describe("copyUrl", () => {
  it("writes the absolute URL and reports success", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    await expect(
      copyUrl("https://example.org", "/company/X/2099-06-01/2", { writeText }),
    ).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith(
      "https://example.org/company/X/2099-06-01/2",
    );
  });

  it("reports failure when the clipboard refuses", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("denied"));
    await expect(copyUrl("https://e.org", "/p", { writeText })).resolves.toBe(
      false,
    );
  });

  it("reports failure without a Clipboard API", async () => {
    await expect(copyUrl("https://e.org", "/p", undefined)).resolves.toBe(
      false,
    );
  });
});
