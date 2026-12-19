import { expect, test } from "@playwright/test";

test("the ballot page lists upcoming meetings", async ({ page }) => {
  await page.goto("/ballot");
  await expect(
    page.getByRole("heading", { level: 1, name: "Ballot" }),
  ).toBeVisible();
  await expect(page.getByText("This view is in development.")).toHaveCount(0);
  // The seed's only upcoming meeting is in 2099: a later meeting, not one in
  // the next 30 days (BR-76).
  await expect(
    page.getByRole("link", { name: /Fixture Upcoming/ }),
  ).toHaveCount(0);
  await page.goto("/ballot?later=1");
  await expect(
    page.getByRole("link", { name: /Fixture Upcoming/ }),
  ).toBeVisible();
  await page.goto("/ballot");
  await expect(page).toHaveTitle("Ballot · OpenBoardroom");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://openboardroom.org/ballot",
  );
});

test("the old /season address redirects permanently to /ballot", async ({
  request,
}) => {
  const response = await request.get("/season?q=kept", { maxRedirects: 0 });
  expect(response.status()).toBe(301);
  expect(response.headers().location).toBe("/ballot");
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
