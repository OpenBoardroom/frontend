# Keyword and Status Tags (BR-66) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keyword and status tags join the company and filing-type tags on Explore, and every tag bounds the proposals listed; filing types are suggested from partial text.

**Architecture:**
- `app/lib/explore.ts` owns the filter state: parsing, the address, exact matching and suggestions.
- `app/lib/ballot.ts` gains `itemStatus`, the one statement of the status rules.
- `app/server/ballot.ts` replaces `loadTitleSearch` with `loadItems(db, filters, today)`, whose SQL is tested against `itemStatus` for every seeded item.
- `app/routes/explore.tsx` and `ExploreFilters` render the tags, the proposal list and the new label.

**Tech Stack:** React Router v7 on Cloudflare Workers, Kysely over Hyperdrive (`web_ro`), TypeScript strict, Biome, Vitest, Playwright with axe, pnpm.

**Spec:** `architecture/docs/specs/2026-12-06-keyword-and-status-tags-design.md` (approved 2026-12-06). Issue: OpenBoardroom/architecture#66 (also closes #63).

## Global Constraints

- **The address:** repeated `company=`, `form=`, `status=` and `keyword=`, plus `sort=az`, written by `exploreHref` in that order.
- **Statuses:** `withdrawn | active | pending | closed`. Display names: Withdrawn, Active, Pending, Closed.
- **Keywords:** trimmed, with spaces collapsed; at least 2 code points; capped at 200 characters; deduplicated ignoring case; at most 5.
- **Filing-type aliases:**
  - proxy: `proxy`, `proxy statement`, `def 14a`, `def14a`
  - results: `results`, `vote results`, `8-k`, `8-k/a`
- **Exact-match precedence:** filing type → status → ticker → displayed name. Other text of 2+ characters redirects with a keyword added; shorter text shows "Type at least 2 characters to search proposal titles."
- **Suggestions:** at most 8, in this order: filing types by alias prefix, statuses by name prefix, then companies as today. The final option stays "Search proposal titles for '<text>'".
- **Proposal list** (any keyword or status tag):
  - heading **Proposals**;
  - when empty: "No proposals match these filters.";
  - cap 50, with "Showing the first 50. Add a company to narrow the list.";
  - order: meeting date descending, ticker, `ITEM_ORDER`, id;
  - sort links hidden.
- **Bounds:**
  - companies: any;
  - Results alone: a published result exists; Proxy alone, or both: no bound;
  - statuses: any;
  - keywords: all, using `ilike` with `likePattern` and `escape '\'`.
- **Status rules** (`today` is `newYorkToday()`):

  | Status | Rule |
  |---|---|
  | withdrawn | status is withdrawn |
  | active | not withdrawn, date ≥ today |
  | pending | not withdrawn, date < today, no published result |
  | closed | not withdrawn, a published result exists |

- **Tags:**
  - keyword: `“word”`, class `tag-keyword`;
  - status: its name, class `tag-status`;
  - remove labels: `Remove filter <word or name>`.
- **Label:** `SEARCH_LABEL` = "Search companies, proposal titles, statuses, or filing types". Placeholder: the same text plus "…".
- **Caching:** pages without `q` are `public, max-age=60, s-maxage=300`. Redirects and the too-short page are `no-store`.

## Review Focus

1. **Statuses and cards drift apart.** Task 2's integration test checks, for every seeded item, that `loadItems` with each status equals `itemStatus` computed from `loadItem`.
2. **Hostile `keyword=` values** (200+ characters, `%`, `<img>`, six of them) are capped, deduplicated, limited to 5, escaped in SQL, and rendered as text. Task 1 unit-tests the parsing; Task 3's e2e test checks the hostile one.
3. **Adding a tag while keyword or status tags exist keeps them**, with JavaScript on and off. Task 3's e2e test adds a company to `?keyword=report&status=closed`.
4. **Partial filing-type text** ("pro", "8-k/", "vote r") is suggested, and "DEF14A" is an exact match. Task 1 unit-tests this.
5. **Midnight boundary:** a meeting on `today` counts as Active, not Pending. Task 1 tests `itemStatus` with `meetingDate === today`.

---

### Task 1: Filter state, matching, suggestions, and `itemStatus`

**Files:**
- Modify: `app/lib/explore.ts`, `app/server/ballot.ts` (only the `ExploreFilters` type), `app/lib/ballot.ts` (add `itemStatus`)
- Test: `test/explore.test.ts`, `test/ballot.test.ts`

