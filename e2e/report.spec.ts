import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Reader reports on item 4 (Costco, 2026-01-15). The Turnstile widget is
// Cloudflare's always-pass test key; its script is stubbed so these tests don't
// depend on reaching challenges.cloudflare.com. The Worker's siteverify call
// to Cloudflare is real, with the always-pass test secret.

const ITEM = "/company/COST/2026-01-15/4";
const NO_JS = "Reporting needs JavaScript for the anti-spam check.";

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

test("a reader sends a report and sees the confirmation", async ({ page }) => {
  await page.goto(ITEM);
  await page.getByText("Report a problem", { exact: true }).click();
  await page
    .getByLabel("Which part is wrong?")
    .selectOption({ label: "Board's argument" });
  await page
    .getByLabel("What is the problem?")
    .fill("The board's statement is not in the proxy.");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page).toHaveURL(/\?reported=1$/);
  await expect(
    page.getByText(
      "Thanks. A person will review this. Reports are anonymous, so we can't reply. Any correction will appear in the correction log.",
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "correction log" }),
  ).toHaveAttribute("href", "/corrections");
});

test("a short report shows an alert and keeps the typed text", async ({
  page,
}) => {
  await page.goto(ITEM);
  await page.getByText("Report a problem", { exact: true }).click();
  await page
    .getByLabel("Which part is wrong?")
    .selectOption({ label: "Summary" });
  await page.getByLabel("What is the problem?").fill("short");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Describe the problem in 10 to 2,000 characters.",
  );
  await expect(page.getByLabel("What is the problem?")).toHaveValue("short");
  await expect(page.getByLabel("Which part is wrong?")).toHaveValue("summary");
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});

test.describe("JavaScript off", () => {
  test.use({ javaScriptEnabled: false });

  test("says reporting needs JavaScript and shows no form", async ({
    page,
  }) => {
    await page.goto(ITEM);
    // Playwright's text matchers skip <noscript>, so read the element itself.
    const line = page.locator("noscript p", { hasText: NO_JS });
    await expect(line).toHaveCount(1);
    expect(
      await line.evaluate((el) => {
        const box = el.getBoundingClientRect();
        return getComputedStyle(el).display !== "none" && box.height > 0;
      }),
    ).toBe(true);
    await expect(page.locator("form.report-form")).toHaveCount(0);
    await expect(page.getByRole("textbox")).toHaveCount(0);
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
