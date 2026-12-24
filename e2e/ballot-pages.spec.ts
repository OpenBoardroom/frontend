import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

// Item and company pages over the seeded database (scripts/e2e-db.sh).
// Every test runs with JavaScript on and off: the pages are server-rendered.

const SCREENS = ".superpowers/sdd/2026-12-04-ballot-pages/screens";

const facts = (page: Page) => page.getByRole("region", { name: "The facts" });
const discussion = (page: Page) =>
  page.getByRole("region", { name: "The arguments" });

// The company page's card: the wrapper holds the meta row and the <details>.
const card = (page: Page, title: string) =>
  page.locator(".item-card", { hasText: title });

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
      // Each filing is linked once, in the last row.
      await expect(f.getByRole("link", { name: /^proxy/ })).toHaveCount(0);
      const sources = f.getByRole("row", { name: /^Sources/ });
      await expect(f.getByRole("row").last()).toHaveText(/^Sources/);
      await expect(
        sources.getByRole("link", { name: /^Proxy statement/ }),
      ).toHaveCount(1);
      await expect(
        f.getByText("1.4% of votes for or against were for"),
      ).toBeVisible();
      await expect(f.getByText("Failed")).toBeVisible();
      await expect(f.getByText("For 4,058,782")).toBeVisible();
      await expect(
        f.getByRole("link", { name: /^Results filing/ }),
      ).toHaveCount(0);
      await expect(
        sources.getByRole("link", { name: /^Vote results/ }),
      ).toHaveAttribute("href", /sec\.gov.*cost-20260115\.htm/);

      const d = discussion(page);
      await expect(d.getByText("The arguments", { exact: true })).toBeVisible();
      const proponents = d.getByText("Proponents", { exact: true });
      const board = d.getByText("Board", { exact: true });
      await expect(proponents).toBeVisible();
      await expect(board).toBeVisible();
      // Two columns, the proponents first.
      const px = (await proponents.boundingBox())?.x ?? 0;
      const bx = (await board.boundingBox())?.x ?? 0;
      expect(bx).toBeGreaterThan(px);
      await expect(
        d.getByText("Drafted with AI from the proxy and checked by a person"),
      ).toHaveCount(1);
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
      ).toHaveText(/Corrected Dec 1, 2026$/);
      const own = page.getByRole("region", {
        name: "Revision history for this item",
      });
      await expect(
        own.getByRole("link", { name: "Full revision history" }),
      ).toHaveAttribute("href", "/corrections");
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

    test("a mixed section shows one label, the unchecked one, below both sides", async ({
      page,
    }) => {
      await page.goto("/company/BRK-B/2026-05-02/4");
      const d = discussion(page);
      const pending =
        "Drafted with AI from the proxy · not yet checked by a person";
      await expect(d.getByText(pending)).toHaveCount(1);
      await expect(d.getByText("and checked by a person")).toHaveCount(0);
      const label = (await d.getByText(pending).boundingBox())?.y ?? 0;
      for (const text of [
        "Pending proponent text, shown with its status.",
        "Pending board text, shown with its status.",
      ]) {
        const box = await d.getByText(text).boundingBox();
        expect(label).toBeGreaterThan((box?.y ?? 0) + (box?.height ?? 0));
      }
      await expect(d.getByRole("link", { name: "How?" })).toHaveCount(1);
    });

    test("an approved text keeps the checked label, and a pending revision is hidden", async ({
      page,
    }) => {
      await page.goto("/company/COST/2026-01-15/4");
      const d = discussion(page);
      await expect(
        d.getByText("Drafted with AI from the proxy and checked by a person"),
      ).toHaveCount(1);
      await expect(d.getByText("not yet checked")).toHaveCount(0);
      await expect(page.getByText("Pending revision hidden")).toHaveCount(0);
    });

    test("a management item shows the summary only", async ({ page }) => {
      await page.goto("/company/COST/2026-01-15/2");
      const d = discussion(page);
      await expect(
        d.getByText("Shareholders are asked to ratify"),
      ).toBeVisible();
      await expect(d.getByText("Written by a reviewer")).toBeVisible();
      await expect(d.getByText("Proponents", { exact: true })).toHaveCount(0);
      await expect(d.getByText("Not yet checked")).toHaveCount(0);
      await expect(page.getByText("Management proposal")).toBeVisible();
    });

    test("the argument columns stack on a narrow screen", async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto("/company/COST/2026-01-15/4");
      const d = discussion(page);
      const py =
        (await d.getByText("Proponents", { exact: true }).boundingBox())?.y ??
        0;
      const by =
        (await d.getByText("Board", { exact: true }).boundingBox())?.y ?? 0;
      expect(by).toBeGreaterThan(py);
      await noOverflow(page, 360);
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
        card(page, "Ratification of Auditor").locator("summary"),
      ).toContainText("Vote on Jun 1");
    });

    test("an item with a pending change says so", async ({ page }) => {
      await page.goto("/company/BRK-B/2026-05-02/3");
      await expect(
        page.getByText("A correction to this item is under review."),
      ).toBeVisible();
      // The company page's card says so too, inside its body.
      await page.goto("/company/BRK-B");
      const three = card(page, "Proposal 3").first();
      await three.locator("summary").click();
      await expect(
        three.getByText("A correction to this item is under review."),
      ).toBeVisible();
    });

    test("a withdrawn item stays listed and is marked", async ({ page }) => {
      await page.goto("/company/BRK-B/2026-05-02/2");
      await expect(page.getByText("Withdrawn").first()).toBeVisible();
      await page.goto("/company/BRK-B");
      await expect(
        card(page, "Report on Political Contributions").locator("summary"),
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
        card(page, "Report on Risks and Costs Related to Operations").locator(
          "summary",
        ),
      ).toContainText("Failed · 1.1% for");
      // Each card ends with Corrections?, a link into its item page.
      const election = card(page, "Election of Directors");
      await expect(election.getByText("Open this item’s page")).toHaveCount(0);
      await expect(
        // Inside the closed card, so hidden until it opens.
        election.getByRole("link", {
          name: /^Corrections\?, Proposal 1,/,
          includeHidden: true,
        }),
      ).toHaveAttribute(
        "href",
        "/company/AAPL/2026-02-24/1?correct=1#corrections",
      );
    });

    test("company page cards start closed and open to both sections", async ({
      page,
    }) => {
      await page.goto("/company/COST");
      const cards = page.locator(".item-card > details.item");
      await expect(cards).toHaveCount(4);
      for (const c of await cards.all()) {
        await expect(c).not.toHaveAttribute("open");
      }
      const title =
        "Report on Financial Risks and Costs of Climate Commitments";
      const four = card(page, title);
      const name = "Proposal 4, January 15, 2026";
      await expect(four.locator(".meta-row")).toContainText(
        "Costco Wholesale · January 15, 2026 · Proposal 4",
      );
      await expect(
        four.getByRole("link", { name: `Copy link to ${name}` }),
      ).toHaveAttribute("href", "/company/COST/2026-01-15/4");
      await expect(
        page.getByRole("region", { name: `The facts, ${name}` }),
      ).toBeHidden();
      await four.locator("summary").click();
      await expect(four.locator("details.item")).toHaveAttribute("open");
      await expect(
        page.getByRole("region", { name: `The facts, ${name}` }),
      ).toBeVisible();
      const args = page.getByRole("region", {
        name: `The arguments, ${name}`,
      });
      await expect(args.getByText("Proponents", { exact: true })).toBeVisible();
      await expect(args.getByText("Board", { exact: true })).toBeVisible();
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

    test("the copy-link icon copies the item's URL, or leads to it without JavaScript", async ({
      page,
      context,
      baseURL,
    }) => {
      await page.goto("/company/COST");
      const link = page.getByRole("link", {
        name: "Copy link to Proposal 4, January 15, 2026",
      });
      if (!js) {
        await link.click();
        await expect(page).toHaveURL("/company/COST/2026-01-15/4");
        return;
      }
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      // Brown on hover, like the Corrections? flag.
      await link.hover();
      await expect(link).toHaveCSS("color", "rgb(122, 59, 59)");
      await link.click();
      await expect(page.getByText("Link copied")).toBeVisible();
      await expect(page.getByText("Link copied")).toHaveCSS(
        "color",
        "rgb(61, 107, 47)",
      );
      // Copying doesn't navigate, and doesn't open the card.
      await expect(page).toHaveURL("/company/COST");
      await expect(
        card(
          page,
          "Report on Financial Risks and Costs of Climate Commitments",
        ).locator("details"),
      ).not.toHaveAttribute("open");
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        `${baseURL}/company/COST/2026-01-15/4`,
      );
      await expect(page.getByText("Link copied")).toBeHidden({ timeout: 4000 });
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
    ["ballot", "/ballot"],
    ["corrections", "/corrections"],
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

for (const js of [true, false]) {
  test.describe(`ballot and corrections, JavaScript ${js ? "on" : "off"}`, () => {
    test.use({ javaScriptEnabled: js });

    test("/ballot lists the upcoming meeting and links Explore", async ({
      page,
    }) => {
      const response = await page.goto("/ballot");
      expect(response?.headers()["cache-control"]).toBe(
        "public, max-age=60, s-maxage=300",
      );
      await expect(page).toHaveTitle("Ballot · OpenBoardroom");
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        "href",
        "https://openboardroom.org/ballot",
      );
      const row = page
        .getByRole("listitem")
        .filter({ hasText: "Fixture Upcoming" });
      await expect(row).toContainText("June 1, 2099");
      await expect(row).toContainText("Annual meeting");
      await expect(row).toContainText("2 items");
      await expect(
        row.getByRole("link", { name: /Fixture Upcoming/ }),
      ).toHaveAttribute("href", "/company/FIXT");
      await expect(
        page.getByText("Most S&P 500 companies file in March and April."),
      ).toBeVisible();
      await expect(
        page
          .getByRole("main")
          .getByRole("link", { name: "Browse companies in Explore" }),
      ).toHaveAttribute("href", "/explore");
    });

    test("/corrections lists entries newest first, with labels, values, anchors and item links", async ({
      page,
    }) => {
      const response = await page.goto("/corrections");
      expect(response?.headers()["cache-control"]).toBe(
        "public, max-age=60, s-maxage=300",
      );
      await expect(page).toHaveTitle("Revision History · OpenBoardroom");
      await expect(
        page.getByRole("heading", { level: 1, name: "Revision History" }),
      ).toBeVisible();
      await expect(
        page.getByText(
          "Every correction made to a ballot item after it was published, newest first. Each entry shows what changed, the value before and after, and the reason.",
        ),
      ).toBeVisible();
      await expect(page.locator('meta[name="description"]')).toHaveAttribute(
        "content",
        "Every correction made to a ballot item after it was published: what changed, the value before and after, and the reason.",
      );
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        "href",
        "https://openboardroom.org/corrections",
      );
      const entries = page.getByRole("main").getByRole("listitem");
      await expect(entries).toHaveCount(2);
      // Newest first.
      const days = await entries.locator("strong").allTextContents();
      const times = days.map((d) => Date.parse(d.split(" · ")[0] ?? ""));
      expect(times[0]).toBeGreaterThanOrEqual(times[1] ?? 0);
      // Labels, not column names.
      await expect(page.getByText("Submitted by").first()).toBeVisible();
      await expect(page.getByText("lead_filer")).toHaveCount(0);
      await expect(page.getByText("Before: (none)").first()).toBeVisible();
      await expect(
        page.getByRole("link", { name: /0000909832-25-000159/ }),
      ).toHaveAttribute("href", /sec\.gov\/Archives\/edgar\/data\/909832\//);
      // Each entry has an anchor and an item link.
      const ids = await entries.evaluateAll((els) => els.map((e) => e.id));
      expect(ids.every((id) => /^\d+$/.test(id))).toBe(true);
      const own = page.locator(`[id="${ids[0]}"]`);
      await expect(
        own.getByRole("link", { name: /^Item \d+/ }),
      ).toHaveAttribute("href", /^\/company\/[A-Z-]+\/\d{4}-\d{2}-\d{2}\/\d+$/);
    });

    test("an item's Corrected link lands on its log entry", async ({
      page,
    }) => {
      await page.goto("/company/COST/2026-01-15/4");
      const href = await facts(page)
        .getByRole("link", { name: "Corrected Dec 1, 2026" })
        .getAttribute("href");
      await page.goto(href ?? "/");
      await expect(
        page.locator(`[id="${(href ?? "").split("#")[1]}"]`),
      ).toHaveCount(1);
    });

    test("every page has a Revision History link in the footer", async ({
      page,
    }) => {
      for (const path of ["/", "/ballot", "/corrections", "/company/AAPL"]) {
        await page.goto(path);
        await expect(
          page
            .getByRole("contentinfo")
            .getByRole("link", { name: "Revision History" }),
        ).toHaveAttribute("href", "/corrections");
      }
    });

    test("/ballot fits the seed on one page, and a page past the end goes back", async ({
      page,
    }) => {
      await page.goto("/ballot?page=5");
      await expect(page).toHaveURL(/\/ballot$/);
      await expect(page.getByRole("navigation", { name: "Pages" })).toHaveCount(
        0,
      );
      await expect(
        page.getByRole("link", { name: /Fixture Upcoming/ }),
      ).toBeVisible();
    });

    test("ballot and corrections pass axe at 360 and 1280 pixels", async ({
      page,
    }) => {
      test.skip(!js, "axe needs JavaScript");
      for (const path of ["/ballot", "/corrections"]) {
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

// Ballot search (spec 2026-12-23). The seed's only upcoming meeting is FIXT's
// on June 1, 2099; COST, AAPL and BRK-B have met.
const BALLOT_LABEL = "Search companies or proposal titles";
const ballotBox = (page: Page, js: boolean) =>
  page.getByRole("main").getByRole(js ? "combobox" : "searchbox", {
    name: BALLOT_LABEL,
  });
async function searchBallot(page: Page, text: string, js: boolean) {
  await ballotBox(page, js).fill(text);
  await ballotBox(page, js).press("Enter");
}
const proposals = (page: Page) => page.locator("main ul.title-list > li");

for (const js of [true, false]) {
  test.describe(`ballot search, JavaScript ${js ? "on" : "off"}`, () => {
    test.use({ javaScriptEnabled: js });

    test("a ticker narrows the meetings to that company", async ({ page }) => {
      await page.goto("/ballot");
      await expect(ballotBox(page, js)).toHaveAttribute(
        "placeholder",
        `${BALLOT_LABEL}…`,
      );
      await searchBallot(page, "fixt", js);
      await expect(page).toHaveURL(/\/ballot\?company=FIXT$/);
      await expect(page.locator(".tag-company")).toHaveText(/FIXT/);
      await expect(
        page.getByRole("listitem").filter({ hasText: "June 1, 2099" }),
      ).toContainText("Fixture Upcoming");
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        "href",
        "https://openboardroom.org/ballot?company=FIXT",
      );
    });

    test("a keyword lists the matching upcoming proposals", async ({
      page,
    }) => {
      await page.goto("/ballot");
      await searchBallot(page, "Auditor", js);
      await expect(page).toHaveURL(/\/ballot\?keyword=Auditor$/);
      await expect(
        page.getByRole("heading", { name: "Proposals" }),
      ).toBeVisible();
      await expect(proposals(page)).toHaveCount(1);
      await expect(proposals(page).first()).toContainText("Fixture Upcoming");
      await expect(proposals(page).first()).toContainText(
        "June 1, 2099 · Proposal 2",
      );
      await expect(
        proposals(page)
          .first()
          .getByRole("link", { name: "Ratification of Auditor" }),
      ).toHaveAttribute("href", "/company/FIXT/2099-06-01/2");
    });

    test("a keyword found only at past meetings finds nothing here", async ({
      page,
    }) => {
      await page.goto("/ballot");
      await searchBallot(page, "Climate", js);
      await expect(
        page.getByText("No upcoming proposals match these filters."),
      ).toBeVisible();
    });

    test("a company with no upcoming meeting links its page", async ({
      page,
    }) => {
      await page.goto("/ballot");
      await searchBallot(page, "Apple", js);
      await expect(page).toHaveURL(/\/ballot\?company=AAPL$/);
      await expect(
        page.getByText("No upcoming meetings for these companies."),
      ).toBeVisible();
      await expect(
        page.getByRole("main").getByRole("link", { name: "Apple" }),
      ).toHaveAttribute("href", "/company/AAPL");
    });

    test("a filing-type word is a keyword on Ballot", async ({ page }) => {
      await page.goto("/ballot");
      await searchBallot(page, "proxy", js);
      await expect(page).toHaveURL(/\/ballot\?keyword=proxy$/);
      await expect(page.locator(".tag-keyword")).toHaveText(/proxy/);
    });

    test("a page past the end goes back and keeps the tags", async ({
      page,
    }) => {
      await page.goto("/ballot?company=FIXT&keyword=Auditor&page=9");
      await expect(page).toHaveURL(/\/ballot\?company=FIXT&keyword=Auditor$/);
      await expect(page.locator(".tag-company")).toHaveText(/FIXT/);
      await expect(page.locator(".tag-keyword")).toHaveText(/Auditor/);
      await expect(proposals(page)).toHaveCount(1);
    });

    test("removing the tag goes back to the whole list", async ({ page }) => {
      await page.goto("/ballot?company=FIXT");
      await page
        .getByRole(js ? "button" : "link", { name: "Remove filter FIXT" })
        .click();
      await expect(page).toHaveURL(/\/ballot$/);
      await expect(page.locator(".tag")).toHaveCount(0);
    });

    test("suggests companies only, and searches upcoming titles", async ({
      page,
    }) => {
      test.skip(!js, "suggestions need JavaScript");
      await page.goto("/ballot");
      await ballotBox(page, js).fill("pro");
      const list = page.getByRole("listbox", { name: "Suggestions" });
      await expect(list.getByRole("option", { name: /Proxy/ })).toHaveCount(0);
      await expect(list.getByRole("option").last()).toHaveText(
        "Search upcoming proposal titles for 'pro'",
      );
      await ballotBox(page, js).fill("fix");
      await expect(list.getByRole("option", { name: /FIXT/ })).toBeVisible();
      await ballotBox(page, js).press("ArrowDown");
      await ballotBox(page, js).press("Enter");
      await expect(page).toHaveURL(/\/ballot\?company=FIXT$/);
      await expect(page.locator(".tag-company")).toHaveText(/FIXT/);
    });

    test("two quick additions both land, built on the one still loading", async ({
      page,
    }) => {
      test.skip(!js, "in-place additions need JavaScript");
      await page.goto("/ballot");
      await ballotBox(page, js).waitFor();
      // Hold Ballot's data back, so the second addition starts while the
      // first is still loading and must build on where that one is heading.
      await page.route(/\/ballot\.data/, async (route) => {
        await new Promise((r) => setTimeout(r, 800));
        await route.continue();
      });
      for (const text of ["fix", "app"]) {
        await ballotBox(page, js).fill(text);
        await ballotBox(page, js).press("ArrowDown");
        await ballotBox(page, js).press("Enter");
      }
      await expect(page).toHaveURL(/\/ballot\?company=FIXT&company=AAPL$/);
      await expect(page.locator(".tag-company")).toHaveCount(2);
    });

    test("search results pass axe at 360 and 1280 pixels", async ({ page }) => {
      test.skip(!js, "axe needs JavaScript");
      for (const path of ["/ballot?keyword=Auditor", "/ballot?company=AAPL"]) {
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

// Listing cards (spec 2026-12-23-list-cards): the whole card opens its page.
for (const js of [true, false]) {
  test.describe(`listing cards, JavaScript ${js ? "on" : "off"}`, () => {
    test.use({ javaScriptEnabled: js });

    for (const [what, path, side, to] of [
      ["a company", "/explore", "Results amended", "/company/AAPL"],
      ["a meeting", "/ballot", "Proxy filed Apr 1, 2099", "/company/FIXT"],
      [
        "a proposal",
        "/explore?keyword=Report",
        "Withdrawn",
        "/company/BRK-B/2026-05-02/2",
      ],
    ] as const) {
      test(`clicking ${what} card's side text opens its page`, async ({
        page,
      }) => {
        await page.goto(path);
        // The title's link covers the card, so Playwright's own click would
        // refuse (the link intercepts it). Click where a reader would.
        const box = await page
          .locator(".list-card .side", { hasText: side })
          .boundingBox();
        if (!box) throw new Error(`no side text "${side}"`);
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await expect(page).toHaveURL(new RegExp(`${to}$`));
      });
    }

    test("on a phone the side text takes its own full-width line", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto("/explore");
      // A full basis, not just a lucky wrap: the rule must outrank the wide one.
      await expect(page.locator(".list-card .side").first()).toHaveCSS(
        "flex-basis",
        "100%",
      );
    });

    test("a card's border turns brown on hover", async ({ page }) => {
      await page.goto("/ballot");
      const c = page.locator(".list-card").first();
      await c.hover();
      await expect(c).toHaveCSS("border-top-color", "rgb(122, 59, 59)");
    });

    test("cards pass axe and fit at 360 and 1280 pixels", async ({ page }) => {
      test.skip(!js, "axe needs JavaScript");
      for (const path of [
        "/explore",
        "/explore?keyword=Report",
        "/ballot",
        "/ballot?keyword=Auditor",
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
