import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

// Explore over the seeded database (scripts/e2e-db.sh). Every test runs with
// JavaScript on and off: the filters are plain links and a plain GET form.

const SCREENS = ".superpowers/sdd/2026-12-04-ballot-pages/screens";

// With JavaScript the box becomes a combobox once the page hydrates; without
// it, it stays a plain search box.
const box = (page: Page, js = false) =>
  page.getByRole("main").getByRole(js ? "combobox" : "searchbox", {
    name: LABEL,
  });
const LABEL = "Search companies, proposal titles, statuses, or filing types";
const rows = (page: Page) => page.locator("main ul.explore-list > li");
const titles = (page: Page) => page.locator("main ul.title-list > li");

async function submit(page: Page, text: string, js = false) {
  await box(page, js).fill(text);
  await box(page, js).press("Enter");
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
      // Each card: ticker and meeting, name, items, and the latest filing.
      const card = (i: number) => rows(page).nth(i);
      await expect(card(0).locator(".meta")).toHaveText(
        "FIXT · 2099 annual meeting",
      );
      await expect(card(0).locator(".ttl")).toHaveText("Fixture Upcoming");
      await expect(card(0).locator(".sum")).toHaveText("2 items");
      await expect(card(0).locator(".side")).toHaveText(
        "Proxy filed Apr 1, 2099",
      );
      await expect(card(1).locator(".side")).toHaveText(
        /^Results filed May 8(, 2026)?$/,
      );
      await expect(card(1).locator(".ttl")).toHaveText("Berkshire Hathaway");
      await expect(card(2).locator(".side")).toHaveText(
        /^Results amended Mar 3(, 2026)?$/,
      );
      await expect(card(2).locator(".ttl")).toHaveText("Apple");
      await expect(card(3).locator(".meta")).toHaveText(
        "COST · 2026 annual meeting",
      );
      await expect(card(3).locator(".sum")).toHaveText("4 items");
      await expect(card(3).locator(".side")).toHaveText(
        /^Results filed Jan 16(, 2026)?$/,
      );
      await expect(
        rows(page).nth(3).getByRole("link", { name: "Costco Wholesale" }),
      ).toHaveAttribute("href", "/company/COST");
    });

    test("submitting an exact ticker adds a company tag", async ({ page }) => {
      await page.goto("/explore");
      await submit(page, "aapl", js);
      await expect(page).toHaveURL(/\/explore\?company=AAPL$/);
      await expect(page.locator(".tag-company")).toHaveText(/AAPL/);
      await expect(rows(page)).toHaveCount(1);
    });

    test("submitting 8-K adds a Results tag with the filing-type class", async ({
      page,
    }) => {
      await page.goto("/explore");
      await submit(page, "8-K", js);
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
      await submit(page, "aapl", js);
      await submit(page, "8-K", js);
      await expect(page).toHaveURL(/company=AAPL&form=results$/);
      await expect(page.locator(".tag-company")).toHaveCount(1);
      await expect(page.locator(".tag-form")).toHaveCount(1);
      await expect(rows(page)).toHaveCount(1);
      await expect(rows(page).first()).toContainText("Results amended");

      // Tags are links without JavaScript and buttons with it.
      const remove = (label: string) =>
        page.getByRole(js ? "button" : "link", {
          name: `Remove filter ${label}`,
        });
      await remove("AAPL").click();
      await expect(page).toHaveURL(/\/explore\?form=results$/);
      await expect(rows(page)).toHaveCount(3);
      await remove("Results").click();
      await expect(page).toHaveURL(/\/explore$/);
      await expect(rows(page)).toHaveCount(4);
    });

    test("adding a tag twice keeps one", async ({ page }) => {
      await page.goto("/explore?company=AAPL");
      await submit(page, "apple", js);
      await expect(page).toHaveURL(/\/explore\?company=AAPL$/);
      await expect(page.locator(".tag-company")).toHaveCount(1);
    });

    test("text that matches nothing becomes a keyword tag, keeping the others", async ({
      page,
    }) => {
      await page.goto("/explore?company=AAPL&form=results");
      await submit(page, "zzz", js);
      await expect(page).toHaveURL(
        /\/explore\?company=AAPL&form=results&keyword=zzz$/,
      );
      await expect(
        page.getByText("No proposals match these filters."),
      ).toBeVisible();
      await expect(page.locator(".tag-company")).toHaveText(/AAPL/);
      await expect(page.locator(".tag-form")).toHaveText(/Results/);
      await expect(page.locator(".tag-keyword")).toHaveText(/“zzz”/);
      // Proposals replace the company list.
      await expect(rows(page)).toHaveCount(0);
    });

    test("the redirect and too-short page aren't cached; tag pages are", async ({
      request,
    }) => {
      const typed = await request.get("/explore?q=zzz", { maxRedirects: 0 });
      expect(typed.status()).toBe(302);
      expect(typed.headers().location).toBe("/explore?keyword=zzz");
      expect(typed.headers()["cache-control"]).toBe("no-store");
      const hit = await request.get("/explore?q=AAPL&junk=1", {
        maxRedirects: 0,
      });
      expect(hit.status()).toBe(302);
      expect(hit.headers().location).toBe("/explore?company=AAPL");
      expect(hit.headers()["cache-control"]).toBe("no-store");
      const short = await request.get("/explore?q=a");
      expect(short.headers()["cache-control"]).toBe("no-store");
      const tagged = await request.get("/explore?keyword=zzz&status=closed");
      expect(tagged.headers()["cache-control"]).toBe(
        "public, max-age=60, s-maxage=300",
      );
    });

    test("a hostile keyword is shown as text", async ({ page }) => {
      let dialog = false;
      page.on("dialog", async (d) => {
        dialog = true;
        await d.dismiss();
      });
      const hostile = "<img src=x onerror=alert(1)>";
      await page.goto(`/explore?keyword=${encodeURIComponent(hostile)}`);
      await expect(page.locator(".tag-keyword")).toContainText(hostile);
      await expect(page.locator("main img")).toHaveCount(0);
      expect(dialog).toBe(false);
    });

    test("a long unbroken keyword doesn't scroll the page sideways", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 800 });
      await page.goto(`/explore?keyword=${"y".repeat(200)}`);
      await expect(
        page.getByText("No proposals match these filters."),
      ).toBeVisible();
      const width = await page.evaluate(
        () => document.documentElement.scrollWidth,
      );
      expect(width).toBeLessThanOrEqual(375);
    });

    test("a long keyword is capped at 200 characters", async ({ page }) => {
      await page.goto(`/explore?keyword=${"y".repeat(1000)}`);
      const text = await page.locator(".tag-keyword bdi").textContent();
      expect(text).toHaveLength(200);
    });

    test("the keyword is isolated from the text around it", async ({
      page,
    }) => {
      // A right-to-left override in a keyword can't reorder the tag around it.
      await page.goto(`/explore?keyword=${encodeURIComponent("water‮abc")}`);
      await expect(page.locator(".tag-keyword bdi")).toHaveText("water‮abc");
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
      const bar = page.getByRole("searchbox", { name: LABEL });
      await bar.fill("apple");
      await bar.press("Enter");
      await expect(page).toHaveURL(/\/explore\?company=AAPL$/);
      await expect(page.locator(".tag-company")).toHaveText(/AAPL/);
    });

    test("the top bar's search turns other text into a keyword", async ({
      page,
    }) => {
      await page.goto("/ballot");
      const bar = page.getByRole("searchbox", { name: LABEL });
      // The bar is too narrow for the full label, which stays its accessible name.
      await expect(bar).toHaveAttribute("placeholder", "Search");
      await bar.fill("Costs");
      await bar.press("Enter");
      await expect(page).toHaveURL(/\/explore\?keyword=Costs$/);
      await expect(titles(page)).toHaveCount(2);
    });

    test("a keyword lists the proposals whose title contains it", async ({
      page,
    }) => {
      await page.goto("/explore");
      await expect(box(page, js)).toHaveAttribute("placeholder", `${LABEL}…`);
      await submit(page, "Clima", js);
      await expect(page).toHaveURL(/\/explore\?keyword=Clima$/);
      await expect(
        page.getByRole("heading", { name: "Proposals" }),
      ).toBeVisible();
      await expect(titles(page)).toHaveCount(1);
      await expect(titles(page).first()).toContainText(
        "Costco Wholesale · January 15, 2026 · Proposal 4",
      );
      await expect(
        titles(page).getByRole("link", {
          name: "Report on Financial Risks and Costs of Climate Commitments",
        }),
      ).toHaveAttribute("href", "/company/COST/2026-01-15/4");
      // Proposals have a fixed order, so the sort links go.
      await expect(page.getByText("Sorted by:")).toHaveCount(0);
    });

    test("keyword results are newest first and narrowed by company tags", async ({
      page,
    }) => {
      await page.goto("/explore?keyword=Costs");
      await expect(titles(page)).toHaveCount(2);
      await expect(titles(page).nth(0)).toContainText("Apple");
      await expect(titles(page).nth(1)).toContainText("Costco Wholesale");
      await page.goto("/explore?company=COST&keyword=Costs");
      await expect(titles(page)).toHaveCount(1);
      await expect(titles(page).first()).toContainText("Costco Wholesale");
      // An unknown company tag is dropped, so it doesn't empty the results.
      await page.goto("/explore?company=NOPE&keyword=costs");
      await expect(titles(page)).toHaveCount(2);
    });

    test("one character is too short, and wildcards are literal", async ({
      page,
    }) => {
      await page.goto("/explore?q=a");
      await expect(
        page.getByText("Type at least 2 characters to search proposal titles."),
      ).toBeVisible();
      await page.goto("/explore?keyword=__");
      await expect(
        page.getByText("No proposals match these filters."),
      ).toBeVisible();
    });

    test("adding a company keeps keyword and status tags", async ({ page }) => {
      await page.goto("/explore?keyword=report&status=closed");
      await submit(page, "costco wholesale", js);
      await expect(page).toHaveURL(
        /\/explore\?company=COST&status=closed&keyword=report$/,
      );
      await expect(titles(page)).toHaveCount(1);
      await expect(titles(page).first()).toContainText("Proposal 4");
    });

    test("a status alone lists its proposals; Results bounds keywords", async ({
      page,
    }) => {
      await page.goto("/explore");
      await submit(page, "pending", js);
      await expect(page).toHaveURL(/\/explore\?status=pending$/);
      await expect(page.locator(".tag-status")).toHaveText(/Pending/);
      await expect(titles(page)).toHaveCount(5);
      await page.goto("/explore?form=results&keyword=report");
      await expect(titles(page)).toHaveCount(3);
      const remove = page.getByRole(js ? "button" : "link", {
        name: "Remove filter Results",
      });
      await remove.click();
      await expect(page).toHaveURL(/\/explore\?keyword=report$/);
      await expect(titles(page)).toHaveCount(4);
    });

    test("a sixth keyword says the limit", async ({ page }) => {
      await page.goto(
        "/explore?keyword=aa&keyword=bb&keyword=cc&keyword=dd&keyword=ee",
      );
      await submit(page, "ff", js);
      await expect(
        page.getByText(
          "You can use up to 5 keywords. Remove one to add another.",
        ),
      ).toBeVisible();
      await expect(page.locator(".tag-keyword")).toHaveCount(5);
      await expect(page.locator(".tag-keyword", { hasText: "ff" })).toHaveCount(
        0,
      );
    });

    test("keyword and status tags show and remove themselves", async ({
      page,
    }) => {
      await page.goto("/explore?status=closed&keyword=report");
      await expect(page.locator(".tag-keyword")).toHaveText(/“report”/);
      await expect(page.locator(".tag-status")).toHaveText(/Closed/);
      await page
        .getByRole(js ? "button" : "link", { name: "Remove filter report" })
        .click();
      await expect(page).toHaveURL(/\/explore\?status=closed$/);
      await page
        .getByRole(js ? "button" : "link", { name: "Remove filter Closed" })
        .click();
      await expect(page).toHaveURL(/\/explore$/);
      await expect(page.getByText("Sorted by:")).toBeVisible();
      await expect(rows(page)).toHaveCount(4);
    });

    test("the amended meeting reads Results amended, the 8-K/A-only one Results filed", async ({
      page,
    }) => {
      await page.goto("/explore");
      await expect(rows(page).filter({ hasText: "AAPL ·" })).toContainText(
        "Results amended",
      );
      await expect(rows(page).filter({ hasText: "BRK-B ·" })).toContainText(
        "Results filed",
      );
    });

    test("unknown filter values are ignored", async ({ page }) => {
      await page.goto("/explore?company=NOPE&form=bogus&sort=weird");
      await expect(rows(page)).toHaveCount(4);
      await expect(page.locator(".tag-company, .tag-form")).toHaveCount(0);
      await expect(rows(page).first()).toContainText("FIXT ·");
    });

    test("passes axe at 360 and 1280 pixels", async ({ page }) => {
      test.skip(!js, "axe needs JavaScript");
      for (const path of [
        "/explore",
        "/explore?company=AAPL&form=results",
        "/explore?keyword=zzz",
        "/explore?keyword=report&status=closed",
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

test.describe("explore suggestions, JavaScript on", () => {
  const combo = (page: Page) => box(page, true);
  const options = (page: Page) => page.getByRole("option");

  test("typing shows a listbox with nothing highlighted, ending in a title search", async ({
    page,
  }) => {
    await page.goto("/explore");
    await combo(page).fill("AAP");
    await expect(page.getByRole("listbox")).toBeVisible();
    await expect(combo(page)).toHaveAttribute("aria-expanded", "true");
    await expect(options(page).first()).toContainText("AAPL");
    await expect(options(page).last()).toHaveText(
      "Search proposal titles for 'AAP'",
    );
    await expect(
      page.locator('[role="option"][aria-selected="true"]'),
    ).toHaveCount(0);
    await expect(combo(page)).not.toHaveAttribute("aria-activedescendant");
    await combo(page).press("ArrowDown");
    const id = await options(page).first().getAttribute("id");
    await expect(combo(page)).toHaveAttribute(
      "aria-activedescendant",
      id ?? "",
    );
    await expect(combo(page)).toHaveAttribute(
      "aria-controls",
      (await page.getByRole("listbox").getAttribute("id")) ?? "",
    );
  });

  test("Enter adds the tag in place, with the address updated", async ({
    page,
  }) => {
    await page.goto("/explore");
    await combo(page).waitFor();
    await page.evaluate(() => {
      (window as unknown as { marker: string }).marker = "same page";
    });
    await combo(page).fill("AAP");
    await combo(page).press("ArrowDown");
    await combo(page).press("Enter");
    await expect(page).toHaveURL(/\/explore\?company=AAPL$/);
    await expect(page.locator(".tag-company")).toHaveText(/AAPL/);
    await expect(rows(page)).toHaveCount(1);
    await expect(combo(page)).toHaveValue("");
    await expect(page.getByRole("listbox")).toBeHidden();
    expect(
      await page.evaluate(
        () => (window as unknown as { marker?: string }).marker,
      ),
    ).toBe("same page");
    await expect(
      page.getByRole("button", { name: "Remove filter AAPL" }),
    ).toBeVisible();
  });

  test("partial filing-type and status text is suggested", async ({ page }) => {
    await page.goto("/explore");
    await combo(page).fill("pro");
    await expect(options(page).first()).toContainText("Proxy");
    await expect(options(page).first()).toContainText("filing type");
    await combo(page).fill("pend");
    await expect(options(page).first()).toContainText("Pending");
    await expect(options(page).first()).toContainText("status");
    await combo(page).press("ArrowDown");
    await combo(page).press("Enter");
    await expect(page).toHaveURL(/\/explore\?status=pending$/);
    await expect(page.locator(".tag-status")).toHaveText(/Pending/);
  });

  test("a filing-type alias is suggested and added", async ({ page }) => {
    await page.goto("/explore");
    await combo(page).fill("8-K");
    await expect(options(page).first()).toContainText("Results");
    await combo(page).press("Enter");
    await expect(page).toHaveURL(/form=results$/);
    await expect(page.locator(".tag-form")).toHaveText(/Results/);
  });

  test("arrow keys move the highlight and wrap; Enter adds that option", async ({
    page,
  }) => {
    await page.goto("/explore");
    await combo(page).fill("a");
    const n = await options(page).count();
    expect(n).toBeGreaterThan(2);
    await combo(page).press("ArrowDown");
    await combo(page).press("ArrowDown");
    await expect(options(page).nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(options(page).nth(0)).toHaveAttribute(
      "aria-selected",
      "false",
    );
    await combo(page).press("ArrowUp");
    await combo(page).press("ArrowUp");
    // Up from the first option wraps to the last: the title search.
    await expect(options(page).nth(n - 1)).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await combo(page).press("ArrowUp");
    const text =
      (await options(page)
        .nth(n - 2)
        .textContent()) ?? "";
    await combo(page).press("Enter");
    await expect(page).toHaveURL(/company=/);
    const ticker = new URL(page.url()).searchParams.get("company") ?? "";
    expect(text).toContain(ticker);
  });

  test("Enter without arrowing searches titles, even with suggestions", async ({
    page,
  }) => {
    await page.goto("/explore");
    await combo(page).fill("App");
    await expect(options(page).first()).toContainText("AAPL");
    await combo(page).press("Enter");
    await expect(page).toHaveURL(/keyword=App/);
    await expect(
      page.getByRole("heading", { name: "Proposals" }),
    ).toBeVisible();
  });

  test("the last option searches titles", async ({ page }) => {
    await page.goto("/explore");
    await combo(page).fill("Costs");
    await combo(page).press("ArrowUp");
    await combo(page).press("Enter");
    await expect(page).toHaveURL(/keyword=Costs/);
    await expect(page.locator("main ul.title-list > li")).toHaveCount(2);
    await page.goto("/explore");
    await combo(page).fill("Costs");
    await options(page).last().click();
    await expect(page).toHaveURL(/keyword=Costs/);
    // Even after arrowing to a suggestion, clicking the last option searches.
    await page.goto("/explore");
    await combo(page).fill("App");
    await combo(page).press("ArrowDown");
    await options(page).last().click();
    await expect(page).toHaveURL(/keyword=App/);
    await expect(page.locator(".tag-company")).toHaveCount(0);
  });

  test("Escape closes the list and keeps the text", async ({ page }) => {
    await page.goto("/explore");
    await combo(page).fill("AAP");
    await expect(page.getByRole("listbox")).toBeVisible();
    await combo(page).press("Escape");
    await expect(page.getByRole("listbox")).toBeHidden();
    await expect(combo(page)).toHaveAttribute("aria-expanded", "false");
    await expect(combo(page)).toHaveValue("AAP");
  });

  test("clicking an option adds it", async ({ page }) => {
    await page.goto("/explore");
    await combo(page).fill("cost");
    await options(page).first().click();
    await expect(page).toHaveURL(/company=COST$/);
    await expect(rows(page)).toHaveCount(1);
  });

  test("Enter with no suggestions submits and shows the empty title search", async ({
    page,
  }) => {
    await page.goto("/explore?company=AAPL");
    await combo(page).fill("zzz");
    await expect(options(page)).toHaveCount(1);
    await combo(page).press("Enter");
    await expect(
      page.getByText("No proposals match these filters."),
    ).toBeVisible();
    await expect(page.locator(".tag-company")).toHaveText(/AAPL/);
  });

  test("removing a tag is a button that refreshes in place", async ({
    page,
  }) => {
    await page.goto("/explore?company=AAPL&form=results");
    await combo(page).waitFor();
    await page.evaluate(() => {
      (window as unknown as { marker: string }).marker = "same page";
    });
    await page.getByRole("button", { name: "Remove filter AAPL" }).click();
    await expect(page).toHaveURL(/\/explore\?form=results$/);
    await expect(rows(page)).toHaveCount(3);
    expect(
      await page.evaluate(
        () => (window as unknown as { marker?: string }).marker,
      ),
    ).toBe("same page");
  });

  test("removing a tag by keyboard returns focus to the search box", async ({
    page,
  }) => {
    await page.goto("/explore?company=AAPL&form=results");
    await combo(page).waitFor();
    await page.getByRole("button", { name: "Remove filter AAPL" }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/explore\?form=results$/);
    await expect(combo(page)).toBeFocused();
  });

  test("axe passes with the list open at 360 and 1280 pixels", async ({
    page,
  }) => {
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/explore?form=results");
      await combo(page).fill("a");
      await expect(page.getByRole("listbox")).toBeVisible();
      const results = await new AxeBuilder({ page }).analyze();
      expect(results.violations, `at ${width}`).toEqual([]);
      const sw = await page.evaluate(
        () => document.documentElement.scrollWidth,
      );
      expect(sw).toBeLessThanOrEqual(width);
    }
  });
});

test("screenshots of Explore", async ({ page }) => {
  test.skip(!process.env.SCREENSHOTS, "set SCREENSHOTS=1 to capture");
  mkdirSync(SCREENS, { recursive: true });
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto("/explore?form=results");
    await box(page, true).fill("a");
    await page.getByRole("listbox").waitFor();
    await page.screenshot({ path: `${SCREENS}/explore-list-${width}.png` });
  }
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
