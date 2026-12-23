import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Must match the message e2e/fixture-github.ts injects into the commit feed.
const HOSTILE_MESSAGE = "<img src=x onerror=alert(1)>";

const HEADINGS = [
  "What OpenBoardroom is",
  "Why it matters",
  "How it works",
  "Our values",
  "Who runs it",
];

test("renders the About sections, the status panel, and three collapsed examples", async ({
  page,
}) => {
  await page.goto("/");
  for (const name of HEADINGS) {
    await expect(page.getByRole("heading", { name })).toBeVisible();
  }
  await expect(page.locator("aside")).toContainText(
    "Ballot data for the S&P 500",
  );
  const examples = page.locator("details.item");
  await expect(examples).toHaveCount(3);
  for (const example of await examples.all()) {
    await expect(example).not.toHaveAttribute("open", /.*/);
  }
});

test("opening an example shows vote distribution and community", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("details.item > summary").first().click();
  await expect(page.getByText("Vote distribution").first()).toBeVisible();
  await expect(
    page.getByText("Example content, not real users.").first(),
  ).toBeVisible();
});

test("an example's Corrections? opens to how reports work, with no form", async ({
  page,
}) => {
  await page.goto("/");
  const example = page.locator("details.item").first();
  await example.locator("summary").first().click();
  const corrections = example.locator("details.report");
  await expect(corrections).not.toHaveAttribute("open");
  await corrections.locator("summary", { hasText: "Corrections?" }).click();
  await expect(corrections).toHaveAttribute("open");
  await expect(corrections.getByText(/Reports are anonymous/)).toBeVisible();
  await expect(corrections.locator("form, select, textarea")).toHaveCount(0);
});

test("an example's copy-link icon copies its anchor on the home page", async ({
  page,
  context,
  baseURL,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  const card = page.locator(".item-card").first();
  const id = await card.getAttribute("id");
  await card.getByRole("link", { name: /^Copy link to the example,/ }).click();
  await expect(card.getByText("Link copied")).toBeVisible();
  await expect(card.locator("details.item")).not.toHaveAttribute("open");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    `${baseURL}/#${id}`,
  );
});

test("commit messages render as text", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText(HOSTILE_MESSAGE)).toBeVisible();
  await expect(page.locator("aside img")).toHaveCount(0);
});

test("meets WCAG AA", async ({ page }) => {
  await page.goto("/");
  for (const summary of await page.locator("details.item > summary").all()) {
    await summary.click();
  }
  await expect(page.locator("details.item[open]")).toHaveCount(3);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(results.violations).toEqual([]);
});

test("declares openboardroom.org as the canonical URL", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://openboardroom.org/",
  );
});

test("redirect host", async ({ request }) => {
  const response = await request.get("/x?y=1", {
    headers: { host: "brdrmr.org" },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(301);
  expect(response.headers().location).toBe("https://openboardroom.org/x?y=1");
});

test("external links open in a new tab; on-site links stay in this one", async ({
  page,
}) => {
  await page.goto("/");
  for (const summary of await page.locator("details.item > summary").all()) {
    await summary.click();
  }
  const links = await page.locator("a[href]").evaluateAll((as) =>
    as.map((a) => ({
      href: a.getAttribute("href") ?? "",
      target: a.getAttribute("target"),
      rel: a.getAttribute("rel"),
      text: a.textContent ?? "",
    })),
  );
  const external = links.filter((l) => /^https?:\/\//.test(l.href));
  // Guard: the page has source, citation, and commit links to check.
  expect(external.length).toBeGreaterThan(10);
  for (const l of external) {
    expect(l, l.href).toMatchObject({
      target: "_blank",
      rel: "noopener noreferrer",
    });
    // Screen readers announce the new tab; sighted readers see no extra text.
    expect(l.text, l.href).toMatch(/\S \(opens in a new tab\)$/);
  }
  for (const l of links.filter((l) => !/^https?:\/\//.test(l.href))) {
    expect(l.target, l.href).toBeNull();
    expect(l.text, l.href).not.toContain("opens in a new tab");
  }
  await expect(
    page.locator("a[target=_blank] .visually-hidden").first(),
  ).toHaveText("(opens in a new tab)");
});

test("phone width", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("works without JavaScript", async ({ page }) => {
    await page.goto("/");
    const first = page.locator("details.item").first();
    await expect(first).not.toHaveAttribute("open", /.*/);
    await first.locator("> summary").click();
    await expect(first).toHaveAttribute("open", /.*/);
  });
});

test("the status panel is a progress strip that links to the roadmap", async ({
  page,
}) => {
  await page.goto("/");
  const panel = page.getByRole("complementary", { name: "Status" });
  await expect(
    panel.getByText(
      "Now: Data-quality checks for vote disclosures; Nonprofit ownership; Ballot data for the S&P 500",
      { exact: true },
    ),
  ).toBeVisible();
  // Timing stays on the roadmap page; the strip names what's underway.
  await expect(panel.getByText("during the 2027 season")).toHaveCount(0);
  await expect(
    panel.getByRole("link", { name: /Full roadmap/ }),
  ).toHaveAttribute("href", "/roadmap");
  await expect(panel.locator("ol.milestones")).toHaveCount(0);
  await expect(
    panel.getByRole("heading", { name: "Recent work" }),
  ).toBeVisible();
});

test("the strip reads as one sentence", async ({ page }) => {
  await page.goto("/");
  const panel = page.getByRole("complementary", { name: "Status" });
  const summary = panel.getByText(
    "4 of 10 milestones done. Now: Data-quality checks for vote disclosures; Nonprofit ownership; Ballot data for the S&P 500.",
    { exact: true },
  );
  await expect(summary).toBeAttached();
  await expect(summary).toHaveClass(/visually-hidden/);
  for (const hidden of await panel.locator(".strip-marks, .strip-bar").all()) {
    await expect(hidden).toHaveAttribute("aria-hidden", "true");
  }
  await expect(panel.locator(".strip-marks, .strip-bar")).toHaveCount(2);
  // The bar counts milestones: 4 of 10 done (spec update 2026-12-21).
  await expect(panel.locator(".strip-fill")).toHaveAttribute(
    "style",
    /width: ?40(\.0+)?%/,
  );
});
