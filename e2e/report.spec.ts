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
    window.__rendered = (window.__rendered ?? 0) + 1;
    const i = document.createElement("input");
    i.type = "hidden";
    i.name = "cf-turnstile-response";
    i.value = "XXXX.DUMMY.TOKEN.XXXX";
    el.append(i);
    return "w1";
  },
  reset() {},
  remove() {
    window.__removed = (window.__removed ?? 0) + 1;
  },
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

test("Corrections? on a company page card opens the item page's form", async ({
  page,
}) => {
  await page.goto("/company/COST");
  const card = page.locator("details.item", {
    hasText: "Report on Financial Risks and Costs of Climate Commitments",
  });
  await card.locator("summary").click();
  const link = card.getByRole("link", {
    name: "Corrections?, Proposal 4, January 15, 2026",
  });
  await expect(link).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
  await link.click();
  await expect(page).toHaveURL(`${ITEM}?correct=1#corrections`);
  await expect(section(page)).toHaveAttribute("open");
  await expect(section(page)).toHaveAttribute("id", "corrections");
  await expect(page.getByLabel("Which part is wrong?")).toBeFocused();
  await expect(section(page)).toBeInViewport();
});

test("a ?correct=1 link renders the section open before any script runs", async ({
  request,
}) => {
  const html = await (await request.get(`${ITEM}?correct=1`)).text();
  expect(html).toMatch(/<details[^>]*id="corrections"[^>]*open=""/);
  const plain = await (await request.get(ITEM)).text();
  expect(plain).not.toMatch(/<details[^>]*id="corrections"[^>]*open=""/);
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
  // Client-side navigation: through the revision history to Apple's item 1.
  // (A card's Corrections? link opens the section on purpose, so it can't
  // show that state doesn't carry over.)
  await page.getByRole("link", { name: "Full revision history" }).click();
  await page
    .getByRole("link", { name: /^Item 1: Election of Directors/ })
    .click();
  await expect(page).toHaveURL(/\/company\/AAPL\/2026-02-24\/1$/);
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

  test("a sent page shows the thanks, not the JavaScript note", async ({
    page,
  }) => {
    await page.goto(`${ITEM}?reported=1`);
    await expect(section(page)).toHaveAttribute("open");
    await expect(section(page).getByRole("status")).toContainText("Thanks.");
    await expect(toggle(page).locator("svg.report-check")).toHaveCount(1);
    await expect(
      section(page).getByText("Reporting needs JavaScript."),
    ).toHaveCount(0);
  });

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

test("a same-route move to another item never paints the old open section", async ({
  page,
}) => {
  await page.goto(ITEM);
  await toggle(page).click();
  await expect(page.getByLabel("Which part is wrong?")).toBeFocused();
  const before = await page.getByRole("heading", { level: 1 }).textContent();
  // No link goes straight from one item to another, so drive the router the
  // way the browser's back and forward buttons do.
  await page.evaluate((title) => {
    const w = window as unknown as { __flash: boolean };
    w.__flash = false;
    new MutationObserver(() => {
      const h1 = document.querySelector("h1")?.textContent;
      const open = document
        .querySelector("details.report")
        ?.hasAttribute("open");
      if (h1 !== title && open) w.__flash = true;
    }).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
    });
    history.pushState(null, "", "/company/COST/2026-01-15/3");
    dispatchEvent(new PopStateEvent("popstate"));
  }, before);
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(
    before ?? "",
  );
  await expect(section(page)).not.toHaveAttribute("open");
  expect(
    await page.evaluate(
      () => (window as unknown as { __flash: boolean }).__flash,
    ),
  ).toBe(false);
});

test("closing the form removes its anti-spam widget", async ({ page }) => {
  await page.goto(ITEM);
  await toggle(page).click();
  await expect(page.locator('input[name="cf-turnstile-response"]')).toHaveCount(
    1,
  );
  await toggle(page).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __removed?: number }).__removed,
      ),
    )
    .toBe(1);
});

test("reopening after a refusal starts at the first field with the text kept and old errors gone", async ({
  page,
}) => {
  await page.goto(ITEM);
  await toggle(page).click();
  await page
    .getByLabel("Which part is wrong?")
    .selectOption({ label: "Summary" });
  await page.getByLabel("What is the problem?").fill("short");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByRole("alert")).toHaveCount(1);
  await toggle(page).click();
  await toggle(page).click();
  await expect(page.getByLabel("Which part is wrong?")).toBeFocused();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByLabel("What is the problem?")).toHaveValue("short");
});

