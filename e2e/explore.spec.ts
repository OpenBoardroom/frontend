import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

// Explore over the seeded database (scripts/e2e-db.sh). Every test runs with
// JavaScript on and off: the filters are plain links and a plain GET form.

const SCREENS = ".superpowers/sdd/2026-12-04-ballot-pages/screens";

const box = (page: Page) =>
  page.getByRole("searchbox", { name: "Search companies or filing types" });
const rows = (page: Page) => page.locator("main ul.explore-list > li");

async function submit(page: Page, text: string) {
  await box(page).fill(text);
  await box(page).press("Enter");
}

for (const js of [true, false]) {
  test.describe(`explore, JavaScript ${js ? "on" : "off"}`, () => {
    test.use({ javaScriptEnabled: js });

    test("lists every company by latest filing, each row labelled", async ({
      page,
    }) => {
      const response = await page.goto("/explore");
      expect(response?.headers()["cache-control"]).toBe(
        "public, max-age=60, s-maxage=300",
      );
      await expect(page).toHaveTitle("Explore · OpenBoardroom");
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        "href",
        "https://openboardroom.org/explore",
      );
      await expect(
        page.getByRole("heading", { level: 1, name: "Explore" }),
      ).toBeVisible();
      await expect(rows(page)).toHaveCount(4);
      await expect(rows(page).nth(0)).toContainText(
        /^Proxy filed Apr 1, 2099 · Fixture Upcoming \(FIXT\) · 2099 annual meeting · 2 items$/,
      );
      await expect(rows(page).nth(1)).toContainText(
        /^Results filed May 8(, 2026)? · Berkshire Hathaway \(BRK-B\)/,
      );
      await expect(rows(page).nth(2)).toContainText(
        /^Results amended Mar 3(, 2026)? · Apple \(AAPL\)/,
      );
      await expect(rows(page).nth(3)).toContainText(
        /^Results filed Jan 16(, 2026)? · Costco Wholesale \(COST\) · 2026 annual meeting · 4 items$/,
      );
      await expect(
        rows(page).nth(3).getByRole("link", { name: "Costco Wholesale" }),
      ).toHaveAttribute("href", "/company/COST");
    });

    test("submitting a ticker prefix adds a company tag", async ({ page }) => {
      await page.goto("/explore");
      await submit(page, "AAP");
      await expect(page).toHaveURL(/\/explore\?company=AAPL$/);
      await expect(page.locator(".tag-company")).toHaveText(/AAPL/);
      await expect(rows(page)).toHaveCount(1);
    });

    test("submitting 8-K adds a Results tag with the filing-type class", async ({
      page,
    }) => {
      await page.goto("/explore");
      await submit(page, "8-K");
      await expect(page).toHaveURL(/form=results/);
      await expect(page.locator(".tag-form")).toHaveText(/Results/);
      await expect(page.locator(".tag-company")).toHaveCount(0);
      // Only companies with results are listed; FIXT has none.
      await expect(rows(page)).toHaveCount(3);
      await expect(page.getByText("Proxy filed")).toHaveCount(0);
    });

    test("both tags show and the list narrows; a tag's X removes it", async ({
      page,
    }) => {
      await page.goto("/explore");
      await submit(page, "AAP");
      await submit(page, "8-K");
      await expect(page).toHaveURL(/company=AAPL&form=results$/);
      await expect(page.locator(".tag-company")).toHaveCount(1);
      await expect(page.locator(".tag-form")).toHaveCount(1);
      await expect(rows(page)).toHaveCount(1);
      await expect(rows(page).first()).toContainText("Results amended");

      await page.getByRole("link", { name: "Remove filter AAPL" }).click();
      await expect(page).toHaveURL(/\/explore\?form=results$/);
      await expect(rows(page)).toHaveCount(3);
      await page.getByRole("link", { name: "Remove filter Results" }).click();
      await expect(page).toHaveURL(/\/explore$/);
      await expect(rows(page)).toHaveCount(4);
    });

    test("adding a tag twice keeps one", async ({ page }) => {
      await page.goto("/explore?company=AAPL");
      await submit(page, "apple");
      await expect(page).toHaveURL(/\/explore\?company=AAPL$/);
      await expect(page.locator(".tag-company")).toHaveCount(1);
    });

    test("text that matches nothing says so and keeps the tags", async ({
      page,
    }) => {
      await page.goto("/explore?company=AAPL&form=results");
      await submit(page, "zzz");
      await expect(page.getByText("Nothing matches 'zzz'")).toBeVisible();
      await expect(page).toHaveURL(/q=zzz/);
      await expect(page.locator(".tag-company")).toHaveText(/AAPL/);
      await expect(page.locator(".tag-form")).toHaveText(/Results/);
      await expect(rows(page)).toHaveCount(1);
    });

    test("the no-match page and the redirect are not cached", async ({
      request,
    }) => {
      const miss = await request.get("/explore?q=zzz");
      expect(miss.status()).toBe(200);
      expect(miss.headers()["cache-control"]).toBe("no-store");
      const hit = await request.get("/explore?q=AAP&junk=1", {
        maxRedirects: 0,
      });
      expect(hit.status()).toBe(302);
      expect(hit.headers().location).toBe("/explore?company=AAPL");
      expect(hit.headers()["cache-control"]).toBe("no-store");
    });

    test("a hostile query is shown as text", async ({ page }) => {
      let dialog = false;
      page.on("dialog", async (d) => {
        dialog = true;
        await d.dismiss();
      });
      const hostile = "<img src=x onerror=alert(1)>";
      await page.goto(`/explore?q=${encodeURIComponent(hostile)}`);
      await expect(
        page.getByText(`Nothing matches '${hostile}'`),
      ).toBeVisible();
      await expect(page.locator("main img")).toHaveCount(0);
      expect(dialog).toBe(false);
    });

    test("a long unbroken query doesn't scroll the page sideways", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 800 });
      await page.goto(`/explore?q=${"y".repeat(200)}`);
      await expect(page.getByText("Nothing matches")).toBeVisible();
      const width = await page.evaluate(
        () => document.documentElement.scrollWidth,
      );
      expect(width).toBeLessThanOrEqual(375);
    });

    test("a long query is capped at 200 characters", async ({ page }) => {
      await page.goto(`/explore?q=${"y".repeat(1000)}`);
      const text = await page.locator("main bdi").textContent();
      expect(text).toHaveLength(200);
    });

    test("the echoed query is isolated from the surrounding text", async ({
      page,
    }) => {
      // A right-to-left override in the query can't reorder the sentence around it.
      await page.goto(`/explore?q=${encodeURIComponent("water‮abc")}`);
      await expect(page.locator("main bdi")).toHaveText("water‮abc");
      await expect(page.getByRole("status")).toHaveText(
        "Nothing matches 'water‮abc'",
      );
    });

    test("A-Z reorders, and Latest filing restores the order", async ({
      page,
    }) => {
      await page.goto("/explore");
      await page.getByRole("link", { name: "A–Z" }).click();
      await expect(page).toHaveURL(/sort=az/);
      await expect(rows(page).getByRole("link")).toHaveText([
        "Apple",
        "Berkshire Hathaway",
        "Costco Wholesale",
        "Fixture Upcoming",
      ]);
      await page.getByRole("link", { name: "Latest filing" }).click();
      await expect(rows(page).getByRole("link").first()).toHaveText(
        "Fixture Upcoming",
      );
    });

    test("the top bar's search lands on Explore with a tag", async ({
      page,
    }) => {
      await page.goto("/ballot");
      const bar = page.getByRole("searchbox", { name: "Search proposals" });
      await bar.fill("apple");
      await bar.press("Enter");
      await expect(page).toHaveURL(/\/explore\?company=AAPL$/);
      await expect(page.locator(".tag-company")).toHaveText(/AAPL/);
    });

    test("the amended meeting reads Results amended, the 8-K/A-only one Results filed", async ({
      page,
    }) => {
      await page.goto("/explore");
      await expect(rows(page).filter({ hasText: "(AAPL)" })).toContainText(
        "Results amended",
      );
      await expect(rows(page).filter({ hasText: "(BRK-B)" })).toContainText(
        "Results filed",
      );
    });

    test("unknown filter values are ignored", async ({ page }) => {
      await page.goto("/explore?company=NOPE&form=bogus&sort=weird");
      await expect(rows(page)).toHaveCount(4);
      await expect(page.locator(".tag-company, .tag-form")).toHaveCount(0);
      await expect(rows(page).first()).toContainText("(FIXT)");
    });

    test("passes axe at 360 and 1280 pixels", async ({ page }) => {
      test.skip(!js, "axe needs JavaScript");
      for (const path of [
        "/explore",
        "/explore?company=AAPL&form=results",
        "/explore?q=zzz",
      ]) {
        for (const width of [360, 1280]) {
          await page.setViewportSize({ width, height: 800 });
          await page.goto(path);
          const results = await new AxeBuilder({ page }).analyze();
          expect(results.violations, `${path} at ${width}`).toEqual([]);
          const sw = await page.evaluate(
            () => document.documentElement.scrollWidth,
          );
          expect(sw).toBeLessThanOrEqual(width);
        }
      }
    });
  });
}

test("screenshots of Explore", async ({ page }) => {
  test.skip(!process.env.SCREENSHOTS, "set SCREENSHOTS=1 to capture");
  mkdirSync(SCREENS, { recursive: true });
  for (const [name, path] of [
    ["explore", "/explore"],
    ["explore-tags", "/explore?company=AAPL&form=results"],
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
