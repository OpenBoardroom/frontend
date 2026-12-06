# Title Search (BR-62) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Search text becomes a company or filing-type tag only on an exact match; any other text lists the published ballot items whose title contains it.

**Architecture:**
- `app/lib/explore.ts` replaces `matchQuery`'s partial matching with `exactMatch`, and gains `likePattern`.
- `app/server/ballot.ts` gains `loadTitleSearch`: one capped `ilike` query on `published_ballot_items`.
- The Explore loader redirects on an exact match and otherwise renders title results.
- The combobox in `ExploreFilters` stops pre-highlighting and gains a final "Search proposal titles" option.

**Tech Stack:** React Router v7 on Cloudflare Workers, Kysely over Hyperdrive (`web_ro`), TypeScript strict, Biome, Vitest, Playwright with axe, pnpm.

**Spec:** `architecture/docs/specs/2026-12-05-title-search-design.md` (approved 2026-12-05). Issue: OpenBoardroom/architecture#62.

## Global Constraints

- **Exact match:** after `trim()`, lower-casing and collapsing whitespace runs to one space, the text equals a ticker, a company's displayed name (the `name` in Explore's `companies` list), or a `FORM_ALIASES` key. Nothing else adds a tag on submit.
- **Copy, verbatim** (`<text>` is the trimmed query, rendered as JSX text inside `<bdi>`):
  - Heading: `Proposal titles containing '<text>'`
  - Empty: `No proposal titles contain '<text>'`
  - Over the cap: `Showing the first 50. Add a company to narrow the list.`
  - Too short: `Type at least 2 characters to search proposal titles.`
  - Dropdown's last option: `Search proposal titles for '<text>'`
- **Result line:** `{companyName} · {formatDate(meetingDate, "long")} · Proposal {number}`, then the title as a link to `/company/{ticker}/{meetingDate}/{number}`.
- **Order:** `meeting_date desc`, then ticker ascending, then the existing `ITEM_ORDER` (numeric item order). No other ranking.
- **Limits:** at most 50 results (query `limit 51` to know whether there are more). Minimum 2 characters after trimming. The existing 200-character cap (`searchQuery`) stays.
- **SQL:** the text is a bound parameter, with `\`, `%` and `_` escaped, and the query uses `ilike ... escape '\'`. Reads go through `published_ballot_items` only. Pages with `q` stay `no-store`.
- **Company tags** narrow the title results (known tickers only). Filing-type tags don't.
- The PR needs a "Neutrality review" section.

## Review Focus

1. **Wildcards searched literally:** `q=50%` or `q=__` must not match every title. Task 2 tests `"__"` against the seed and expects no results.
2. **An exact name with odd spacing or case,** e.g. `"  costco   WHOLESALE "`, still adds the Costco tag. Task 1 tests it.
3. **An unknown company tag alongside `q`:** it's dropped, as today, and doesn't empty the title results. Task 2 tests `?company=NOPE&q=costs` and expects both seeded items.
4. **Item numbers order numerically** within a meeting ("10" after "9"). Task 2 orders by `ITEM_ORDER`, and the integration test checks the order across two meetings.
5. **The header search on another page** (a plain form) gives title results for non-exact text. Task 2's e2e submits "Costs" from the top bar.

---

### Task 1: `exactMatch` and `likePattern`

**Files:** Modify `app/lib/explore.ts` (replace `matchQuery`, keep `suggestQuery` as is). Test: `test/explore.test.ts`.

**Interfaces:**
- Produces:
  - `export function exactMatch(q: string, companies: Company[]): QueryMatch | null`
  - `export function likePattern(text: string): string`, which returns `%<escaped>%`.
- Removes `matchQuery`. Its only caller, `app/routes/explore.tsx`, switches in Task 2; until then, import `exactMatch` there with the same call shape so the build stays green.

- [ ] **Step 1: Write the failing tests.** Replace `describe("matchQuery")` with `describe("exactMatch")`, using the existing `COMPANIES` fixture:
  - `exactMatch("msft")` gives the MSFT company match; `exactMatch("  Microsoft  ")` gives MSFT; `exactMatch("costco   wholesale")` gives COST, if `COMPANIES` has it (add it to the fixture if not).
  - `"8-K"`, `"DEF 14A"` and `"proxy"` give their form match.
  - Two companies with the same name tie the same way as today (`byTicker`), so `"berkshire hathaway"` gives BRK-A.
  - `"MSF"`, `"App"`, `"energy"`, `"pay"`, `""` and `"   "` give `null`.
  - In `describe("suggestQuery")`, replace `"always starts with what matchQuery would add"` with `"still suggests from partial text"`: `suggestQuery("App", COMPANIES)[0]` is Apple.
  - `describe("likePattern")`:
    - `likePattern("clima")` is `"%clima%"`;
    - `likePattern("50%_a\\b")` is `"%50\\%\\_a\\\\b%"`.
- [ ] **Step 2:** `pnpm vitest run test/explore.test.ts` → FAIL (`exactMatch` not exported).
- [ ] **Step 3:** Implement both functions, normalizing the text with one shared helper, and update the import in `explore.tsx`.
- [ ] **Step 4:** `pnpm vitest run test/explore.test.ts && pnpm check` → PASS.
- [ ] **Step 5:** Commit: `[BR-62] UPDATE: Turn search text into a tag only on an exact match`.

### Task 2: Title results on Explore

**Files:**
- Modify: `app/server/ballot.ts` (add `loadTitleSearch`, `TitleHit`), `app/routes/explore.tsx` (loader and page)
- Test: `test/ballot.integration.test.ts`, `test/ballot-server.test.ts` (the existing DB-unavailable table, if it lists loaders), `e2e/explore.spec.ts`

