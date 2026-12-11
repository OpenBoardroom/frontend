# Unchecked Texts and Reader Reports: Frontend (BR-74/75) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Item pages show pending texts with a "not yet checked" label, and readers can send an anonymous report from an item page.

**Architecture:**
- **The texts:** they're read from `published_item_texts`, which now has a `review_status` column, and labelled in `app/lib/ballot.ts`.
- **The report:**
  - A server module, `app/server/reports.ts`, validates it, verifies Turnstile, applies the rate limiter, checks that the item is published (through `HYPERDRIVE`, as `web_ro`), and inserts it (through `HYPERDRIVE_REPORT`, as `web_report`).
  - The item route's `action` calls it, and redirects to `?reported=1`.
  - The form appears only when JavaScript runs.

**Tech Stack:** React Router v7 on Cloudflare Workers, Kysely with postgres.js over Hyperdrive, Cloudflare Turnstile, the Workers Rate Limiting binding, Vitest, Playwright, and Biome.

**Spec:** `architecture/docs/specs/2026-12-10-unchecked-texts-and-reader-reports-design.md` (approved 2026-12-11) and ADR-0006. Issues: OpenBoardroom/architecture#74 and #75.

**Prerequisites:**
- The backend PR is merged and migrated in production.
- The infrastructure PR is merged, and its `report_hyperdrive_id` is known.

## Global Constraints

- **Labels, verbatim:**
  - Pending model text: `Drafted with AI from the proxy · not yet checked by a person`
  - Approved model text: `Drafted with AI from the proxy and checked by a person`
  - Reviewer's text: `Written by a reviewer`
  - Both sides' arguments use the same label rules and layout.
- **Report fields:**
  - `part`: one of `summary`, `proponent_argument`, `board_argument`, `facts`, labelled "Summary", "Proponent's argument", "Board's argument", and "Facts (title, vote, results…)". All four are always offered.
  - `body`: 10–2,000 characters after trimming; characters are counted with `Array.from`.
  - `source` (optional): at most 500 characters, and must start with `https://`.
  - `cf-turnstile-response`: required.
- **Copy, verbatim:**
  - **Link:** `Report a problem`
  - **Confirmation:** `Thanks. A person will review this. Reports are anonymous, so we can't reply. Any correction will appear in the correction log.` Its "correction log" links to `/corrections`.
  - **No JavaScript:** `Reporting needs JavaScript for the anti-spam check.`
  - **Flood bound:** `We can't take more reports right now. Please try again later.`
- **The report action, in order:**
  1. Same-site `Origin`; otherwise 403.
  2. Rate limit `REPORT_LIMITER.limit({ key })`, where `key` is the `CF-Connecting-IP` header. The key is never logged or stored. Over the limit gives 429.
  3. Field validation; otherwise 400 with the form re-shown and the reader's text kept.
  4. Turnstile `siteverify`, with secret `TURNSTILE_SECRET_KEY` and the `remoteip` left out. Failure gives 400.
  5. The item is published, through `web_ro`; otherwise 404.
  6. Insert through `web_report`, with no `returning`. The database error `report limit reached` gives 503 with the flood-bound copy. Any other failure gives 503.
  7. On success, `303` to the item URL with `?reported=1`.

  Every response is `Cache-Control: no-store`.
