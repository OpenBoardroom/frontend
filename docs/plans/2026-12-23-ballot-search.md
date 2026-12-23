# Ballot search (BR-101) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `/ballot` searchable with Explore's search box. A company tag narrows the meetings, and a keyword lists the matching upcoming proposals, soonest first.

**Architecture:** `ExploreFilters` becomes `SearchFilters`. Each page configures it with a `SearchConfig` (form path, allowed suggestion kinds, href builder, labels, sort links). The component keeps working on the `ExploreFilters` shape. Ballot's filters (companies and keywords only) convert to that shape, with empty forms and statuses. The `q`-to-tag logic shared by both loaders moves into `lib/explore.ts`. The server gains a company-list read, a company filter on `loadBallot`, and `loadUpcomingItems`.

**Tech Stack:** React Router v7 (framework mode, SSR) on Cloudflare Workers, Kysely over Postgres, Vitest, Playwright with axe.

**Spec:** `architecture/docs/specs/2026-12-23-ballot-search-design.md` (approved 2026-12-23). Issue: OpenBoardroom/architecture#101.

## Global Constraints

- Ballot allows **company and keyword tags only**. A status or filing-type word ("proxy", "active") typed on Ballot becomes a keyword.
- Keyword limits are Explore's: 2 to 200 characters, at most 5 keywords (`KEYWORDS_MAX`). The messages are Explore's.
- Proposal order on Ballot: `meeting_date` ascending, then `ticker`, then `ITEM_ORDER`, then `id`. Explore's newest-first `loadItems` order must not change.
- "Upcoming" means `meeting_date >= today`, where today is New York's date from `newYorkToday()`. Withdrawn items are included, with `withdrawn: true`.
- Page size `BALLOT_PAGE_SIZE` (50) for both lists. Adding or removing a tag goes back to page 1.
- Address parameter order: `company`, then `keyword`, then `page`. `page` is omitted when it is 1. No filters and page 1 gives `/ballot`.
- Caching: a tag address gets `pageHeaders(true)`. Any `q` address, including the too-short and too-many messages, gets `no-store`. A 503 or a redirect gets `no-store`.
- Canonical: a filtered page uses `canonicalUrl(ballotHref(filters))`, without `page`. An unfiltered page uses `pageHref(page)`, as today.
- Exact copy:
  - Ballot label: `Search companies or proposal titles`; placeholder: the label plus `…`
  - Ballot last option: `Search upcoming proposal titles for '<q>'`
  - `No upcoming proposals match these filters.`
  - `No upcoming meetings for these companies.`
  - `Withdrawn`
  - Explore's copy is unchanged.
- Works without JavaScript: the plain GET form and tag links.
- Unknown company tags are dropped, as on Explore.

## Review Focus

1. **Typing a company with no upcoming meeting** ("Apple") should give a company tag and the "No upcoming meetings" state with a link to `/company/AAPL`, not an empty title search. Pinned in Task 4 (loader) and Task 5 (e2e).
2. **A past-the-end page with tags** (`/ballot?keyword=report&page=5`) should redirect to the last page and keep the tags. Pinned in Task 4.
3. **The Explore regression from the component refactor:** in-flight tags (the `useNavigation` heading check) must still work on Explore and also work on Ballot. Pinned by Explore's existing e2e plus the Ballot suggestion e2e in Task 5.
4. **`q` on a paged, tagged address** (`/ballot?company=AAPL&page=2&q=Climate`) should redirect to page 1 with both tags. Pinned in Task 4.
5. **Mixed-case or duplicate `company` parameters** should parse to one uppercase tag. Pinned in Task 1.

---

### Task 1: Ballot filters and shared query resolution in `lib/explore.ts`

**Files:**
- Modify: `app/server/ballot.ts` (add the type only), `app/lib/explore.ts`, `app/routes/explore.tsx` (loader uses `resolveQuery`)
- Test: `test/explore.test.ts`, existing `test/explore-loader.test.ts`

