# Ballot Pages (BR-56) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Company, item, Ballot, Explore and correction-log pages that show the published ballot data, sourced, neutral, and working without JavaScript.

**Architecture:**
- **Pure presentation rules** (`app/lib/ballot.ts`): wording, figures, labels.
- **Database reads** (`app/server/ballot.ts`): Kysely over the published views through `query()`, one function per page.
- **Routes:** each route's loader returns data or "unavailable".
- **Explore:** a server-rendered form with filters in the address, enhanced by a small client component.

**Tech Stack:** React Router v7 on Cloudflare Workers, Kysely with postgres.js over Hyperdrive, TypeScript strict, Biome, Vitest, Playwright with `@axe-core/playwright`, pnpm.

**Spec:** `architecture/docs/specs/2026-12-04-ballot-pages-design.md` (approved 2026-12-04). Issues: OpenBoardroom/architecture#56 and #13. Sibling plan: `backend/docs/plans/2026-12-04-ballot-pages.md`. **Don't start Task 1 until that plan's Step 7 is done:** the backend change is merged and the production view has the new columns.

## Global Constraints

- **Reads:** only the published views, through `query()` and `dbFromEnv()` (`app/server/db/client.ts`). Never a base table.
- **Routes:**
  - `/company/:ticker`
  - `/company/:ticker/:meetingDate/:number` (`meetingDate` as `YYYY-MM-DD`)
  - `/ballot`
  - `/explore`
  - `/corrections`
- **Every page:** its own title, description and canonical link. An unknown ticker, date or number gives the site's 404.
- **When the database is unavailable:** status 503, `Cache-Control: no-store`, the page's heading and the text "This information is unavailable right now. Please try again shortly."
- **Successful data pages:** `Cache-Control: public, max-age=60, s-maxage=300`.
- **Exact copy from the spec:**
  - shareholder texts pending: "The summary and each side's arguments are being reviewed and will appear here. Until then, read both sides in the proxy statement ↗"
  - management texts pending: "The summary is being reviewed and will appear here. Until then, read the item in the proxy statement ↗"
  - text origin notes: `model` → "Drafted with AI from the proxy and checked by a person"; `reviewer` → "Written by a reviewer"
  - no stated outcome: "The company's report gives the counts but doesn't state the outcome."
  - `not_presented`: "Not presented at the meeting"
  - pending change: "A correction to this item is under review."
  - Explore with no match: "Nothing matches '<text>'"
  - Ballot with no meetings: "No meetings are scheduled yet."
  - proposer, representative only: "submitted by <representative> on behalf of an unnamed client"
  - proposer, nobody named: "submitted by a shareholder the company did not name"
  - share-for label: "of votes for or against were for"
  - Explore labels: "Proxy filed <Mon D>", "Results filed <Mon D>", "Results amended <Mon D>"
- **No computed verdict:** the outcome shown is always `published_vote_results.outcome`. The pipeline's computed outcome is never shown.
- **Without JavaScript:** every page and Explore filter works (Playwright runs with JavaScript on and off).
- **Styles:** reuse the existing palette and the About examples' `.panel` / `.layer` boxes and `VoteBar`.
- **Neutrality:** the same layout for every proponent. Every PR that changes page text includes a Neutrality review.
- **Commits:** `[BR-56] TYPE: message` on `task/BR-56`.

## Review Focus

1. **A ticker with a dot or dash** (`BRK-B`): routes, links and Explore tags all work, and matching ignores case ("brk-b"). Test in Task 3 (Vitest) and Task 5 (Playwright).
2. **A director election with 12 nominees, some without a stated outcome:** each row reads correctly, and the item page fits a 360-pixel phone. Test in Task 4.
3. **Explore address tampering:** `?company=NOPE&form=bogus&sort=weird` drops unknown values, shows no error, and lists by default order. Test in Task 6.
4. **A correction whose `before` or `after` is a list or null:** shown as comma-joined text or "(none)", never as raw JSON. Test in Task 2.
5. **A slow database:** pages answer "unavailable" within the 3-second `query()` limit, and nothing is cached. Test in Task 3.

---

### Task 1: Schema, test data, and a database for end-to-end tests