- **Bindings:**
  - `HYPERDRIVE_REPORT` (Hyperdrive), id from the infrastructure output, with `localConnectionString` `postgres://web_report:web_report_local@127.0.0.1:5432/openboardroom?sslmode=disable`.
  - `REPORT_LIMITER` (rate limit): 5 per 60 seconds **(verify the binding's config shape)**.
  - `TURNSTILE_SITE_KEY` (var) and `TURNSTILE_SECRET_KEY` (Wrangler secret).
  - Locally and in tests, use Cloudflare's always-pass test keys, site `1x00000000000000000000AA` and secret `1x0000000000000000000000000000000AA` **(verify against the Turnstile docs)**.
- **CSP:** the site sends no Content-Security-Policy today (checked 2026-12-11), so the spec's "CSP allows Turnstile" line has nothing to change. Adding a CSP is out of scope.
- **Reader text** is never rendered back except as plain text in the re-shown form fields. The site doesn't log it.

## Review Focus

1. **The Turnstile call failing or timing out** must refuse the report with a 400 or 503, never insert it. Covered by Task 2.
2. **An item id from a forged form** (unpublished, other company, non-numeric) must give a 404 and insert nothing. Covered by Tasks 2 and 3.
3. **A failed submission keeps the reader's text** in the form, and the error is announced (`role="alert"`). Covered by Task 3.
4. **Pages without JavaScript** show the item normally, plus the no-JavaScript line in place of the form. Covered by Task 3's Playwright test.
5. **Labels on both sides are identical in form:** a pending proponent argument and a pending board argument get the same label and layout. Covered by Task 1.

---

### Task 1: `review_status`, labels and copy

**Files:**
- Modify: `db/schema.sql` and `db/schema.source` (re-vendor from the backend commit that adds the migration), and `app/server/db/schema.ts` (`pnpm db:types`).
- Modify: `app/server/ballot.ts` (`TEXT_COLUMNS` and the text type gain `review_status`), and `app/lib/ballot.ts` (the label function takes origin and review status).
- Modify: `scripts/e2e-db.sh` and `scripts/db-types.sh`:
  - create `web_report` (`login password 'web_report_local'`);
  - grant it what the backend grants: `usage` on `public`, and `insert (ballot_item_id, part, body, source_url) on reader_reports`.
- Modify: `e2e/fixtures/ballot-seed.sql`:
  - change the body of item 2's pending `board_argument` to `Not yet checked: shown with its status.`;
  - add `(4, 'summary', 2, 'Pending revision hidden behind the approved text.', 'model', 1, 'pending')`.
- Modify copy (spec goal 5): `app/content/milestones.ts:31`, and `app/content/examples.ts:86` and `:366`. The new copy says texts are drafted by AI, published with their status, and checked by a person. It must not promise review before publication.
- Test: `test/ballot.test.ts` (or wherever the label function is tested), `test/ballot.integration.test.ts`, and `e2e/ballot-pages.spec.ts`.

- [ ] **Step 1: Write the failing tests:**
  - **Unit:** the label for (`model`, `pending`), (`model`, `approved`) and (`reviewer`, `approved`) equals the Global Constraints' strings.
  - **Integration (seed):** item 2's `board_argument` is returned with `reviewStatus: "pending"`. Item 4's summary is the approved v1 text, and the "Pending revision hidden…" text appears nowhere.
  - **Playwright:** item 2's page shows `Not yet checked: shown with its status.` under the pending label. Item 4's page shows the "checked by a person" label.
  - **Copy:** a test that `milestones.ts` and `examples.ts` no longer contain "before its summary is public" or "before it's published".
- [ ] **Step 2: Run them.** `pnpm vitest run` with `BALLOT_TEST_DATABASE_URL` on the re-seeded database (`pnpm exec sh scripts/e2e-db.sh`), then `pnpm exec playwright test e2e/ballot-pages.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them.** `pnpm test`, `pnpm typecheck`, `pnpm biome check` and the Playwright suite. Expected: green. The CI schema job must match the pinned backend `schema.sql`.
- [ ] **Step 5: Commit:** `[BR-74] NEW: Show unchecked texts with their status`.

### Task 2: `app/server/reports.ts`

**Files:**
- Create: `app/server/reports.ts`
- Modify: `wrangler.jsonc` (Global Constraints' bindings), `worker-configuration.d.ts` (`pnpm cf-typegen`), and `.dev.vars.example` (`TURNSTILE_SECRET_KEY=` with the test secret).
- Test: `test/reports.test.ts` (unit, with fake `fetch` and limiter), and `test/reports.integration.test.ts` (inserts as `web_report` on the seeded database; skipped without `BALLOT_TEST_DATABASE_URL`, like `ballot.integration`).

**Interfaces:**
- Produces:
  - `export type ReportPart = "summary" | "proponent_argument" | "board_argument" | "facts"`
  - `export type ReportInput = { itemId: number; part: ReportPart; body: string; source: string | null; token: string }`
  - `export function parseReport(form: FormData, itemId: number): { ok: true; value: ReportInput } | { ok: false; errors: Partial<Record<"part" | "body" | "source" | "token", string>> }`
  - `export type ReportOutcome = "sent" | "rate_limited" | "invalid_token" | "not_found" | "busy" | "unavailable"`
  - `export async function submitReport(deps: { readDb: Kysely<DB>; reportDb: Kysely<DB>; limiter: { limit(o: { key: string }): Promise<{ success: boolean }> }; verify: (token: string) => Promise<boolean> }, input: ReportInput, clientKey: string): Promise<ReportOutcome>`
  - `export function turnstileVerifier(secret: string, fetcher?: typeof fetch): (token: string) => Promise<boolean>`. It fails closed on a non-200 response, a network error, or a timeout of 3,000 ms.

- [ ] **Step 1: Write the failing tests:**
  - **`parseReport`:**
    - accepts each of the four parts;
    - rejects a missing part, a 9-character body or a 2,001-character body (counted as code points), `http://x`, a 501-character `https://` link, and a missing token;
    - trims the body, and turns an empty source into `null`.
  - **`submitReport`:**
    - `rate_limited` when the limiter refuses; then verify is never called and nothing is inserted;
    - `invalid_token` when verify returns false;
    - `not_found` for an unpublished item id;
    - `busy` when the insert raises `report limit reached`;
    - `unavailable` for any other database error;
    - `sent` otherwise.
  - **`turnstileVerifier`:** `false` on a 500, on a thrown fetch, on `{"success":false}`, and on a timeout. `true` on `{"success":true}`. The request body has `secret` and `response` and no `remoteip`.
  - **Integration:** `submitReport` with the real seeded databases inserts one row, which the test reads back as the owner. A 21st report on one item returns `busy`.
- [ ] **Step 2: Run them.** `pnpm vitest run test/reports.test.ts test/reports.integration.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them.** Same command, then `pnpm test` and `pnpm typecheck`. Expected: green.
- [ ] **Step 5: Commit:** `[BR-75] NEW: Validate, verify and store reader reports`.

### Task 3: The report form and action on the item page

**Files:**
- Create: `app/components/ReportForm.tsx`
- Modify: `app/routes/item.tsx` (an `action` and the `?reported=1` confirmation), and `app/styles.css`
- Test: `test/item-action.test.ts` (route action, with `submitReport` mocked as the other loader tests mock their server modules), and `e2e/report.spec.ts`

**Interfaces:**
- Consumes: Task 2's `parseReport`, `submitReport` and `turnstileVerifier`, and the bindings.

- [ ] **Step 1: Write the failing tests:**
  - **Action:**
    - a cross-site `Origin` gives 403, and `submitReport` isn't called;
    - invalid fields give 400 with the errors and the reader's values returned;
    - `rate_limited` gives 429;
    - `invalid_token` gives 400;
    - `not_found` gives 404;
    - `busy` gives 503 with the flood copy;
    - `sent` gives 303 to the item URL plus `?reported=1`;
    - every response has `no-store`.
  - **Playwright, with JavaScript and the test keys:** open item 4, use `Report a problem`, choose "Board's argument", type 30 characters, and send. The confirmation copy is shown, and "correction log" links to `/corrections`.
  - **Playwright, with JavaScript disabled** (`javaScriptEnabled: false`): item 4 shows `Reporting needs JavaScript for the anti-spam check.` and no form.
  - **Playwright:** a 5-character body shows the error with `role="alert"`, and the typed text is still there.
- [ ] **Step 2: Run them.** `pnpm vitest run test/item-action.test.ts`, then `pnpm exec playwright test e2e/report.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The form posts to the item route.
  - The form markup is rendered only after hydration, from an effect that loads Turnstile's script (`https://challenges.cloudflare.com/turnstile/v0/api.js`) on that page alone.
  - A `<noscript>` holds the no-JavaScript line.
  - Inputs are labelled, and errors are announced with `role="alert"`.
- [ ] **Step 4: Run them.** `pnpm test`, `pnpm typecheck`, `pnpm biome check`, the full Playwright suite with its axe checks, and `pnpm build`. Expected: all green.
- [ ] **Step 5: Commit:** `[BR-75] NEW: Report a problem from an item page`.

### Task 4: About and terms copy

**Files:**
- Modify: `app/content/about.ts`. Add one plain sentence where the About page explains review and corrections: readers can report a problem from any item page, anonymously, a person reviews each report, and corrections appear in the correction log. Add a note to #7 (terms of service) in the PR body, since no terms page exists yet.
- Test: the existing About tests, extended to assert the sentence.

- [ ] **Step 1: Write the failing assertion.** Run it. Expected: FAIL.
- [ ] **Step 2: Implement it.** Run `pnpm test`. Expected: green.
- [ ] **Step 3: Commit:** `[BR-75] UPDATE: Say how reader reports are used`.

## Before merging (Quinn)

- Set the production Turnstile site key (`TURNSTILE_SITE_KEY` in `wrangler.jsonc` vars) and the `TURNSTILE_SECRET_KEY` Wrangler secret. Create the widget in the org's Cloudflare account, for openboardroom.org and the preview host.
- Confirm `HYPERDRIVE_REPORT`'s id is the infrastructure output.
- The PR includes a **Neutrality review** for the labels, the report copy and the About sentence.