**Interfaces:**
- Produces:
  - `export type BallotFilters = { companies: string[]; keywords: string[] }` in `app/server/ballot.ts`, next to `ExploreFilters`
  - `export type SuggestionKind = Suggestion["kind"]` in `app/lib/explore.ts`
  - `export const ALL_KINDS: readonly SuggestionKind[] = ["form", "status", "company"]`
  - `export function parseBallot(url: URL): BallotFilters`: tickers via the same `TICKER` rule, uppercase and deduplicated; keywords via `addKeyword`; anything else dropped
  - `export function ballotHref(f: BallotFilters, page = 1): string`
  - `export function asSearch(f: BallotFilters): ExploreFilters`: `{ ...f, forms: [], statuses: [], sort: "latest" }`
  - `exactMatch(q, companies, kinds: readonly SuggestionKind[] = ALL_KINDS)`: kinds not listed are skipped
  - `suggestQuery(q, companies, limit = 8, kinds: readonly SuggestionKind[] = ALL_KINDS)`
  - `export type Resolved = { redirect: ExploreFilters } | { redirect: null; keywordsFull: boolean; tooShort: boolean }`
  - `export function resolveQuery(filters: ExploreFilters, q: string, companies: Company[], kinds?: readonly SuggestionKind[]): Resolved`: the logic now inline in the Explore loader (lines 55–79 of `routes/explore.tsx`), moved unchanged. With an empty `q` it returns `{ redirect: null, keywordsFull: false, tooShort: false }`.

- [ ] **Step 1: Write the failing tests** in `test/explore.test.ts`:

```ts
describe("Ballot filters", () => {
  const u = (qs: string) => new URL(`https://openboardroom.org/ballot${qs}`);
  it("keeps companies and keywords only", () => {
    expect(parseBallot(u("?company=aapl&company=AAPL&keyword=Climate&form=proxy&status=active&sort=az&company=bad!"))).toEqual({ companies: ["AAPL"], keywords: ["Climate"] });
  });
  it("writes company, keyword, then page, leaving out page 1", () => {
    expect(ballotHref({ companies: [], keywords: [] })).toBe("/ballot");
    expect(ballotHref({ companies: [], keywords: [] }, 1)).toBe("/ballot");
    expect(ballotHref({ companies: ["AAPL"], keywords: ["Climate Risk"] }, 2)).toBe("/ballot?company=AAPL&keyword=Climate+Risk&page=2");
  });
  it("round-trips", () => {
    const f = { companies: ["BRK-B", "AAPL"], keywords: ["report", "China"] };
    expect(parseBallot(u(ballotHref(f).slice("/ballot".length)))).toEqual(f);
  });
});

describe("company-only matching", () => {
  const cos = [{ ticker: "AAPL", name: "Apple" }];
  it("treats filing types and statuses as text", () => {
    expect(exactMatch("proxy", cos, ["company"])).toBeNull();
    expect(exactMatch("active", cos, ["company"])).toBeNull();
    expect(exactMatch("aapl", cos, ["company"])).toEqual({ kind: "company", ticker: "AAPL" });
  });
  it("suggests companies only", () => {
    expect(suggestQuery("a", cos, 8, ["company"]).map((s) => s.kind)).toEqual(["company"]);
    expect(suggestQuery("a", cos).map((s) => s.kind)).toContain("status"); // "active"
  });
});

