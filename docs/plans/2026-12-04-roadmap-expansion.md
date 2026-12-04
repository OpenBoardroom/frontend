# Roadmap Expansion (BR-54) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The roadmap lists nine milestones in status order, and About's status strip names every milestone in progress.

**Architecture:**
- `app/lib/roadmap.ts` stops requiring exactly one milestone in progress. `progress()` returns all of them, and a new `orderProblem()` checks status order.
- `app/content/milestones.ts` gets the spec's nine milestones.
- `StatusPanel` joins the in-progress titles with "; ".

**Tech Stack:** React Router v7 on Cloudflare Workers, TypeScript strict, Biome, Vitest, Playwright with `@axe-core/playwright`, pnpm.

**Spec:** `architecture/docs/specs/2026-11-29-roadmap-page-design.md`, section "Update (2026-12-04)" (approved 2026-12-04). Issue: OpenBoardroom/architecture#54. Sibling plan: `architecture/docs/plans/2026-12-04-roadmap-expansion.md` (the dated note on 02-analysis §5.3).

## Global Constraints

- **Milestones, in this order, with the spec's copy verbatim** (the spec's table; "(unchanged)" means today's `why`):

  | Status | Title | When |
  |---|---|---|
  | done | Foundations | November 2026 |
  | done | Ballot data for the S&P 100 | November 2026 |
  | done | Review and vote results | November 2026 |
  | in-progress | Public site with real ballot items | before the 2027 proxy season |
  | in-progress | Data-quality checks for vote disclosures | later |
  | in-progress | Nonprofit ownership | later |
  | next | Launch for the 2027 proxy season | during the 2027 season |
  | later | Ballot data for the S&P 500 | during the 2027 season |
  | later | 2026 ballots for the S&P 500 | later |

- **Status order:** done, in-progress, next, later. Within a status, the file's order holds.
- **At least one milestone is in progress.** There's no upper limit.
- **The strip's "Now:" line** is the in-progress titles joined by `"; "`, without their timing.
- **The screen-reader sentence:** `"3 of 9 milestones done. Now: Public site with real ballot items; Data-quality checks for vote disclosures; Nonprofit ownership."`
- **The timing rule is unchanged** (`timingProblem`).
- **Quinn's uncommitted draft of `milestones.ts`** in the working tree is superseded by the spec's copy. Replace it; don't merge it.
- **Commits:** `[BR-54] TYPE: message` on `task/BR-54`.

## Review Focus

1. **Three titles on a 360-pixel phone:** About must not scroll sideways, and the "Now:" line wraps. Test in Task 2.
2. **A milestone added out of order** (say, a `later` one above a `next` one): `pnpm test` fails and names the misplaced milestone. Test in Task 1.
3. **No milestone in progress:** `progress()` throws a clear error rather than rendering an empty "Now:". Test in Task 1.
4. **A `next` milestone dated "later"**, or an in-progress one dated "later": the timing rule still allows both, and the page shows "In progress · later". This is accepted by the spec, so there's no test. The reviewer confirms that it reads acceptably on `/roadmap`.
5. **Copy drift:** a `why` longer than 200 characters, or one naming a company, fails the existing content tests, which now cover all nine.

---

### Task 1: Several in progress, and the status-order check

**Files:**
- Modify: `app/lib/roadmap.ts`
- Test: `test/roadmap.test.ts`