**Files:**
- Modify:
  - `db/schema.sql`, `db/schema.source` (the backend's merged commit)
  - `app/server/db/schema.ts` (regenerated, `pnpm db:types`)
  - `.github/workflows/ci.yml`
- Create: `e2e/fixtures/ballot-seed.sql`, `scripts/e2e-db.sh`
- Test: `test/schema.test.ts`

- [ ] **Step 1: Write the failing test:** `generated types include the meeting filing dates`. The `PublishedMeetings` interface in `schema.ts` text has `proxy_filed_at`, `results_filed_at` and `results_amended`.
- [ ] **Step 2: Run** `pnpm vitest run test/schema.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Copy `backend/db/schema.sql` at the merged commit, and write that commit's SHA to `db/schema.source`. Then run `pnpm db:types`.
- [ ] **Step 4: Write the seed:** `e2e/fixtures/ballot-seed.sql`, inserting into base tables as the owner, with public facts copied from the 2026 filings. It covers:
  - **Costco 2026-01-15:** items 1–4. Item 4 is a shareholder proposal with all three texts (`model`), a `failed` result, and the 8-K.
  - **Apple 2026-02-24:** item 5 with no texts, and item 1 as a director election with 3 nominees, one with a null outcome.
  - **A management item** with a `reviewer` summary.
  - **A withdrawn item**, and one with a pending change.
  - **A `not_presented` result.**
  - **Two corrections:** one `lead_filer` (`null` → a name), and one `nominees` (a list), with reasons naming an accession number.
  - **`BRK-B`,** with one meeting.
  - **Upcoming meetings:** one meeting dated far in the future (2099-06-01) for Ballot, with two items and no results.
  - **Say-on-frequency:** one item with `votes_one_year`, `votes_two_years`, `votes_three_years` and outcome `one_year`.
  - **Results filings:** one meeting with an 8-K then an 8-K/A, and one whose only results filing is an 8-K/A.
- [ ] **Step 5:** Write `scripts/e2e-db.sh`. Against `$DATABASE_URL` (default: a `postgres:17.12` container on 127.0.0.1:5432), it:
  1. creates database `openboardroom`
  2. creates roles `pipeline_rw`, `backup_ro`, and `web_ro` with password `web_ro_local`, matching `wrangler.jsonc`'s `localConnectionString`
  3. loads `db/schema.sql`, then the seed
- [ ] **Step 6:** In `ci.yml`'s `check` job, add a `postgres:17.12` service on port 5432 and run `scripts/e2e-db.sh` before `pnpm e2e`.
- [ ] **Step 7: Run** `pnpm test && pnpm check`, and `scripts/e2e-db.sh && pnpm e2e` locally. Expected: PASS. Existing pages don't use the database.
- [ ] **Step 8: Commit** `[BR-56] UPDATE: vendor the meeting filing dates and seed a database for end-to-end tests`.

### Task 2: Presentation rules

**Files:**
- Create:
  - `app/lib/ballot.ts`
  - `app/content/correction-fields.ts`
  - `app/content/company-names.ts` (only if needed; see below)
- Test: `test/ballot.test.ts`

**Interfaces:**
- **Produces** (all pure, in `app/lib/ballot.ts` unless noted):
  - `proposerLine(i: { type: string; lead_filer: string | null; representative: string | null; co_filers: string[] | null }): string | null`: null for management items.
  - `shareFor(r: { votes_for: number | null; votes_against: number | null }): number | null`: percent, 1 decimal place; null when both are 0 or null.
  - `resultLine(r: VoteResult): { outcome: string | null; note: string | null }`, where `VoteResult` uses the generated `PublishedVoteResults` row with numbers. `outcome` is the label of the stated outcome ("Passed", "Failed", "Elected", "Not presented at the meeting", "Every year"…); `note` is the no-stated-outcome sentence.
  - `discussionFor(type: string, texts: ItemText[]): { summary: Text | null; proponent: Text | null; board: Text | null; pendingNote: string | null }`, with `type Text = { body: string; originNote: string }`. Management items never return arguments, and a text with an empty body counts as missing.
  - `fieldLabel(field: string): string`, from `CORRECTION_FIELDS` in `app/content/correction-fields.ts`. An unmapped field shows its name with underscores as spaces.
  - `formatCorrectionValue(v: unknown): string`: strings as written, arrays joined with ", ", null or empty as "(none)".
  - `accessionLinks(reason: string, cik: string): { text: string; href?: string }[]`: links `\d{10}-\d{2}-\d{6}` to `https://www.sec.gov/Archives/edgar/data/<cik without leading zeros>/<accession without dashes>/`.
  - `displayName(companyName: string, ticker: string): string`: removes EDGAR suffixes (`/NEW`, `/DE/`, `CORP`, `INC`, …) and title-cases, with overrides from `app/content/company-names.ts` taking precedence.
  - `filingLabel(m: { proxy_filed_at: Date | null; results_filed_at: Date | null; results_amended: boolean | null }, forms: ("proxy" | "results")[]): { text: string; at: Date } | null`
- [ ] **Step 1: Write the failing tests:**
  - **`proposerLine`:** lead filer and co-filers; representative only; nobody named; management → null.
  - **`shareFor`:** Costco item 4's counts → 1.4; zero votes → null.
  - **`resultLine`:**
    - each of `passed`, `failed`, `elected`, `not_presented`, `one_year`
    - `null` → note equals the spec's sentence
  - **`discussionFor`:**
    - shareholder with all texts
    - shareholder with none → the shareholder pending note
    - management with empty-bodied arguments → summary only
    - management with none → the management pending note
    - a `reviewer` summary → "Written by a reviewer"
  - **`fieldLabel`:** every field in today's data (`vote_standard_text`, `status`, `representative`, `lead_filer`, `nominees`, `summary`, `vote_base`) has a mapped label; an unknown field → spaces.
  - **`formatCorrectionValue`** (Review Focus 4): a string, a list, null, an empty list, and the JSON string `"active"` → "active".
  - **`accessionLinks`:** "supplement 0001104659-26-055646" with CIK "0000753308" → `…/data/753308/000110465926055646/`.
  - **`displayName`:** "COSTCO WHOLESALE CORP /NEW" → "Costco Wholesale"; "APPLE INC." → "Apple".
  - **`filingLabel`:**
    - latest of the two dates → "Results filed Dec 10"
    - amended → "Results amended Dec 12"
    - forms `["proxy"]` → proxy only
    - forms `["results"]` with no results → null
- [ ] **Step 2: Run** `pnpm vitest run test/ballot.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Check `displayName` against all 100 names in the local database (`select distinct company_name, ticker from published_meetings`). Put any name the rule gets wrong in `company-names.ts`, and list it in the PR.
- [ ] **Step 4: Run** `pnpm vitest run test/ballot.test.ts && pnpm check`. Expected: PASS.
- [ ] **Step 5: Commit** `[BR-56] NEW: add the wording rules for ballot pages`.

### Task 3: Database reads

**Files:**
- Create: `app/server/ballot.ts`
- Test:
  - `test/ballot-server.test.ts` (unit, with an injected `query`)
  - `test/ballot.integration.test.ts` (runs when `TEST_DATABASE_URL` is set, against the seed)

**Interfaces:**
- **Consumes:** `query`, `dbFromEnv`, `DbResult` (`app/server/db/client.ts`).
- **Produces:** each returns `Promise<DbResult<T>>`, with `null` for "not found":
  - `loadCompany(db, ticker): CompanyPage | null`: the company, and its meetings newest first, each with items, results and correction counts
  - `loadItem(db, ticker, meetingDate, number): ItemPage | null`: the item, meeting, texts, results (nominees in `nominee_position` order) and its corrections
  - `loadBallot(db, today: string): BallotRow[]`: meetings with `meeting_date >= today`, soonest first, with item counts
  - `loadExplore(db, f: ExploreFilters): { rows: ExploreRow[]; companies: { ticker: string; name: string }[] }`
  - `loadCorrections(db): CorrectionRow[]`: newest first
  - **Types:**
    - `ExploreFilters = { companies: string[]; forms: ("proxy" | "results")[]; sort: "latest" | "az" }`
    - `ExploreRow = { ticker; name; label: { text; at } | null; meetingDate; itemCount }`
- **Order:** Explore's order is computed in SQL: `greatest(...)` over the chosen forms' columns, descending, nulls excluded when only `results` is chosen.
- **`today`:** comes from the caller, in America/New_York [Claude's call, recorded here: US markets' date], as `YYYY-MM-DD`.
- [ ] **Step 1: Write the failing tests:**
  - **Unit:** each loader returns `{ ok: false, reason: "unavailable" }` when the injected `query` does. A `run` that never resolves yields unavailable within 3 seconds (Review Focus 5).
  - **Integration, as `web_ro` against the seed:**
    - `loadCompany("BRK-B")` finds it, and `loadCompany("brk-b")` too (Review Focus 1)
    - `loadItem` returns Costco item 4 with three texts and one result
    - `loadBallot("2026-12-04")` returns the 2099 meeting
    - `loadExplore` orders by the latest filing; `forms: ["results"]` leaves out companies without results; `companies: ["AAPL"]` returns one row
    - `loadCorrections` is newest first
- [ ] **Step 2: Run** `pnpm vitest run test/ballot-server.test.ts` and, with the seed DB up, `TEST_DATABASE_URL=postgres://web_ro:web_ro_local@127.0.0.1:5432/openboardroom pnpm vitest run test/ballot.integration.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Each page is one or two queries; no query per row.
- [ ] **Step 4: Run** both test commands and `pnpm check`. Expected: PASS. Add `TEST_DATABASE_URL` for the seed DB to the CI `check` job, next to the `e2e` step.
- [ ] **Step 5: Commit** `[BR-56] NEW: read company, item, ballot, explore and correction data`.

### Task 4: Item and company pages

**Files:**
- Create:
  - `app/routes/company.tsx`, `app/routes/item.tsx`
  - `app/components/ItemFacts.tsx`, `app/components/ItemDiscussion.tsx`, `app/components/ResultBlock.tsx`, `app/components/Unavailable.tsx`
- Modify:
  - `app/routes.ts`
  - `app/styles.css` (only within existing styles)
- Test: `e2e/ballot-pages.spec.ts`

**Interfaces:**
- **Consumes:** Task 2's rules and Task 3's `loadCompany` and `loadItem`.
- **Produces:** `Unavailable({ heading }: { heading: string })` and a loader helper `pageHeaders(ok: boolean): HeadersInit` (in `app/server/ballot.ts`), giving the Global Constraints' cache headers. Tasks 5 and 6 reuse both.

- [ ] **Step 1: Write the failing Playwright tests.** Each runs twice, with `javaScriptEnabled: true` and `false`.
  - **`/company/COST/2026-01-15/4`:**
    - the facts box contains the request, the proposer, the board recommendation and the vote standard, each with a proxy link
    - "1.4% of votes for or against were for"
    - the 8-K link
    - the discussion box below the facts, with "The proponent argues" and "The board argues"
  - **`/company/AAPL/2026-02-24/5`:** the shareholder pending note, linking to the proxy.
  - **The management item:** summary only, with "Written by a reviewer".
  - **The director election:**
    - one row per nominee
    - the null-outcome nominee shows the no-outcome sentence
    - at 360×800, `scrollWidth <= 360` (Review Focus 2)
  - **The corrected item:** shows "Corrected <date>" linking to `/corrections#<id>`, and lists its own corrections in the log's form.
  - **The say-on-frequency item:** the counts for 1, 2 and 3 years, and "Every year".
  - **The 2099 meeting's item:** "Vote on June 1, 2099" and no result line. Its company page row reads "Vote on Jun 1".
  - **The pending-change item:** shows the pending sentence.
  - **The withdrawn item:** "Withdrawn", in the company page row and on the item page.
  - **`/company/AAPL`:** the meeting header has proxy and 8-K links, and the rows read "Passed · 98.3% for"-style.
  - **`/company/BRK-B`:** renders.
  - **`/company/NOPE` and `/company/COST/2026-01-15/99`:** 404.
  - **Database stopped:** the item page returns 503 with the unavailable text and `cache-control: no-store`.
  - **axe:** passes on both pages at 360 and 1280 pixels.
- [ ] **Step 2: Run** `scripts/e2e-db.sh && pnpm e2e -- e2e/ballot-pages.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement:**
  - the routes, with meta (title "<Title> · <Company> · OpenBoardroom") and canonical links
  - the facts in a `.panel` labelled "The facts · from the company's filings"
  - the discussion in a `.panel alt` labelled "State of discussion · each side's case, in its own terms"
  - the result bar via `VoteBar`
- [ ] **Step 4: Run** `pnpm test && pnpm check && pnpm e2e`. Expected: PASS. Look at both pages at 360 and 1280 pixels, and note what you saw in the PR.
- [ ] **Step 5: Commit** `[BR-56] NEW: add company and ballot-item pages`.

### Task 5: Ballot, the correction log, and the footer

**Files:**
- Modify:
  - `app/routes/ballot.tsx` (replaces the in-development page)
  - `app/root.tsx`
  - `app/routes.ts`
- Create:
  - `app/routes/corrections.tsx`
  - `app/components/SiteFooter.tsx`
- Test: `e2e/ballot-pages.spec.ts`

- [ ] **Step 1: Write the failing Playwright tests** (JavaScript on and off):
  - **`/ballot`:**
    - lists the 2099 meeting with its company link and item count
    - shows the March-and-April line linking to `/explore`
    - with no upcoming meetings, it shows "No meetings are scheduled yet." (use a second seed state, or check the component in Vitest with an empty list)
  - **`/corrections`:**
    - newest first
    - field labels, not column names
    - the list value comma-joined, and null as "(none)"
    - the accession linked to EDGAR
    - each entry with an `id` anchor and a link to its item
  - **The footer:** every page has a "Corrections" link in the footer.
  - **axe:** passes on both pages.
- [ ] **Step 2: Run** `pnpm e2e -- e2e/ballot-pages.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** The existing e2e test that expects Ballot's in-development text changes to the new content.
- [ ] **Step 4: Run** `pnpm test && pnpm check && pnpm e2e`. Expected: PASS.
- [ ] **Step 5: Commit** `[BR-56] NEW: list upcoming meetings and publish the correction log`.

### Task 6: Explore without JavaScript

**Files:**
- Modify: `app/routes/explore.tsx` (replaces the in-development page)
- Create:
  - `app/lib/explore.ts`
  - `app/components/ExploreFilters.tsx`
- Test:
  - `test/explore.test.ts`
  - `e2e/explore.spec.ts`

**Interfaces:**
- **Produces** (`app/lib/explore.ts`):
  - `parseExplore(url: URL): ExploreFilters`: repeated `company` (upper-cased, deduplicated), `form` in `proxy|results` (aliases `def 14a`, `8-k`, case-insensitive), `sort` in `latest|az` (default `latest`). Unknown values are dropped (Review Focus 3).
  - `exploreHref(f: ExploreFilters): string`
  - `matchQuery(q: string, companies: { ticker: string; name: string }[]): { kind: "company"; ticker: string } | { kind: "form"; form: "proxy" | "results" } | null`. Order of matching:
    1. a filing-type alias
    2. an exact ticker
    3. a ticker prefix
    4. a name prefix
    5. a name substring

    Ties go to the shorter ticker. "MSF" → MSFT, "8-K" → results.
- **Consumes:** Task 3's `loadExplore`, and Task 4's `Unavailable` and `pageHeaders`.
- [ ] **Step 1: Write the failing tests:**
  - **Vitest:**
    - `parseExplore` round-trips with `exploreHref`, and tampering drops values
    - `matchQuery` cases: "MSF", "msft", "8-K", "proxy", "def 14a", "brk", "apple", "zzz" → null
  - **Playwright, without JavaScript:**
    - submitting "MSF" in the Explore box adds an "MSFT" tag and the address has `company=MSFT`
    - submitting "8-K" adds a "Results" tag with the filing-type class
    - both tags show and the list narrows
    - a tag's ✕ link removes it
    - "zzz" shows "Nothing matches 'zzz'" and keeps the tags
    - "A–Z" reorders
    - the top bar's search for "apple" lands on Explore with an AAPL tag
    - each row's label reads "Proxy filed …", "Results filed …" or "Results amended …"
    - the amended seed meeting reads "Results amended", and the 8-K/A-only one reads "Results filed"
    - `?company=NOPE&form=bogus&sort=weird` lists everything, by latest filing
  - **axe:** passes.
- [ ] **Step 2: Run** `pnpm vitest run test/explore.test.ts` and `pnpm e2e -- e2e/explore.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** A request with `q` matches it and redirects (302) to `exploreHref` with the tag added. If nothing matches, it renders the message with the current filters (status 200). Company and filing-type tags use distinct classes (`tag-company`, `tag-form`) with distinct colours from the existing palette.
- [ ] **Step 4: Run** `pnpm test && pnpm check && pnpm e2e`. Expected: PASS.
- [ ] **Step 5: Commit** `[BR-56] NEW: list companies on Explore with filters that work without JavaScript`.

### Task 7: Explore with JavaScript

**Files:**
- Modify: `app/components/ExploreFilters.tsx`
- Test: `e2e/explore.spec.ts`

**Interfaces:**
- **Consumes:** `matchQuery`, `exploreHref` (Task 6), and the loader's `companies` list.

- [ ] **Step 1: Write the failing Playwright tests,** with JavaScript on:
  - typing "MSF" shows a suggestion list (`role="listbox"`) whose first option is highlighted and reads MSFT
  - Enter adds the tag without a full page load (assert with a `window` marker set before typing that survives)
  - the address updates to `company=MSFT`
  - arrow keys move the highlight
  - Escape closes the list
  - each tag's remove control is a button named "Remove filter MSFT"
  - axe passes with the list open
- [ ] **Step 2: Run** `pnpm e2e -- e2e/explore.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Follow the ARIA combobox pattern: an input with `role="combobox"`, `aria-expanded` and `aria-activedescendant`. Navigate with React Router's `useNavigate`/`useSearchParams` to `exploreHref`, so the loader refreshes the list without a full reload. Without JavaScript, the Task 6 form is unchanged.
- [ ] **Step 4: Run** `pnpm test && pnpm check && pnpm e2e`. Expected: PASS, including every Task 6 test without JavaScript.
- [ ] **Step 5: Commit** `[BR-56] NEW: suggest companies and filing types as you type on Explore`.

The PR includes a **Neutrality review** covering every new line of page text, a list of any `company-names.ts` overrides, and the views at 360 and 1280 pixels.
