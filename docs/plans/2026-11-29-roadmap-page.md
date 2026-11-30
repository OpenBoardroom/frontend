# Roadmap Page and Compact Status Panel (BR-36) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `/roadmap` page with the full milestone timeline (why each milestone matters, and when), shrink the About page's status panel to a progress strip that links to it, and add "Roadmap" to the top bar.

**Architecture:**
- **Content:** `app/content/milestones.ts` gains `why` and `when`, with the copy from the spec.
- **Logic:** a pure module, `app/lib/roadmap.ts`, computes the strip's facts: done and total, the current milestone, and the sentence for screen readers. It is unit-tested in Vitest.
- **Pages:** a new route renders the timeline, and `StatusPanel` renders the strip. Both are server-rendered and need no JavaScript, and Playwright covers them.

**Tech Stack:** React Router v7 (framework mode) on Cloudflare Workers, TypeScript strict, Biome, Vitest (node environment), Playwright with `@axe-core/playwright`, pnpm.

**Spec:** `architecture/docs/specs/2026-11-29-roadmap-page-design.md` (approved 2026-11-29). Issue: OpenBoardroom/architecture#36.

## Global Constraints

- **Milestones, in order, with the spec's copy verbatim:**
  - Foundations (done)
  - Ballot data for the S&P 100 (done)
  - Review and vote results (done)
  - Public site with real ballot items (in-progress)
  - Launch for the 2027 proxy season (next)
  - Data-quality checks for vote disclosures (later)
- **Timing:**
  - A done milestone's `when` is a month and year ("November 2026").
  - A future milestone's `when` is "before the 2027 proxy season", "during the 2027 season", or "later".
  - No future `when` contains a day, a digit-and-month date, or a month name.
- **Exactly one milestone is `in-progress`.**
- **The strip's bar** is filled to done ÷ total. It never shows a percent.
- **The strip's text for screen readers is exactly:** `"{done} of {total} milestones done. Now: {title}, {when}."` For example: "3 of 6 milestones done. Now: Public site with real ballot items, before the 2027 proxy season."
- **Navigation order:** About, Ballot, Explore, Roadmap. `/roadmap` gets title "Roadmap · OpenBoardroom" and canonical `https://openboardroom.org/roadmap`.
- **No JavaScript required.** The status panel stays on About only, and "Recent work" stays unchanged below it.
- **Neutrality:** copy describes the organization's work and names no company. The PR has a Neutrality review section.
- **Commits** use `[BR-36] TYPE: message`; the branch is `task/BR-36`. Run `pnpm check` and `pnpm test` before every commit.

## Review Focus

1. **The strip read without sight.** A screen reader hears the sentence once, and the marks and bar are hidden from it. Test in Task 3 (axe, plus an assertion on the accessible text).
2. **The phone menu holds four links.** "Roadmap" appears in the ☰ `<details>` menu at 375 px and works without JavaScript. Test in Task 2.
3. **No in-progress milestone, or two.** The content test fails the build rather than rendering a strip with no "Now". Test in Task 1.
4. **A long `why` at phone width** wraps without horizontal scroll on `/roadmap`. Test in Task 2 (no scroll at 360 px).
5. **Status not shown by color alone.** Each milestone on `/roadmap` shows its status label as text next to its mark. Test in Task 2.

---

### Task 1: Milestone content and the progress logic

**Files:**
- Modify: `app/content/milestones.ts` (the `Milestone` type and `MILESTONES`)
- Create: `app/lib/roadmap.ts`
- Test: `test/content.test.ts` (replace the `MILESTONES` describe block), `test/roadmap.test.ts`

**Interfaces:**
- Produces:
  - `type Milestone = { title: string; why: string; status: "done" | "in-progress" | "next" | "later"; when: string }`
  - `STATUS_LABEL: Record<Milestone["status"], string>`, with values "Done", "In progress", "Next" and "Later" (moved from `StatusPanel.tsx`), and `STATUS_MARK` (✓ ● ○ ·)
  - `progress(milestones: readonly Milestone[]): { done: number; total: number; current: Milestone; summary: string }`. It throws if there isn't exactly one `in-progress` milestone.
  - `timingProblem(m: Milestone): string | null`

- [ ] **Step 1: Write the failing tests.**
  - `test/roadmap.test.ts`:
    - `progress(MILESTONES)` returns `{ done: 3, total: 6, current: { title: "Public site with real ballot items", … }, summary: "3 of 6 milestones done. Now: Public site with real ballot items, before the 2027 proxy season." }`
    - `progress` on a list with zero or two `in-progress` milestones throws, matching `/exactly one milestone in progress/`
    - `timingProblem({ …, status: "done", when: "November 2026" })` is null, and with `when: "soon"` it is a message
    - `timingProblem({ …, status: "next", when: "March 2027" })` is a message, and with `when: "during the 2027 season"` it is null
  - `test/content.test.ts`:
    - the titles in order and the statuses in order, as in Global Constraints
    - every `MILESTONES` entry has `timingProblem(m) === null`
    - every `why` is non-empty and under 200 characters
    - `JSON.stringify(MILESTONES)` contains none of the 2026 tickers in `EXAMPLES` and no "recommend"
- [ ] **Step 2: Run** `pnpm test`. Expected: FAIL. The new fields don't exist and `app/lib/roadmap.ts` is missing.
- [ ] **Step 3: Implement.** Write the content with the spec's six rows verbatim, then `app/lib/roadmap.ts`. Done `when` values match `^(January|…|December) \d{4}$`. Future values must be one of the three allowed phrasings and contain no month name.
- [ ] **Step 4: Run** `pnpm check && pnpm test`. Expected: PASS, with coverage thresholds still met (80% lines and branches).
- [ ] **Step 5: Commit** `[BR-36] UPDATE: give each milestone why it matters and when`.