**Interfaces:**
- **Produces:**
  - `type Progress = { done: number; total: number; current: Milestone[]; summary: string }`
  - `progress(milestones: readonly Milestone[]): Progress` throws `"the roadmap needs at least one milestone in progress"` when none is.
  - `orderProblem(milestones: readonly Milestone[]): string | null` returns the first out-of-order milestone as `` `${title}: a ${status} milestone comes after every ${earlier status}…` `` (exact wording is the builder's), or null.
  - `STATUS_ORDER: readonly Milestone["status"][] = ["done", "in-progress", "next", "later"]`

- [ ] **Step 1: Write the failing tests.** Replace the two `progress` tests, and build their fixtures from `base`, not from `MILESTONES`, so they don't depend on the content:
  - `names every milestone in progress`: three in progress, three done, three others. Expect `current` titles in order, `done` 3, `total` 9, and `summary === "3 of 9 milestones done. Now: A; B; C."`
  - `needs at least one milestone in progress`: all done → throws `/at least one milestone in progress/`. One in progress doesn't throw.
  - `orderProblem accepts status order`: `[done, in-progress, in-progress, next, later]` → `null`. An empty list → `null`.
  - `orderProblem names the misplaced milestone` (Review Focus 2): `[done, later "X", next]` → a string containing `"X"`. `[in-progress, done "Y"]` → contains `"Y"`.
- [ ] **Step 2: Run** `pnpm vitest run test/roadmap.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** in `app/lib/roadmap.ts`. Update the `Progress` doc comment, and give `orderProblem` the same why-comment style as `timingProblem` (spec: the file reads like the page).
- [ ] **Step 4: Run** `pnpm vitest run test/roadmap.test.ts`. Expected: PASS. `pnpm typecheck` will fail in `StatusPanel.tsx` until Task 2; that's expected.
- [ ] **Step 5: Commit** `[BR-54] UPDATE: allow several milestones in progress, in status order`.

### Task 2: The nine milestones and the strip

**Files:**
- Modify:
  - `app/content/milestones.ts`
  - `app/components/StatusPanel.tsx`
  - `app/styles.css` (only if the strip needs it)
- Test:
  - `test/content.test.ts`
  - `e2e/home.spec.ts`
  - `e2e/pages.spec.ts`
  - `e2e/navigation.spec.ts`

**Interfaces:**
- **Consumes:** `progress`, `orderProblem` (Task 1).

- [ ] **Step 1: Write the failing tests.**
  - `content.test.ts`, in the `MILESTONES` block:
    - Rename "the six from the spec, in order" to "the nine from the spec, in order", with the Global Constraints' titles and statuses.
    - Replace "exactly one item is in progress" with "is in status order", asserting `orderProblem(MILESTONES)` is null, and "at least one is in progress".
    - Add "new copy matches the spec": the `why` of Nonprofit ownership, Launch, and both S&P 500 milestones equals the spec's table exactly.
    - Add "nonprofit copy claims no status it doesn't have": no milestone's `why` matches `/501\(c\)\(3\)|tax-exempt|is a nonprofit/i`.
  - `e2e/home.spec.ts`:
    - The strip shows `"Now: Public site with real ballot items; Data-quality checks for vote disclosures; Nonprofit ownership"` (exact).
    - No `before the 2027 proxy season` text in the panel.
    - The visually hidden sentence equals the Global Constraints' sentence.
  - `e2e/pages.spec.ts`:
    - The timeline has 9 items, with headings in the Global Constraints' order.
    - `"In progress · later"` has count 2.
    - `"Done · November 2026"` still has count 3.
  - `e2e/navigation.spec.ts`: add `"About fits a phone with three milestones in progress"` (Review Focus 1). At 360×800 on `/`, `scrollWidth <= 360`.
- [ ] **Step 2: Run** `pnpm test` and `pnpm e2e`. Expected: FAIL on the new assertions.
- [ ] **Step 3: Implement.**
  - Rewrite `MILESTONES` with the spec's nine entries.
  - In `ProgressStrip`, render `Now: {current.map((m) => m.title).join("; ")}` in `.strip-title`, and remove `.strip-when` from the strip. Remove the `.strip-when` rule from `styles.css` if nothing else uses it.
- [ ] **Step 4: Run** `pnpm typecheck && pnpm check && pnpm test && pnpm e2e`. Expected: PASS, with coverage not lower than `main`'s. The axe checks on `/` and `/roadmap` are already in the e2e suite.
- [ ] **Step 5:** Look at `/` at 360 px and at desktop width (`pnpm dev`) and confirm the strip wraps cleanly. Note what you saw in the PR.
- [ ] **Step 6: Commit** `[BR-54] UPDATE: list nine milestones and name every one in progress`.

The PR includes a **Neutrality review** covering the four new or changed `why` lines and the strip's text.