describe("resolveQuery", () => {
  const none = asSearch({ companies: [], keywords: [] });
  const cos = [{ ticker: "AAPL", name: "Apple" }];
  it("turns a company name into a company tag", () => {
    expect(resolveQuery(none, "apple", cos, ["company"])).toEqual({ redirect: { ...none, companies: ["AAPL"] } });
  });
  it("turns other text into a keyword", () => {
    expect(resolveQuery(none, "proxy", cos, ["company"])).toEqual({ redirect: { ...none, keywords: ["proxy"] } });
  });
  it("stays, saying so, on too-short text or a sixth keyword", () => {
    expect(resolveQuery(none, "a", cos)).toEqual({ redirect: null, keywordsFull: false, tooShort: true });
    const five = { ...none, keywords: ["aa", "bb", "cc", "dd", "ee"] };
    expect(resolveQuery(five, "ff", cos)).toEqual({ redirect: null, keywordsFull: true, tooShort: false });
  });
  it("drops a repeated keyword by redirecting to the same filters", () => {
    const one = { ...none, keywords: ["report"] };
    expect(resolveQuery(one, "Report", cos)).toEqual({ redirect: one });
  });
});
```

- [ ] **Step 2: Run** `pnpm vitest run test/explore.test.ts`. Expected: FAIL, because `parseBallot`, `ballotHref`, `asSearch` and `resolveQuery` are not exported.
- [ ] **Step 3: Implement** the Interfaces above. Then replace the Explore loader's inline `q` block with `resolveQuery(filters, q, result.value.companies)`: on `redirect`, `throw redirect(exploreHref(r.redirect), …)`, as today.
- [ ] **Step 4: Run** `pnpm vitest run test/explore.test.ts test/explore-loader.test.ts`. Expected: all PASS, with no edits to the explore-loader tests.
- [ ] **Step 5: Commit** `[BR-101] NEW: Add Ballot filters and shared search-text resolution`.

### Task 2: Server reads

**Files:**
- Modify: `app/server/ballot.ts`
- Test: `test/ballot.integration.test.ts`, `test/ballot-server.test.ts`

**Interfaces:**
- Consumes: `BallotFilters` (Task 1).
- Produces:
  - `export function loadCompanies(db: Kysely<DB>): Promise<DbResult<{ ticker: string; name: string }[]>>`: the distinct `published_meetings` read now inside `loadExplore`, display names applied, sorted by name. `loadExplore` calls the same internal helper, so its output doesn't change.
  - `loadBallot(db, today, page, companies: string[] = [])`: both the count and the rows get `upper(m.ticker) in (…)` when `companies` is non-empty.
  - `export type UpcomingHit = ItemHit & { withdrawn: boolean }`
  - `export function loadUpcomingItems(db: Kysely<DB>, f: BallotFilters, today: string, page: number): Promise<DbResult<{ rows: UpcomingHit[]; total: number }>>`: the same keyword (`titlePattern`) and company conditions as `loadItems`, shared through one helper, plus `meeting_date >= today`. Order: `meeting_date asc, ticker, ITEM_ORDER, id`. `limit BALLOT_PAGE_SIZE offset (page-1)*BALLOT_PAGE_SIZE`, plus a `count(*)` over the same conditions. `withdrawn` is `status = 'withdrawn'`.

- [ ] **Step 1: Write the failing tests.**
  - In `test/ballot-server.test.ts`, add `["loadCompanies", (db) => loadCompanies(db)]` and `["loadUpcomingItems", (db) => loadUpcomingItems(db, { companies: [], keywords: ["report"] }, "2026-12-04", 1)]` to `loaders`. They must return `{ ok: false }` on a refused connection.
  - In `test/ballot.integration.test.ts`:

```ts
it("lists upcoming proposals soonest first, withdrawn ones marked", async () => {
  const { rows, total } = await value(loadUpcomingItems(db, { companies: [], keywords: ["Report"] }, "2026-01-01", 1));
  expect(total).toBe(4);
  expect(rows.map((r) => [r.ticker, r.number, r.withdrawn])).toEqual([
    ["COST", "4", false], ["AAPL", "5", false], ["BRK-B", "2", true], ["BRK-B", "4", false],
  ]);
  expect(rows[0]).toMatchObject({ meetingDate: "2026-01-15", title: "Report on Financial Risks and Costs of Climate Commitments" });
});
it("leaves out meetings before today, narrows by company, and pages", async () => {
  const later = await value(loadUpcomingItems(db, { companies: [], keywords: ["Report"] }, "2026-03-01", 1));
  expect(later.rows.map((r) => [r.ticker, r.number])).toEqual([["BRK-B", "2"], ["BRK-B", "4"]]);
  const brk = await value(loadUpcomingItems(db, { companies: ["BRK-B"], keywords: ["Election"] }, "2026-01-01", 1));
  expect(brk.rows.map((r) => [r.ticker, r.number])).toEqual([["BRK-B", "1"]]);
  expect(await value(loadUpcomingItems(db, { companies: [], keywords: ["Report"] }, "2026-01-01", 2))).toEqual({ rows: [], total: 4 });
});
it("narrows upcoming meetings to companies", async () => {
  const r = await value(loadBallot(db, "2026-01-01", 1, ["AAPL"]));
  expect(r.total).toBe(1);
  expect(r.rows.map((m) => m.ticker)).toEqual(["AAPL"]);
  expect((await value(loadBallot(db, "2026-01-01", 1))).total).toBe(4);
});
it("lists every published company by name", async () => {
  expect((await value(loadCompanies(db))).map((c) => c.ticker)).toEqual(["AAPL", "BRK-B", "COST", "FIXT"]);
});
```

  Adjust the expected name order in the last test to whatever `displayName` gives. It must equal the `companies` that `loadExplore` returns, so also assert `toEqual((await value(loadExplore(db, none))).companies)`.

- [ ] **Step 2: Run** `scripts/e2e-db.sh` (if the container isn't up), then `BALLOT_TEST_DATABASE_URL=postgres://web_ro:web_ro_local@127.0.0.1:5432/openboardroom pnpm vitest run test/ballot.integration.test.ts test/ballot-server.test.ts`. Expected: FAIL on the missing exports.
- [ ] **Step 3: Implement** the Interfaces.
- [ ] **Step 4: Run** the same command. Expected: all PASS, including the existing Explore order tests.
- [ ] **Step 5: Commit** `[BR-101] NEW: Read upcoming proposals and companies for Ballot search`.