**Interfaces:**
- Produces:
  - `ExploreFilters = { companies: string[]; forms: Form[]; statuses: Status[]; keywords: string[]; sort: "latest" | "az" }`
  - `export type Status = "withdrawn" | "active" | "pending" | "closed"` (exported from `app/lib/explore.ts`)
  - `export const STATUS_NAME: Record<Status, string>`
  - `QueryMatch` and `Suggestion` gain `{ kind: "status"; status: Status }`. `addMatch` handles `status`.
  - `export function addKeyword(f: ExploreFilters, text: string): ExploreFilters`, which applies the keyword rules and returns `f` unchanged when the keyword is rejected or already present.
  - `export function itemStatus(status: string, hasResult: boolean, meetingDate: string, today: string): Status` (in `app/lib/ballot.ts`).
- Every existing construction of `ExploreFilters` (tests, `explore.tsx`) gains `statuses: [], keywords: []`.

- [ ] **Step 1: Write the failing tests.**
  - **parseExplore:**
    - `?status=pending&status=bogus&status=PENDING` gives `["pending"]`;
    - `?keyword=%20Climate%20%20risk&keyword=climate%20RISK&keyword=a` gives `["Climate risk"]`;
    - seven distinct keywords give the first 5;
    - a 300-character keyword is cut to 200.
  - **Round trip:** `exploreHref` gives `"/explore?company=MSFT&form=results&status=closed&keyword=climate&sort=az"` for that state, and it round-trips.
  - **exactMatch** gives status matches for `"Pending"` and `" closed "`, and form matches for `"def14a"`, `"proxy statement"`, `"vote results"` and `"8-K/A"`. A company named "Active" would lose to the status; test with a fixture company `{ ticker: "ACTV", name: "Active" }`.
  - **suggestQuery:**
    - `"pro"` starts with Proxy;
    - `"8-k/"` gives Results;
    - `"vote r"` gives Results;
    - `"pe"` includes Pending before companies;
    - `"p"` lists Proxy, then Pending, then companies.
  - **addKeyword:** rejects `"a"`, deduplicates `"Climate"` against `"climate"`, and stops at 5.
  - **itemStatus**, in `test/ballot.test.ts`:
    - `("withdrawn", true, PAST, T)` gives withdrawn;
    - `("active", false, T, T)` gives active (same day);
    - `("active", false, PAST, T)` gives pending;
    - `("active", true, PAST, T)` gives closed.
- [ ] **Step 2:** `pnpm vitest run test/explore.test.ts test/ballot.test.ts` → FAIL.
- [ ] **Step 3: Implement.** Share one `normalize` between keyword handling and matching. The alias table becomes a list, so prefix suggestions can walk it, and each form is suggested once.
- [ ] **Step 4:** `pnpm vitest run test/explore.test.ts test/ballot.test.ts && pnpm check` → PASS.
- [ ] **Step 5:** Commit: `[BR-66] NEW: Keyword and status filters, and filing types from partial text`.

### Task 2: `loadItems`

**Files:** Modify `app/server/ballot.ts` (replace `loadTitleSearch` and `TitleHit` with `loadItems` and `ItemHit`). Test: `test/ballot.integration.test.ts`, `test/ballot-server.test.ts` (add `loadItems` to the database-unavailable table).

**Interfaces:**
- Consumes: `ExploreFilters`, `Status`, `itemStatus`, `likePattern`.
- Produces:
  - `export type ItemHit = { ticker: string; companyName: string; meetingDate: string; number: string; title: string }`. It's the same shape as `TitleHit`; rename every use.
  - `export function loadItems(db: Kysely<DB>, f: ExploreFilters, today: string): Promise<DbResult<{ rows: ItemHit[]; more: boolean }>>`. It uses `f.companies`, `f.forms`, `f.statuses` and `f.keywords`, and ignores `sort`. It's one statement.

