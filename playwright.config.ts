import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "*.spec.ts",
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: "http://localhost:8787", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "node e2e/fixture-github.ts",
      url: "http://localhost:8788/health",
      reuseExistingServer: !process.env.CI,
    },
    {
      // GITHUB_API_BASE and TURNSTILE_SECRET_KEY are passed with --var for e2e only;
      // wrangler.jsonc never has them. TURNSTILE_SITE_KEY overrides the production
      // key there. Both Turnstile values are Cloudflare's always-pass test keys.
      command:
        "node e2e/prepare-worker-config.ts && pnpm exec wrangler dev -c build/server/wrangler.e2e.json --port 8787 --var GITHUB_API_BASE:http://localhost:8788 --var TURNSTILE_SITE_KEY:1x00000000000000000000AA --var TURNSTILE_SECRET_KEY:1x0000000000000000000000000000000AA",
      url: "http://localhost:8787",
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    },
  ],
});