**Interfaces:**
- Consumes: `exactMatch`, `likePattern` (Task 1).
- Produces:
  - `export type TitleHit = { ticker: string; companyName: string; meetingDate: string; number: string; title: string }`
  - `export function loadTitleSearch(db: Kysely<DB>, text: string, tickers: string[]): Promise<DbResult<{ rows: TitleHit[]; more: boolean }>>`. An empty `tickers` means all companies. `companyName` goes through `displayName`.
  - The loader's data gains `search: { text: string; tooShort: boolean; rows: TitleHit[]; more: boolean } | null`, which replaces `noMatch`.

- [ ] **Step 1: Write the failing integration test** (run against the seed with `BALLOT_TEST_DATABASE_URL`):
  - `loadTitleSearch(db, "costs", [])` returns Apple item 5 (2026-02-24) and Costco item 4 (2026-01-15), in that order, with `more` false.
  - `loadTitleSearch(db, "COSTS", ["COST"])` returns only Costco 4.
  - `loadTitleSearch(db, "__", [])` returns none.
  - `loadTitleSearch(db, "clima", [])` returns Costco 4, with `companyName` "Costco Wholesale" and `meetingDate` "2026-01-15".
- [ ] **Step 2:** `sh scripts/e2e-db.sh`, then `BALLOT_TEST_DATABASE_URL=postgres://web_ro:web_ro_local@127.0.0.1:5432/openboardroom pnpm vitest run test/ballot.integration.test.ts` → FAIL.
- [ ] **Step 3: Implement `loadTitleSearch`** with `sql` or the Kysely builder, per Global Constraints (`limit 51`; `more` = got 51; return 50).
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5: Wire the loader and page.**
  - When `q` is set and `exactMatch` returns a match, redirect as today.
  - Otherwise `search = { text: q.trim(), tooShort: q.trim().length < 2, … }`. Call `loadTitleSearch` only when it isn't too short, and run it in parallel with `loadExplore`, after parsing the known tickers. If it fails, the page is the 503 `Unavailable`, as today.
  - Render the section under the filters as `<section aria-labelledby>`:
    - an `h2` with the heading copy;
    - a `ul.explore-list` of result lines;
    - the empty, over-cap or too-short line, as `role="status"`.
  - The company list below stays.
- [ ] **Step 6: Update `e2e/explore.spec.ts`** (with JavaScript both on and off, where the file already loops).
  - **Replace:**
    - "submitting a ticker prefix adds a company tag" becomes "submitting an exact ticker adds a company tag" (`aapl`);
    - every `Nothing matches 'x'` becomes `No proposal titles contain 'x'`;
    - the cache test's redirect query becomes `q=AAPL&junk=1`.
  - **Add:**
    - "Clima" lists "Report on Financial Risks and Costs of Climate Commitments", linking to `/company/COST/2026-01-15/4`, under the heading `Proposal titles containing 'Clima'`;
    - "Costs" lists both items, Apple first;
    - with the COST tag on, "Costs" lists only Costco;
    - `?company=NOPE&q=costs` lists both;
    - `q=a` shows the too-short line;
    - the top bar's search for "Costs" lands on title results;
    - `q=__` shows the empty line.
  - The axe test's `/explore?q=zzz` stays and must pass.
- [ ] **Step 7:** `pnpm check && pnpm test && pnpm e2e` → all pass. The JavaScript-on combobox tests that relied on pre-highlighting may fail until Task 3. If so, note them and commit Tasks 2 and 3 together.
- [ ] **Step 8:** Commit: `[BR-62] NEW: List proposals whose title contains the search text`.

### Task 3: The combobox chooses only what the reader highlights

**Files:** Modify `app/components/ExploreFilters.tsx`. Test: `e2e/explore.spec.ts` (the JavaScript-only combobox block, from about line 259).

**Interfaces:**
- Consumes: none new.
- Behavior:
  - `active` starts at `-1` (nothing highlighted) and resets to `-1` whenever the text changes.
  - The options are the suggestions plus a final option, **Search proposal titles for '<text>'**, whenever the trimmed text isn't empty.
  - Arrow keys move through all options, wrapping, from `-1`: Down goes to the first option, Up to the last.
  - Enter on a highlighted suggestion adds it (as today). Enter on the final option, or with nothing highlighted, lets the form submit normally.
  - Clicking the final option submits the form (`form.requestSubmit()`).
  - `aria-activedescendant` is absent while `active === -1`.

- [ ] **Step 1: Update the failing e2e tests.**
  - "typing shows a listbox with the first option highlighted" becomes "typing shows a listbox with nothing highlighted": no option has `aria-selected="true"`, and the last option's text is `Search proposal titles for 'AAP'`.
  - "Enter adds the tag in place" does ArrowDown and then Enter on "AAP", and expects the AAPL tag.
  - Add "Enter without arrowing searches titles": fill "App", press Enter, and expect the URL to contain `q=App` and the heading `Proposal titles containing 'App'`.
  - Add "the last option searches titles": fill "Costs", press ArrowUp and then Enter, and expect title results.
  - "a filing-type alias is suggested and added" ("8-K" + Enter) still ends with the Results tag, now through the server's exact match. Keep its assertions.
- [ ] **Step 2:** `pnpm e2e -g "JavaScript"` → the new and changed combobox tests FAIL.
- [ ] **Step 3:** Implement the behavior above in `ExploreFilters.tsx`.
- [ ] **Step 4:** `pnpm check && pnpm test && pnpm e2e` → all pass, including axe.
- [ ] **Step 5:** Commit: `[BR-62] UPDATE: Add only a highlighted suggestion; end the list with a title search`.
