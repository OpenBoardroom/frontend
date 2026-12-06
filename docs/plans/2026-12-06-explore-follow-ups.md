# Explore Follow-ups (BR-65) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close #65's remaining review findings: clean search text, one status rule for cards, a same-day SQL test, a 503 loader test, and a keyword-limit message.

**Architecture:** Each fix sits in the function that owns its rule: `searchQuery` (`app/lib/site.ts`), `tidyKeyword` (`app/lib/explore.ts`), `cardResult` (`app/lib/ballot.ts`), and the Explore loader (`app/routes/explore.tsx`).

**Tech Stack:** React Router v7, TypeScript strict, Biome, Vitest (with `vi.mock`), Playwright, pnpm.

**Spec:** `architecture/docs/specs/2026-12-06-explore-follow-ups-design.md` (approved 2026-12-06). Issue: OpenBoardroom/architecture#65.

## Global Constraints

- Control characters are Unicode category Cc (`/\p{Cc}/gu`). They're removed before trimming, collapsing and cutting.
- Keyword-limit copy, verbatim: `You can use up to 5 keywords. Remove one to add another.` It's shown as `role="status"`, and the response is `no-store`.
- No change to card text, matching rules, or the proposal list.

## Review Focus

1. **`q` made only of control characters** (`?q=%00%00`) behaves like an empty query, with no too-short message. Task 1 tests `searchQuery`.
2. **A sixth keyword typed with JavaScript on** submits natively and shows the message, with the five tags intact. Task 3's e2e test runs with JavaScript on and off.

---

### Task 1: Clean search text

**Files:** Modify `app/lib/site.ts` (`searchQuery`), `app/lib/explore.ts` (`tidyKeyword`). Test: `test/site.test.ts`, `test/explore.test.ts`.

- [ ] **Step 1: Write the failing tests.**
  - `searchQuery` on `?q=ab%00c` gives `"abc"`, and on `?q=%00%00` gives `""`.
  - `parse("?keyword=ab%00cd").keywords` is `["abcd"]`.
  - A keyword of 199 `x`s, then a space, then `yy`, gives a 199-character keyword with no trailing space.
- [ ] **Step 2:** `pnpm vitest run test/site.test.ts test/explore.test.ts` → FAIL.
- [ ] **Step 3: Implement.** Strip Cc first. In `tidyKeyword`, trim again after the cut.
- [ ] **Step 4:** Same command, plus `pnpm check` → PASS.
- [ ] **Step 5:** Commit: `[BR-65] FIX: Strip control characters from search text and trim cut keywords`.

### Task 2: Cards and filters share `itemStatus`

**Files:** Modify `app/lib/ballot.ts` (`cardResult`). Test: `test/ballot.test.ts`, `test/ballot.integration.test.ts`.

- [ ] **Step 1: Write the tests.**
  - **Unit test** `"cardResult follows itemStatus"`: for each case, the `cardResult` text belongs to the line set for `itemStatus(...)`:
    - withdrawn → `"Withdrawn"`;
    - active → starts with `"Vote on "`;
    - pending → `"Results not published yet"`;
    - closed → none of those three.

    The cases: withdrawn with results, withdrawn upcoming, upcoming (`date === today`), past without results, and past with a failed result.
  - **Integration test** `"a meeting today is active, and pending the day after"`:
    - `loadItems` with `statuses: ["active"]` and `today = "2026-01-15"` includes COST 1, 2 and 3;
    - with `statuses: ["pending"]` and `today = "2026-01-16"`, it includes COST 1, 2 and 3;
    - with `statuses: ["pending"]` and `today = "2026-01-15"`, it excludes them.
- [ ] **Step 2:** `pnpm vitest run test/ballot.test.ts`. These pin today's behavior, so they pass before the refactor. To prove the unit test can catch drift, temporarily change `cardResult`'s upcoming check to `>`, watch it FAIL, and revert. Run the integration test against the seed (`sh scripts/e2e-db.sh` first).
- [ ] **Step 3: Refactor** `cardResult` to start from `itemStatus(status, results.length > 0, meetingDate, today)`, keeping every line's text.
- [ ] **Step 4:** `pnpm vitest run test/ballot.test.ts && pnpm check`, plus the integration run → PASS.
- [ ] **Step 5:** Commit: `[BR-65] UPDATE: Derive the card's result line from itemStatus`.

### Task 3: Explore loader: keyword limit and 503

**Files:** Modify `app/lib/explore.ts` (export `KEYWORDS_MAX`) and `app/routes/explore.tsx`. Create: `test/explore-loader.test.ts`. Test: `e2e/explore.spec.ts`.

**Interfaces:** the loader data gains `keywordsFull: boolean`.

- [ ] **Step 1: Write the failing tests.**
  - **`test/explore-loader.test.ts`:** `vi.mock("../app/server/ballot", …)` so that:
    - `withDb` runs its callback;
    - `loadExplore` returns `ok` with one company `{ ticker: "COST", name: "Costco Wholesale" }` and no rows;
    - `loadItems` returns `{ ok: false }`;
    - `pageHeaders` keeps its real behavior.

    The loader for `/explore?keyword=report` returns status 503 with `unavailable: true` and `cache-control: no-store`. Build the context with a `get` that returns `{ env: {}, ctx: { waitUntil() {} } }`.
  - **e2e test** `"a sixth keyword says the limit"` (JavaScript on and off):
    - from `/explore?keyword=aa&keyword=bb&keyword=cc&keyword=dd&keyword=ee`, submit `"ff"`;
    - the status line reads the limit copy;
    - five `.tag-keyword` remain, and none reads “ff”.
- [ ] **Step 2:** `pnpm vitest run test/explore-loader.test.ts` → it fails, unless the 503 path already works. In that case it pins existing behavior, and to prove it can fail, temporarily return 200 there and revert. The e2e test fails on the missing message.
- [ ] **Step 3: Implement.** When `q` isn't an exact match, has 2 or more characters, isn't a duplicate, and five keywords are already applied: render with `keywordsFull: true` and `no-store`, with no redirect. Show the copy as `role="status"`.
- [ ] **Step 4:** `pnpm check && pnpm test && pnpm e2e` → all pass.
- [ ] **Step 5:** Commit: `[BR-65] NEW: Say when the keyword limit is reached, and test the proposal query's 503`.