test("after a send, focus moves to the thanks and the flag becomes a check", async ({
  page,
}) => {
  await page.goto(ITEM);
  await expect(toggle(page).locator("svg.report-flag")).toHaveCount(1);
  await expect(toggle(page).locator("svg.report-check")).toHaveCount(0);
  await toggle(page).click();
  await page
    .getByLabel("Which part is wrong?")
    .selectOption({ label: "Board's argument" });
  await page
    .getByLabel("What is the problem?")
    .fill("The board's statement is not in the proxy.");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page).toHaveURL(/\?reported=1$/);
  await expect(section(page).getByRole("status")).toBeFocused();
  await expect(toggle(page).locator("svg.report-check")).toHaveCount(1);
  await expect(toggle(page).locator("svg.report-flag")).toHaveCount(0);
});

test("a fresh load of a sent page shows the thanks without moving focus", async ({
  page,
}) => {
  await page.goto(`${ITEM}?reported=1`);
  await expect(section(page).getByRole("status")).toBeVisible();
  await expect(section(page).getByRole("status")).not.toBeFocused();
});

test("opening before the scripts load still ends with the form", async ({
  page,
}) => {
  let release = () => {};
  const held = new Promise<void>((r) => {
    release = r;
  });
  await page.route("**/assets/*.js", async (route) => {
    await held;
    await route.continue();
  });
  // Module scripts hold back DOMContentLoaded, so wait only for the response.
  await page.goto(ITEM, { waitUntil: "commit" });
  await toggle(page).click();
  await expect(
    section(page).getByText("Reporting needs JavaScript."),
  ).toBeVisible();
  release();
  await expect(page.getByLabel("Which part is wrong?")).toBeFocused();
  await expect(section(page)).toHaveAttribute("open");
});

// Turnstile widgets rendered and not yet removed.
const liveWidgets = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __rendered?: number; __removed?: number };
    return (w.__rendered ?? 0) - (w.__removed ?? 0);
  });

const sendReport = async (page: Page) => {
  await page
    .getByLabel("Which part is wrong?")
    .selectOption({ label: "Board's argument" });
  await page
    .getByLabel("What is the problem?")
    .fill("The board's statement is not in the proxy.");
  await page.getByRole("button", { name: "Send report" }).click();
};

test("after a send, a reader can file another correction", async ({ page }) => {
  await page.goto(ITEM);
  await toggle(page).click();
  await sendReport(page);
  await expect(page).toHaveURL(/\?reported=1$/);
  const another = section(page).getByRole("button", {
    name: "File another correction",
  });
  await expect(another).toBeVisible();
  await another.click();
  await expect(page.getByLabel("Which part is wrong?")).toBeFocused();
  await expect(page.getByLabel("What is the problem?")).toHaveValue("");
  await expect(section(page).getByRole("status")).toHaveCount(0);
  await expect(toggle(page).locator("svg.report-flag")).toHaveCount(1);
  await expect.poll(() => liveWidgets(page)).toBe(1);
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);

  await sendReport(page);
  await expect(section(page).getByRole("status")).toBeFocused();
  await expect(toggle(page).locator("svg.report-check")).toHaveCount(1);
  await expect(page.getByLabel("What is the problem?")).toHaveCount(0);
  await expect.poll(() => liveWidgets(page)).toBe(0);
});

test("a refused second report shows its errors, not the thanks", async ({
  page,
}) => {
  await page.goto(ITEM);
  await toggle(page).click();
  await sendReport(page);
  await section(page)
    .getByRole("button", { name: "File another correction" })
    .click();
  await page
    .getByLabel("Which part is wrong?")
    .selectOption({ label: "Summary" });
  await page.getByLabel("What is the problem?").fill("short");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Describe the problem in 10 to 2,000 characters.",
  );
  await expect(section(page).getByRole("status")).toHaveCount(0);
  await expect(page.getByLabel("What is the problem?")).toHaveValue("short");
});

test("no anti-spam widget outlives its form", async ({ page }) => {
  await page.goto(ITEM);
  for (let i = 0; i < 3; i++) {
    await toggle(page).click();
    await expect.poll(() => liveWidgets(page)).toBe(1);
    await toggle(page).click();
    await expect.poll(() => liveWidgets(page)).toBe(0);
  }
  await toggle(page).click();
  await expect.poll(() => liveWidgets(page)).toBe(1);
  // Leaving the item page takes the open form with it.
  await page
    .getByRole("link", { name: /^Costco/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/company\/COST$/);
  await expect.poll(() => liveWidgets(page)).toBe(0);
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