### Task 3: Shared `SearchFilters` and `ProposalList` components, used by Explore

A refactor with no change in behavior. Explore's e2e suite is the test.

**Files:**
- Rename: `app/components/ExploreFilters.tsx` → `app/components/SearchFilters.tsx`
- Create: `app/components/ProposalList.tsx`
- Modify: `app/routes/explore.tsx`, `app/content/pages.ts`, `test/content.test.ts`, `app/lib/explore.ts` (configs)

**Interfaces:**
- Consumes: `exploreHref`, `parseExplore`, `ballotHref`, `parseBallot`, `asSearch`, `SuggestionKind` (Task 1); `UpcomingHit` (Task 2).
- Produces:
  - `export type SearchConfig = { action: "/explore" | "/ballot"; inputId: string; kinds: readonly SuggestionKind[]; href: (f: ExploreFilters) => string; parse: (url: URL) => ExploreFilters; label: string; titleOption: string; sortLinks: boolean }` in `app/lib/explore.ts`
  - `export const EXPLORE_SEARCH: SearchConfig`: `{ action: "/explore", inputId: "explore-search", kinds: ALL_KINDS, href: exploreHref, parse: parseExplore, label: SEARCH_LABEL, titleOption: "Search proposal titles for", sortLinks: true }`
  - `export const BALLOT_SEARCH: SearchConfig`: `{ action: "/ballot", inputId: "ballot-search", kinds: ["company"], href: ballotHref, parse: (u) => asSearch(parseBallot(u)), label: BALLOT_SEARCH_LABEL, titleOption: "Search upcoming proposal titles for", sortLinks: false }`
  - `export const BALLOT_SEARCH_LABEL = "Search companies or proposal titles"` in `app/content/pages.ts`
  - `SearchFilters({ config, filters, companies, listing }: { config: SearchConfig; filters: ExploreFilters; companies: Company[]; listing: "companies" | "proposals" })`:
    - Replace every hard-coded `/explore`, `exploreHref`, `parseExplore`, `SEARCH_LABEL`, `explore-search` and `suggestQuery(text, companies)` with the config's values; suggestions call `suggestQuery(text, companies, 8, config.kinds)`.
    - Show sort links only when `config.sortLinks && listing === "companies"`.
    - The last option reads `{config.titleOption} '<bdi>{query}</bdi>'`.
  - `ProposalList({ rows, empty }: { rows: (ItemHit & { withdrawn?: boolean })[]; empty: string })`:
    - Renders Explore's current `<section aria-labelledby="proposal-results" className="title-results">` with its `<h2>Proposals</h2>`, the list, and `<p role="status">{empty}</p>` when there are no rows.
    - When `withdrawn` is set, the meta line ends with ` · Withdrawn`.
    - Explore keeps its "Showing the first 50…" line after the component.

