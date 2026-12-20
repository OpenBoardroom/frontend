import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

// Reader reports on item 4 (Costco, 2026-01-15). The Turnstile widget is
// Cloudflare's always-pass test key; its script is stubbed so these tests don't
// depend on reaching challenges.cloudflare.com. The Worker's siteverify call
// to Cloudflare is real, with the always-pass test secret.

const ITEM = "/company/COST/2026-01-15/4";
// The "Corrections?" section at the end of the item's card.
const section = (page: Page) => page.locator("details.report");
const toggle = (page: Page) =>
  section(page).locator("summary", { hasText: "Corrections?" });

const STUB = `window.turnstile = {
  render(el) {
    const i = document.createElement("input");
    i.type = "hidden";
    i.name = "cf-turnstile-response";
    i.value = "XXXX.DUMMY.TOKEN.XXXX";
    el.append(i);
    return "w1";
  },
  reset() {},
};`;

test.beforeEach(async ({ page }) => {
  await page.route("**/challenges.cloudflare.com/turnstile/v0/api.js", (r) =>
    r.fulfill({ contentType: "text/javascript", body: STUB }),
  );
});

test("the card ends with a closed Corrections? section", async ({ page }) => {
  await page.goto(ITEM);
  const card = page.locator(".item.open");
  // After "The arguments", as the card's last part.
  await expect(card.locator(".body > :last-child")).toHaveClass(/report/);
  await expect(
    card.locator('section[aria-label="The arguments"] ~ details.report'),
  ).toHaveCount(1);
  await expect(section(page)).not.toHaveAttribute("open");
  await expect(toggle(page)).toBeVisible();
  await expect(page.getByLabel("Which part is wrong?")).toHaveCount(0);
  // Nothing in the meta line is a control any more.
  const meta = page.locator("p.muted", { hasText: /Item 4 of \d+/ });
  await expect(meta.getByRole("button")).toHaveCount(0);
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});

test("opening it shows the form and focuses the first field", async ({
  page,
}) => {
  await page.goto(ITEM);
  await toggle(page).click();
  await expect(section(page)).toHaveAttribute("open");
  const part = page.getByLabel("Which part is wrong?");
  await expect(part).toBeFocused();
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
  await toggle(page).click();
  await expect(section(page)).not.toHaveAttribute("open");
  await expect(part).toHaveCount(0);
});

test("the keyboard opens it too", async ({ page }) => {
  await page.goto(ITEM);
  await toggle(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Which part is wrong?")).toBeFocused();
});

test("a reader sends a report and sees the confirmation", async ({ page }) => {
  await page.goto(ITEM);
  await toggle(page).click();
  await page
    .getByLabel("Which part is wrong?")
    .selectOption({ label: "Board's argument" });
  await page
    .getByLabel("What is the problem?")
    .fill("The board's statement is not in the proxy.");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page).toHaveURL(/\?reported=1$/);
  await expect(section(page)).toHaveAttribute("open");
  const thanks = section(page).getByText(
    "Thanks. A person will review this. Reports are anonymous, so we can't reply. Any correction will appear in the revision history.",
  );
  await expect(thanks).toBeVisible();
  await expect(
    section(page).getByRole("link", { name: "revision history" }),
  ).toHaveAttribute("href", "/corrections");
  // The sent form's token is spent, so the form isn't offered again.
  await expect(page.getByLabel("What is the problem?")).toHaveCount(0);
  await toggle(page).click();
  await toggle(page).click();
  await expect(thanks).toBeVisible();
  await expect(page.getByLabel("What is the problem?")).toHaveCount(0);
});

test("moving to another item leaves the section closed", async ({ page }) => {
  await page.goto(ITEM);
  await toggle(page).click();
  await expect(page.getByLabel("Which part is wrong?")).toBeFocused();
  // Client-side navigation: through the company page to item 3.
  await page
    .getByRole("link", { name: /^Costco/ })
    .first()
    .click();
  const card = page.locator("details.item", {
    has: page.locator('a[href="/company/COST/2026-01-15/3"]'),
  });
  await card.locator("summary").click();
  await card.locator('a[href="/company/COST/2026-01-15/3"]').click();
  await expect(page).toHaveURL(/\/company\/COST\/2026-01-15\/3$/);
  await expect(section(page)).not.toHaveAttribute("open");
  await expect(page.getByLabel("Which part is wrong?")).toHaveCount(0);
  await expect(page.locator('input[name="cf-turnstile-response"]')).toHaveCount(
    0,
  );
});

test("a short report shows an alert and keeps the typed text", async ({
  page,
}) => {
  await page.goto(ITEM);
  await toggle(page).click();
  await page
    .getByLabel("Which part is wrong?")
    .selectOption({ label: "Summary" });
  await page.getByLabel("What is the problem?").fill("short");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Describe the problem in 10 to 2,000 characters.",
  );
  await expect(section(page)).toHaveAttribute("open");
  await expect(page.getByLabel("What is the problem?")).toHaveValue("short");
  await expect(page.getByLabel("Which part is wrong?")).toHaveValue("summary");
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});

test.describe("JavaScript off", () => {
  test.use({ javaScriptEnabled: false });

  test("the section says reporting needs JavaScript", async ({ page }) => {
    await page.goto(ITEM);
    await expect(section(page)).not.toHaveAttribute("open");
    await toggle(page).click();
    await expect(section(page)).toHaveAttribute("open");
    await expect(
      section(page).getByText("Reporting needs JavaScript.", { exact: true }),
    ).toBeVisible();
    await expect(page.locator("form.report-form")).toHaveCount(0);
    await expect(page.getByRole("textbox")).toHaveCount(0);
    await expect(page.locator("noscript")).toHaveCount(0);
  });
});

test("a refused report is sent no-store over the wire", async ({ request }) => {
  // A same-site document POST with no fields: validation refuses it (400).
  const response = await request.post(ITEM, {
    headers: { Origin: "http://localhost:8787" },
    form: { part: "summary", body: "short" },
  });
  expect(response.status()).toBe(400);
  expect(response.headers()["cache-control"]).toBe("no-store");

  // The same through single fetch, as the enhanced form posts it.
  const single = await request.post(`${ITEM}.data`, {
    headers: { Origin: "http://localhost:8787" },
    form: { part: "summary", body: "short" },
  });
  expect(single.status()).toBe(400);
  expect(single.headers()["cache-control"]).toBe("no-store");
});