### Task 2: The /roadmap page and its navigation link

**Files:**
- Create: `app/routes/roadmap.tsx`, `app/components/Roadmap.tsx`
- Modify: `app/routes.ts` (`route("roadmap", "routes/roadmap.tsx")`), `app/content/pages.ts` (add `{ label: "Roadmap", to: "/roadmap" }` last in `NAV_LINKS`, and `PAGES.roadmap`), `app/styles.css` (timeline styles), `test/content.test.ts` (the `NAV_LINKS` expectation)
- Test: `e2e/pages.spec.ts`, `e2e/navigation.spec.ts`

**Interfaces:**
- Consumes: `MILESTONES`, `STATUS_LABEL` and `STATUS_MARK` (Task 1).
- Produces: `PAGES.roadmap = { title: "Roadmap", description: "What OpenBoardroom is building, why each step matters to shareholders, and when, by proxy season." }`. The intro line under the heading reads "What we're building, why it matters, and when."

- [ ] **Step 1: Write the failing tests.**
  - `e2e/pages.spec.ts` › `the roadmap shows every milestone with why and when`:
    - `/roadmap` has an `h1` named "Roadmap" and the title "Roadmap · OpenBoardroom"
    - its canonical link is `https://openboardroom.org/roadmap`
    - `getByRole("list")` (the `<ol>`) has 6 `listitem`s, each with an `h2` named for its milestone, in order
    - the text "In progress · before the 2027 proxy season" is visible, and so is "Done · November 2026" (Review Focus 5)
  - `e2e/navigation.spec.ts`:
    - `the top bar links to the roadmap`: at desktop width, `getByRole("navigation", { name: "Main" })` has links About, Ballot, Explore and Roadmap in order. On `/roadmap` the Roadmap link has `aria-current="page"`.
    - `the phone menu holds the roadmap link` (Review Focus 2): at 375 px with `javaScriptEnabled: false`, opening the ☰ summary shows Roadmap, and following it loads `/roadmap`.
    - `the roadmap fits a phone` (Review Focus 4): at 360 px, `document.documentElement.scrollWidth <= 360`.
    - The existing axe loop runs on `/roadmap` at its widths.
  - `test/content.test.ts`: `NAV_LINKS` labels are `["About", "Ballot", "Explore", "Roadmap"]`.
- [ ] **Step 2: Run** `pnpm test && pnpm e2e`. Expected: FAIL, because there is no route and no link.
- [ ] **Step 3: Implement.**
  - The route sets title, description and canonical as `ballot.tsx` does.
  - `Roadmap` renders an `<ol className="timeline">` with one `<li>` per milestone. Each holds:
    - an `aria-hidden` mark
    - an `h2` title
    - a status line, `{STATUS_LABEL} · {when}` (for later milestones, just "Later")
    - the `why` paragraph
  - Styles: a left rule on the list, using the existing color tokens.
- [ ] **Step 4: Run** `pnpm check && pnpm test && pnpm e2e`. Expected: PASS, including axe.
- [ ] **Step 5: Commit** `[BR-36] NEW: add the roadmap page`.

### Task 3: The status panel's progress strip

**Files:**
- Modify: `app/components/StatusPanel.tsx` (the strip replaces the milestone list), `app/styles.css` (strip styles; remove the unused `.ms-*` list styles)
- Test: `e2e/home.spec.ts`

**Interfaces:**
- Consumes: `progress(MILESTONES)`, `STATUS_MARK` (Task 1).

- [ ] **Step 1: Write the failing tests** in `e2e/home.spec.ts`:
  - `the status panel is a progress strip`:
    - inside `getByRole("complementary", { name: "Status" })`, the text "Now: Public site with real ballot items" and "before the 2027 proxy season" are visible
    - the link "Full roadmap" has `href` "/roadmap"
    - the panel has no `ol.milestones`
    - "Recent work" is still present
  - `the strip reads as one sentence` (Review Focus 1):
    - the panel contains an element with the exact text "3 of 6 milestones done. Now: Public site with real ballot items, before the 2027 proxy season." that is visually hidden but readable by assistive technology
    - the marks and bar are `aria-hidden="true"`
  - the existing `meets WCAG AA` test still passes, as do the 360 px phone checks.
- [ ] **Step 2: Run** `pnpm e2e`. Expected: FAIL, because the panel still renders the list.
- [ ] **Step 3: Implement.**
  - `StatusPanel` renders, in this order:
    - an `aria-hidden` row of `STATUS_MARK`s
    - an `aria-hidden` bar, a `div` whose fill width is `${(done / total) * 100}%`, set inline
    - a `<p className="visually-hidden">{summary}</p>`, added as a utility class if one doesn't exist
    - the visible line, "Now: {title}" then "{when}"
    - the link "Full roadmap →", to `/roadmap`, as a React Router `Link`
  - Then "Recent work" as before.
- [ ] **Step 4: Run** `pnpm check && pnpm test && pnpm e2e`. Expected: PASS.
- [ ] **Step 5: Commit** `[BR-36] UPDATE: shrink the status panel to a progress strip`.

### Task 4: README and the final check

**Files:** `README.md` (the routes list, and where milestone copy lives: `app/content/milestones.ts`, with `why`, `when` and the timing rule, edited by PR).

- [ ] **Step 1: Update the README.**
- [ ] **Step 2: Run** `pnpm check && pnpm test && pnpm e2e`. Expected: PASS. Then run `pnpm dev`, open `/` and `/roadmap` at desktop and 375 px, and look at both.
- [ ] **Step 3: Commit** `[BR-36] UPDATE: document the roadmap page and milestone copy`.