- [ ] **Step 1: Write the failing test.**
  - `test/content.test.ts`: `expect(BALLOT_SEARCH_LABEL).toBe("Search companies or proposal titles")`.
  - New `test/proposal-list.test.ts`, with `renderToStaticMarkup` in a `MemoryRouter` as in `test/ballot-page.test.ts`:
    - an empty list renders the given `empty` text in `role="status"`
    - a withdrawn row's meta line is `Berkshire Hathaway · May 2, 2026 · Proposal 2 · Withdrawn`
    - a row without `withdrawn` has no "Withdrawn"
    - the title links to `/company/BRK-B/2026-05-02/2`
- [ ] **Step 2: Run** `pnpm vitest run test/content.test.ts test/proposal-list.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Do the rename with `git mv`, then add the configs, `ProposalList`, and Explore's use of both.
- [ ] **Step 4: Run** `pnpm check && pnpm test && pnpm e2e -g explore`. Expected: all PASS, with no Explore e2e edits.
- [ ] **Step 5: Commit** `[BR-101] UPDATE: Share Explore's search box and proposal list`.

### Task 4: Ballot route: loader, meta, page

**Files:**
- Modify: `app/routes/ballot.tsx`, `app/components/BallotList.tsx`
- Test: `test/ballot-loader.test.ts`, `test/ballot-page.test.ts`

**Interfaces:**
- Consumes: everything above.
- Produces: loader data `{ rows: BallotRow[] | null; items: UpcomingHit[] | null; filters: BallotFilters; companies: Company[]; tagged: Company[]; page: number; pages: number; tooShort: boolean; keywordsFull: boolean }`.
  - `rows: null` together with `items: null` means unavailable (503).
  - `tagged` is the tagged companies with their names, for the empty state.
  - `BallotList({ rows, tagged = [] })`: with no rows and a non-empty `tagged`, it renders `No upcoming meetings for these companies.` and a link to `/company/<ticker>` named by each company's name. Otherwise it renders today's "No meetings are scheduled yet."

