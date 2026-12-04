import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

// Item and company pages over the seeded database (scripts/e2e-db.sh).
// Every test runs with JavaScript on and off: the pages are server-rendered.

const SCREENS = ".superpowers/sdd/2026-12-04-ballot-pages/screens";

const facts = (page: Page) => page.getByRole("region", { name: /^The facts/ });
const discussion = (page: Page) =>
  page.getByRole("region", { name: /^State of discussion/ });

async function noOverflow(page: Page, width: number) {
  const scrollWidth = await page.evaluate(
    () => document.documentElement.scrollWidth,
  );
  expect(scrollWidth).toBeLessThanOrEqual(width);
}

for (const js of [true, false]) {
  test.describe(`ballot pages, JavaScript ${js ? "on" : "off"}`, () => {
    test.use({ javaScriptEnabled: js });

    test("a shareholder item with its result and both sides", async ({
      page,
    }) => {
      const response = await page.goto("/company/COST/2026-01-15/4");
      expect(response?.headers()["cache-control"]).toBe(
        "public, max-age=60, s-maxage=300",
      );
      await expect(page).toHaveTitle(
        "Report on Financial Risks and Costs of Climate Commitments · Costco Wholesale · OpenBoardroom",
      );
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        "href",
        "https://openboardroom.org/company/COST/2026-01-15/4",
      );
      await expect(
        page.getByRole("heading", { level: 1, name: /^Report on Financial/ }),
      ).toBeVisible();
      await expect(page.getByText("Item 4 of 4")).toBeVisible();
      await expect(
        page.getByText("Shareholder proposal · Advisory (not binding)"),
      ).toBeVisible();

      const f = facts(page);
      await expect(f.getByText("Shareholders request that")).toBeVisible();
      await expect(
        f.getByText("National Center for Public Policy Research"),
      ).toBeVisible();
      await expect(
        f.getByRole("row", { name: /^Board recommends Against\./ }),
      ).toBeVisible();
      await expect(f.getByText("votes that shareholders cast")).toBeVisible();
      await expect(f.getByRole("link", { name: /^proxy/ })).toHaveCount(4);
      await expect(
        f.getByText("1.4% of votes for or against were for"),
      ).toBeVisible();
      await expect(f.getByText("Failed")).toBeVisible();
      await expect(f.getByText("For 4,058,782")).toBeVisible();
      await expect(
        f.getByRole("link", { name: /^Results filing/ }),
      ).toHaveAttribute("href", /sec\.gov.*cost-20260115\.htm/);

      const d = discussion(page);
      await expect(d.getByText("The proponent argues")).toBeVisible();
      await expect(d.getByText("The board argues")).toBeVisible();
      await expect(
        d.getByText("Drafted with AI from the proxy and checked by a person"),
      ).toBeVisible();
      // The discussion box sits below the facts box.
      const fy = (await f.boundingBox())?.y ?? 0;
      const dy = (await d.boundingBox())?.y ?? 0;
      expect(dy).toBeGreaterThan(fy);
    });

    test("a corrected item shows when, links the log, and lists its corrections", async ({
      page,
    }) => {
      await page.goto("/company/COST/2026-01-15/4");
      const corrected = facts(page).getByRole("link", {
        name: "Corrected Dec 1, 2026",
      });
      await expect(corrected).toHaveAttribute("href", /^\/corrections#\d+$/);
      await expect(
        facts(page).getByRole("row", { name: /^Submitted by National Center/ }),
      ).toContainText("Corrected Dec 1, 2026 · proxy");
      const own = page.getByRole("region", {
        name: "Corrections to this item",
      });
      await expect(own.getByText("Submitted by")).toBeVisible();
      await expect(own.getByText("(none)")).toBeVisible();
      await expect(own.getByText("National Center for Public")).toBeVisible();
      await expect(
        own.getByRole("link", { name: /0000909832-25-000159/ }),
      ).toHaveAttribute("href", /sec\.gov\/Archives\/edgar\/data\/909832\//);
    });

    test("a shareholder item without texts links the proxy", async ({
      page,
    }) => {
      await page.goto("/company/AAPL/2026-02-24/5");
      const d = discussion(page);
      await expect(
        d.getByText(
          "The summary and each side's arguments are being reviewed and will appear here. Until then, read both sides in the proxy statement",
        ),
      ).toBeVisible();
      await expect(d.getByRole("link", { name: /↗/ })).toHaveAttribute(
        "href",
        /aapl014016-def14a\.htm/,
      );
    });

    test("a management item shows the summary only", async ({ page }) => {
      await page.goto("/company/COST/2026-01-15/2");
      const d = discussion(page);
      await expect(
        d.getByText("Shareholders are asked to ratify"),
      ).toBeVisible();
      await expect(d.getByText("Written by a reviewer")).toBeVisible();
      await expect(d.getByText("The proponent argues")).toHaveCount(0);
      await expect(d.getByText("Pending text")).toHaveCount(0);
      await expect(page.getByText("Management proposal")).toBeVisible();
    });

    test("a director election has a row per nominee", async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto("/company/AAPL/2026-02-24/1");
      const rows = facts(page)
        .getByRole("list", { name: "Nominees" })
        .getByRole("listitem");
      await expect(rows).toHaveCount(3);
      await expect(rows.nth(0)).toContainText("Wanda Austin");
      await expect(rows.nth(0)).toContainText("Elected");
      await expect(rows.nth(2)).toContainText("Alex Gorsky");
      await expect(rows.nth(2)).toContainText(
        "The company's report gives the counts but doesn't state the outcome.",
      );
      await noOverflow(page, 360);
    });

    test("a say-on-frequency item shows the counts for each choice", async ({
      page,
    }) => {
      await page.goto("/company/BRK-B/2026-05-02/5");
      const f = facts(page);
      await expect(f.getByText("Every year")).toBeVisible();
      await expect(f.getByText("1 year 5,000,000,000")).toBeVisible();
      await expect(f.getByText("2 years 100,000,000")).toBeVisible();
      await expect(f.getByText("3 years 200,000,000")).toBeVisible();
    });

    test("an item before its meeting shows the vote date and no result", async ({
      page,
    }) => {
      await page.goto("/company/FIXT/2099-06-01/2");
      await expect(facts(page).getByText("Vote on June 1, 2099")).toBeVisible();
      await expect(facts(page).getByText("Result")).toHaveCount(0);
      await page.goto("/company/FIXT");
      await expect(
        page
          .getByRole("listitem")
          .filter({ hasText: "Ratification of Auditor" }),
      ).toContainText("Vote on Jun 1");
    });

    test("an item with a pending change says so", async ({ page }) => {
      await page.goto("/company/BRK-B/2026-05-02/3");
      await expect(
        page.getByText("A correction to this item is under review."),
      ).toBeVisible();
    });

    test("a withdrawn item stays listed and is marked", async ({ page }) => {
      await page.goto("/company/BRK-B/2026-05-02/2");
      await expect(page.getByText("Withdrawn").first()).toBeVisible();
      await page.goto("/company/BRK-B");
      await expect(
        page
          .getByRole("listitem")
          .filter({ hasText: "Report on Political Contributions" }),
      ).toContainText("Withdrawn");
    });

    test("an item not presented says so", async ({ page }) => {
      await page.goto("/company/BRK-B/2026-05-02/4");
      await expect(
        facts(page).getByText("Not presented at the meeting", { exact: true }),
      ).toBeVisible();
    });

    test("a company page lists meetings and items", async ({ page }) => {
      await page.goto("/company/AAPL");
      await expect(page).toHaveTitle("Apple (AAPL) · OpenBoardroom");
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        "href",
        "https://openboardroom.org/company/AAPL",
      );
      await expect(
        page.getByRole("heading", { level: 1, name: /Apple/ }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", {
          name: /Annual meeting, February 24, 2026/,
        }),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: /^Proxy statement/ }),
      ).toHaveAttribute("href", /aapl014016-def14a\.htm/);
      // The meeting's link is its latest results filing: Apple's 8-K/A.
      await expect(
        page.getByRole("link", { name: /^Results filing/ }),
      ).toHaveAttribute("href", /aapl-20260224a\.htm/);
      await expect(
        page.getByRole("listitem").filter({
          hasText: "Report on Risks and Costs Related to Operations",
        }),
      ).toContainText("Failed · 1.1% for");
      await expect(
        page.getByRole("link", { name: /Election of Directors/ }),
      ).toHaveAttribute("href", "/company/AAPL/2026-02-24/1");
    });

    test("a ticker with a hyphen renders, and the ticker's case is forgiven", async ({
      page,
    }) => {
      const response = await page.goto("/company/brk-b");
      expect(response?.status()).toBe(200);
      await expect(
        page.getByRole("heading", { level: 1, name: /BRK-B/ }),
      ).toBeVisible();
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        "href",
        "https://openboardroom.org/company/BRK-B",
      );
    });

    test("unknown companies and items are 404", async ({ page }) => {
      for (const path of ["/company/NOPE", "/company/COST/2026-01-15/99"]) {
        const response = await page.goto(path);
        expect(response?.status()).toBe(404);
        await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
      }
    });

    test("pages pass axe at 360 and 1280 pixels", async ({ page }) => {
      // axe runs in the page, so it needs JavaScript.
      test.skip(!js, "axe needs JavaScript");
      for (const path of [
        "/company/COST/2026-01-15/4",
        "/company/AAPL/2026-02-24/1",
        "/company/AAPL",
      ]) {
        for (const width of [360, 1280]) {
          await page.setViewportSize({ width, height: 800 });
          await page.goto(path);
          const results = await new AxeBuilder({ page }).analyze();
          expect(results.violations, `${path} at ${width}`).toEqual([]);
          await noOverflow(page, width);
        }
      }
    });
  });
}

test("screenshots of the item and company pages", async ({ page }) => {
  test.skip(!process.env.SCREENSHOTS, "set SCREENSHOTS=1 to capture");
  mkdirSync(SCREENS, { recursive: true });
  for (const [name, path] of [
    ["item", "/company/COST/2026-01-15/4"],
    ["director", "/company/AAPL/2026-02-24/1"],
    ["company", "/company/AAPL"],
  ] as const) {
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      await page.screenshot({
        path: `${SCREENS}/${name}-${width}.png`,
        fullPage: true,
      });
    }
  }
});
