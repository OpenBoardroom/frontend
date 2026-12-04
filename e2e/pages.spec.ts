import { expect, test } from "@playwright/test";

test("the ballot page says what it will show", async ({ page }) => {
  await page.goto("/ballot");
  await expect(
    page.getByRole("heading", { level: 1, name: "Ballot" }),
  ).toBeVisible();
  await expect(page.getByText("This view is in development.")).toBeVisible();
  await expect(page).toHaveTitle("Ballot · OpenBoardroom");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://openboardroom.org/ballot",
  );
  await expect(
    page.getByRole("link", { name: "Read about OpenBoardroom" }),
  ).toHaveAttribute("href", "/");
});

test("the old /season address redirects permanently to /ballot", async ({
  request,
}) => {
  const response = await request.get("/season?q=kept", { maxRedirects: 0 });
  expect(response.status()).toBe(301);
  expect(response.headers().location).toBe("/ballot");
});

test("explore echoes the search query, and shows nothing without one", async ({
  page,
}) => {
  await page.goto("/explore?q=water");
  await expect(page).toHaveTitle("Explore · OpenBoardroom");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://openboardroom.org/explore",
  );
  await expect(
    page.getByText("Search for “water” will work once Explore is ready."),
  ).toBeVisible();
  await page.goto("/explore");
  await expect(page.getByText(/Search for/)).toHaveCount(0);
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
    page.getByText(`Search for “${hostile}”`, { exact: false }),
  ).toBeVisible();
  await expect(page.locator("main img")).toHaveCount(0);
  expect(dialog).toBe(false);
});

test("a long query is capped at 200 characters", async ({ page }) => {
  await page.goto(`/explore?q=${"y".repeat(1000)}`);
  const text = await page.getByText(/Search for/).textContent();
  expect(text?.match(/y+/)?.[0]).toHaveLength(200);
});

test("a long query without spaces doesn't scroll the page sideways", async ({
  page,
}) => {
  // Final review: 200 unbroken characters pushed the page to 1705px wide.
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(`/explore?q=${"y".repeat(200)}`);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(375);
});

test("the echoed query is isolated from the surrounding text", async ({
  page,
}) => {
  // A right-to-left override in the query can't reorder the sentence around it.
  await page.goto(`/explore?q=${encodeURIComponent("water‮abc")}`);
  await expect(page.locator("main bdi")).toHaveText("water‮abc");
});

test("the roadmap shows every milestone with why and when", async ({
  page,
}) => {
  await page.goto("/roadmap");
  await expect(
    page.getByRole("heading", { level: 1, name: "Roadmap" }),
  ).toBeVisible();
  await expect(page).toHaveTitle("Roadmap · OpenBoardroom");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://openboardroom.org/roadmap",
  );
  const timeline = page.locator("main ol.timeline");
  await expect(timeline.getByRole("listitem")).toHaveCount(9);
  await expect(timeline.getByRole("heading", { level: 2 })).toHaveText([
    "Foundations",
    "Ballot data for the S&P 100",
    "Review and vote results",
    "Public site with real ballot items",
    "Data-quality checks for vote disclosures",
    "Nonprofit ownership",
    "Launch for the 2027 proxy season",
    "Ballot data for the S&P 500",
    "2026 ballots for the S&P 500",
  ]);
  await expect(timeline.getByText("In progress · later")).toHaveCount(2);
  await expect(
    timeline.getByText("In progress · before the 2027 proxy season"),
  ).toBeVisible();
  await expect(timeline.getByText("Done · November 2026")).toHaveCount(3);
  await expect(timeline.getByText("Later", { exact: true })).toHaveCount(1);
  // A later milestone with a season keeps it (spec update 2026-12-04).
  await expect(
    timeline.getByText("Later · during the 2027 season"),
  ).toBeVisible();
  await expect(
    timeline.getByText(/^See what's on each company's ballot/),
  ).toBeVisible();
});