Loader order:
1. Parse `filters = parseBallot(url)`, `page` (today's rule), and `q = searchQuery(url)`.
2. Call `loadCompanies`. If it fails, return 503.
3. Drop unknown companies.
4. Call `resolveQuery(asSearch(filters), q, companies, ["company"])`. On a redirect, go to `ballotHref` of it, which lands on page 1, with `no-store`.
5. With any keyword, call `loadUpcomingItems(filters, today, page)`. Otherwise call `loadBallot(today, page, filters.companies)`. If it fails, return 503.
6. If `page > pages`, redirect to `ballotHref(filters, pages)` with `no-store`.
7. Headers: `q` gives `no-store`; anything else gives `pageHeaders(true)`.

- [ ] **Step 1: Write the failing tests.**
  - In `test/ballot-loader.test.ts`, mock `loadCompanies` (returning AAPL "Apple" and FIXT "Fixture Upcoming") and `loadUpcomingItems` beside `loadBallot`.
  - Update the three existing `toHaveBeenLastCalledWith` assertions to add a 4th argument, `[]`.
  - Add these tests:
    - `/ballot?company=aapl` calls `loadBallot(_, _, 1, ["AAPL"])`, and the response is `public, max-age=60, s-maxage=300`
    - `/ballot?company=ZZZZ` calls `loadBallot(_, _, 1, [])`
    - `/ballot?keyword=report&company=AAPL` calls `loadUpcomingItems(_, { companies: ["AAPL"], keywords: ["report"] }, _, 1)` and not `loadBallot`; `data.items` is set
    - `/ballot?q=apple` gives 302 to `/ballot?company=AAPL`, `no-store`
    - `/ballot?q=proxy` gives 302 to `/ballot?keyword=proxy`
    - `/ballot?company=AAPL&page=2&q=Climate` gives 302 to `/ballot?company=AAPL&keyword=Climate`
    - `/ballot?q=a` gives `tooShort: true`, `no-store`, no redirect
    - five keywords plus `q=ff` gives `keywordsFull: true`
    - `/ballot?keyword=report&page=5` with `total: 60` gives 302 to `/ballot?keyword=report&page=2`
    - a failing `loadCompanies`, and separately a failing `loadUpcomingItems`, give 503 and `no-store`
    - `meta` for data with filters `{ companies: ["AAPL"], keywords: [] }` and page 2 gives the canonical `https://openboardroom.org/ballot?company=AAPL`
  - In `test/ballot-page.test.ts`: `BallotList` with `rows: []` and `tagged: [{ ticker: "AAPL", name: "Apple" }]` renders "No upcoming meetings for these companies." and `href="/company/AAPL"`, and doesn't render "No meetings are scheduled yet."
- [ ] **Step 2: Run** `pnpm vitest run test/ballot-loader.test.ts test/ballot-page.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the loader, `meta` (canonical rule above; titles unchanged), and the page.
  - The page order: `SearchFilters` with `BALLOT_SEARCH`, the keyword-limit and too-short messages (Explore's copy), then `ProposalList` (`empty`: "No upcoming proposals match these filters.") or `BallotList`, then `Pager` with `href={(p) => ballotHref(filters, p)}`.
  - Replace the route's "filters are planned" comment with one on how the tags carry through.
- [ ] **Step 4: Run** `pnpm vitest run test/ballot-loader.test.ts test/ballot-page.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `[BR-101] NEW: Search the Ballot page`.

### Task 5: End-to-end, and full verification

**Files:**
- Modify: `e2e/ballot-pages.spec.ts` (a new `ballot search, JavaScript on/off` describe loop)

The seed's only upcoming meeting is FIXT on 2099-06-01: item 1 "Election of Directors" and item 2 "Ratification of Auditor". COST, AAPL and BRK-B are past.

- [ ] **Step 1: Write the tests**, for both `js` values unless noted:
  - The Ballot box has the placeholder `Search companies or proposal titles…`, accessible name `Search companies or proposal titles`.
  - Submitting `fixt` (exact ticker) lands on `/ballot?company=FIXT`, shows a FIXT tag and the FIXT meeting row.
  - Submitting `Auditor` lands on `/ballot?keyword=Auditor` and shows the "Proposals" heading with one row whose meta line contains `June 1, 2099 · Proposal 2` and the company's display name (`displayName` drops suffixes such as "Co", so match on `Fixture Upcoming`), its link `/company/FIXT/2099-06-01/2`.
  - Submitting `Climate` shows "No upcoming proposals match these filters." (Costco's is past).
  - Submitting `Apple` lands on `/ballot?company=AAPL` and shows "No upcoming meetings for these companies.", with a link to `/company/AAPL`.
  - Submitting `proxy` lands on `/ballot?keyword=proxy` (a keyword tag, not a filing type).
  - Removing the FIXT tag returns to `/ballot`.
  - `/ballot?company=FIXT` has the canonical `https://openboardroom.org/ballot?company=FIXT`.
  - JS on only:
    - typing `pro` shows no `Proxy` option, and the last option reads `Search upcoming proposal titles for 'pro'`
    - typing `fix`, then ArrowDown and Enter, adds the FIXT tag
  - axe passes at 360 and 1280 px on `/ballot?keyword=Auditor` and `/ballot?company=AAPL`.
- [ ] **Step 2: Run** `pnpm e2e -g "ballot search"`. Expected: PASS. If something fails, fix the code from Tasks 3–4, not the expectations.
- [ ] **Step 3: Full verification.** Run `pnpm check`, `pnpm test` (coverage at least `main`'s), `CI=1 pnpm e2e` against a freshly seeded database, and the integration tests with `BALLOT_TEST_DATABASE_URL`. Expected: everything passes; record the counts for the PR.
- [ ] **Step 4: Commit** `[BR-101] NEW: Cover Ballot search end to end`.