- [ ] **Step 1: Write the failing integration tests** (`T = "2026-12-06"`; `none = { companies: [], forms: [], statuses: [], keywords: [], sort: "latest" }`).
  - **Keyword:** `keywords: ["report"]` gives BRK-B 2, BRK-B 4, AAPL 5 and COST 4, in that order.
  - **Keyword and status:** adding `statuses: ["closed"]` gives BRK-B 4, AAPL 5 and COST 4.
  - **Keyword and Results:** adding `forms: ["results"]` gives the same three.
  - **Keyword and Proxy:** `forms: ["proxy"]` gives all four.
  - **Status alone:** `statuses: ["withdrawn"]` gives BRK-B 2 only.
  - **Keywords combine with AND:** `keywords: ["report", "costs"]` gives AAPL 5 and COST 4.
  - **Pinned to `itemStatus`:** for each status, the rows of `loadItems({ ...none, statuses: [s] }, T)` equal the seeded items whose `itemStatus(item.status, results.length > 0, meeting.date, T)` is `s`. Build the expected set from `loadCompany` for COST, AAPL, BRK-B and FIXT.
  - **`ballot-server.test.ts`:** `loadItems` returns `ok: false` on a refused or hung connection, like the other loaders.
- [ ] **Step 2:** `sh scripts/e2e-db.sh` (if the container isn't running), then `BALLOT_TEST_DATABASE_URL=postgres://web_ro:web_ro_local@127.0.0.1:5432/openboardroom pnpm vitest run test/ballot.integration.test.ts test/ballot-server.test.ts` → FAIL.
- [ ] **Step 3: Implement.** The status conditions are an `or` of the chosen rules. "A published result exists" is `exists (select 1 from published_vote_results r where r.ballot_item_id = id)`. Pass `today` as a parameter compared to `meeting_date`.
- [ ] **Step 4:** Same command, plus `pnpm check` → PASS.
- [ ] **Step 5:** Commit: `[BR-66] NEW: Load proposals bounded by every filter`.

### Task 3: Explore page, tags, and label

**Files:**
- Modify: `app/routes/explore.tsx`, `app/components/ExploreFilters.tsx`, `app/content/pages.ts` (`SEARCH_LABEL`), `app/styles.css` (`.tag-keyword`, `.tag-status`, using the existing tag styles as a base)
- Test: `e2e/explore.spec.ts`, `e2e/navigation.spec.ts` and any other e2e test that finds the box by name (update to the new label), plus `test/` tests that assert the label.

**Interfaces:**
- Consumes: everything from Tasks 1 and 2.
- **Loader:**
  - With `q`: an exact match redirects with that tag added. Otherwise `addKeyword` runs; if it changed the filters, redirect. Otherwise (too short) render with `tooShort: true`, `no-store`.
  - Without `q`: when `keywords` or `statuses` aren't empty, call `loadItems(…, newYorkToday())` and render the proposal list. Otherwise render the company list as today. Both are cacheable.
- **`ExploreFilters`:**
  - It renders keyword and status tags (and their hidden inputs) after company and filing-type tags.
  - It hides "Sorted by" when proposals are listed (prop `listing: "companies" | "proposals"`).
  - Status suggestions render like form suggestions (`<b>Pending</b> <span className="opt-kind">status</span>`).

- [ ] **Step 1: Update and add the failing e2e tests** (with JavaScript on and off where the file loops).
  - **Replace:** BR-62's title tests now land on `?keyword=…`. For example, "Clima" redirects to `/explore?keyword=Clima`; the heading is "Proposals"; the list is unchanged.
  - **Add:**
    - From `/explore?keyword=report&status=closed`, submitting "costco wholesale" ends at `?company=COST&status=closed&keyword=report`, listing COST 4 only.
    - "pend" plus ArrowDown and Enter (with JavaScript) adds the Pending tag, and Pending without a keyword lists the 5 pending items.
    - `?keyword=report&form=results` lists 3 items, and removing the Results tag lists 4.
    - Status and keyword tags show `“report”` and `Closed`, and each removes itself.
    - `?keyword=<img src=x onerror=alert(1)>` renders as text with no dialog.
    - "Sorted by" is absent when proposals are listed and present otherwise.
    - "pro" suggests Proxy first.
    - The header and Explore boxes are found by the new label, and the placeholder reads "Search companies, proposal titles, statuses, or filing types…".
    - `q=a` still shows the too-short line.
    - axe passes on `/explore?keyword=report&status=closed`.
- [ ] **Step 2:** `pnpm e2e` → the new and changed tests FAIL.
- [ ] **Step 3: Implement** the loader, tags, hidden inputs, `listing` prop, label constant and CSS.
- [ ] **Step 4:** `pnpm check && pnpm test && pnpm e2e` → all pass.
- [ ] **Step 5:** Commit: `[BR-66] NEW: Keyword and status tags on Explore, with a label naming every kind`.
