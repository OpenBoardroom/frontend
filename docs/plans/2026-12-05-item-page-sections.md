# Item Page Sections (BR-59) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The ballot item page's facts and arguments sections match the About page preview. The labels are "The facts" and "The arguments", and the proponent and board sit in two equal columns, with a truthful placeholder when one side is missing.

**Architecture:**
- `discussionFor` in `app/lib/ballot.ts` reports each side as one of three states: text, none in the filing, or still under review.
- `ItemDiscussion` renders those states in the preview's `.sides` / `.side` / `.side-by` markup. Those styles already exist in `app/styles.css` under `.ob`, and the item page's root is `.ob record`.
- `ItemFacts` and `ExampleList` only change label text.

**Tech Stack:** React Router v7 on Cloudflare Workers, TypeScript strict, Biome, Vitest (`renderToStaticMarkup` for components), Playwright over the seeded database, pnpm.

**Spec:** `architecture/docs/specs/2026-12-05-item-page-sections-design.md` (approved 2026-12-05). Issue: OpenBoardroom/architecture#59.

## Global Constraints

- Labels, verbatim: `The facts`, `The arguments`. The CSS uppercases them; the source text stays in sentence case. The preview's `Community` loses its `3 · ` too.
- Column labels, verbatim: `Proponents` (first, left) and `Board` (second, right), on the item page and the About preview alike. `.ob .side-by` gains `text-transform: uppercase`, so they read PROPONENTS and BOARD. A placeholder is the column's body, under its label.
- Placeholders, verbatim:
  - Approved with an empty body: `The proponent posted no comment.` / `The board posted no comment.`
  - No approved text: `The proponent's statement is still under review.` / `The board's statement is still under review.`
- Both sides render through the same JSX (one `.map` over the pair), so their markup and weight are identical (handbook, "Content neutrality").
- "Posted no comment" never appears for a side with no approved row.
- No backend or view change. The only CSS change is the `text-transform` above.
- User-facing copy changes, so the PR needs a "Neutrality review" section.

## Review Focus

1. **A whitespace-only approved body** (`"  "`) is treated as none in the filing, not shown as an empty column. Task 1 tests it.
2. **"Board" is a substring of other text** (e.g. "Board recommends" in the facts, "the Board evaluate" in the summary). Playwright must match the column labels with `{ exact: true }` inside the arguments region, or strict mode fails on several matches. Task 2 does this.
3. **Summary approved, both sides still under review:** the summary shows alone, with no columns and no pending note (per spec, columns need at least one approved side). Task 1 tests it.
4. **A narrow screen (360 px):** the columns stack and nothing overflows horizontally. Task 2 tests it.
5. **Management items** never show columns or placeholders, even when argument rows exist. The existing tests in Task 1 cover this, adjusted to the new shape.

---

### Task 1: `discussionFor` reports each side's state

**Files:**
- Modify: `app/lib/ballot.ts` (`discussionFor`, around lines 95–123; new exports beside `Text`)
- Test: `test/ballot.test.ts` (`describe("discussionFor")`, from line 102)

**Interfaces:**
- Produces:
  ```ts
  export type Side =
    | { state: "text"; text: Text }
    | { state: "none" }      // approved, empty body: the filing has none
    | { state: "pending" };  // no approved text
  export type Who = "proponent" | "board";
  export function discussionFor(type: string, texts: ItemText[]): {
    summary: Text | null;
    proponent: Side | null; // null for management items
    board: Side | null;     // null for management items
    showSides: boolean;     // shareholder item with at least one side not "pending"
    pendingNote: string | null;
  };
  export function sidePlaceholder(who: Who, state: "none" | "pending"): string;
  ```
- Rules:
  - A side is `"text"` when its row has a body that is non-empty after `.trim()`, `"none"` when the row exists but its body is null, empty, or whitespace, and `"pending"` when there is no row.
  - `pendingNote` is set only when there is no summary and `showSides` is false. It uses the same two strings as today.

- [ ] **Step 1: Write the failing tests.** Update the existing `"shareholder with all texts"` expectation to the new shape (`proponent: { state: "text", text: { body: "P", originNote: MODEL } }`, etc., `showSides: true`). Update the management tests to expect `proponent` and `board` as `null` and `showSides: false`. Add:
  - `"a side approved with an empty body is none"`: `[t("summary","S"), t("proponent_argument","P"), {kind:"board_argument", body:null, origin:"model"}]` gives `board` `{ state: "none" }` and `showSides` `true`.
  - `"a whitespace-only body is none"`: board body `"  "` gives `{ state: "none" }`.
  - `"a side without an approved row is pending"`: `[t("summary","S"), t("proponent_argument","P")]` gives `board` `{ state: "pending" }` and `showSides` `true`.
  - `"summary alone shows no sides and no pending note"`: `[t("summary","S")]` on a shareholder item gives `showSides` `false` and `pendingNote` `null`.
  - `"both sides none still shows the sides"`: both argument rows with body `null`, no summary, gives `showSides` `true` and `pendingNote` `null`.
  - `"placeholders"`: `sidePlaceholder("board","none")` is `"The board posted no comment."`; `sidePlaceholder("proponent","pending")` is `"The proponent's statement is still under review."`; also check the other two combinations verbatim.

- [ ] **Step 2: Run them and see them fail**
  Run: `pnpm vitest run test/ballot.test.ts`
  Expected: FAIL on the new shape and on `sidePlaceholder` not being exported.

- [ ] **Step 3: Implement `Side`, `Who`, `sidePlaceholder`, and the new `discussionFor` in `app/lib/ballot.ts`.** Build the placeholder from `The ${who}`, so both sides share one template and can't drift.

- [ ] **Step 4: Run them and see them pass**
  Run: `pnpm vitest run test/ballot.test.ts`
  Expected: PASS. `pnpm check` fails in `ItemDiscussion.tsx` until Task 2, and the pre-commit hook runs `tsc`, so don't commit yet. Task 2's commit includes this task's files.

### Task 2: Item page labels and two-column arguments

**Files:**
- Modify: `app/components/ItemFacts.tsx:74` (label text only)
- Modify: `app/components/ItemDiscussion.tsx` (label at line 35; the body from line 48)
- Create: `test/item-sections.test.ts`
- Modify: `e2e/ballot-pages.spec.ts` (locators at lines 10–12; assertions at 66–68 and 123)

**Interfaces:**
- Consumes: `discussionFor`, `sidePlaceholder`, `Side`, `Who` from Task 1.
- Produces: the section `aria-label`s `"The facts"` and `"The arguments"`, which the e2e locators use.

- [ ] **Step 1: Write the failing component tests** in `test/item-sections.test.ts`, rendering with `renderToStaticMarkup` inside `MemoryRouter` as `test/ballot-page.test.ts` does:
  - `ItemDiscussion` with shareholder texts summary, proponent `"P"`, and board `"B"`:
    - the output contains `>The arguments</p>` and not `State of discussion`;
    - it contains `class="sides"`;
    - `indexOf('class="side-by">Proponents<')` is less than `indexOf('class="side-by">Board<')`, and `"P"` sits after the first label and `"B"` after the second;
    - it doesn't contain `argues</p>`;
    - `In brief:` appears before `class="sides"`.
  - Board with `body: null`: contains `The board posted no comment.` and not `still under review`.
  - No board row: contains `The board&#x27;s statement is still under review.` (as escaped by `renderToStaticMarkup`) and not `posted no comment`.
  - A management item with a summary: does not contain `class="sides"` or `class="side-by"`.
  - No texts at all (shareholder): the pending note still renders with its proxy link, and there's no `class="sides"`.
  - `ItemFacts`: build the smallest `ItemPage` the existing tests or fixtures use (see `test/ballot-server.test.ts` for its shape). The output contains `>The facts</p>` and not `from the company`.

- [ ] **Step 2: Run them and see them fail**
  Run: `pnpm vitest run test/item-sections.test.ts`
  Expected: FAIL on the old labels and missing `sides`.

- [ ] **Step 3: Change `ItemFacts`'s label to `The facts`.** Then rewrite `ItemDiscussion`:
  - The label is `The arguments`, and the `<section>` gets `aria-label="The arguments"` in place of `aria-labelledby`, matching the preview.
  - Keep the pending-note branch as it is.
  - Otherwise render the `In brief` paragraph as today. When `showSides` is true, add `<div className="sides">` mapping over `[["proponent", "Proponents", proponent], ["board", "Board", board]]`. Each entry is `<div className="side">` with `<p className="side-by">{label}</p>`, then either the text body or `<p className="muted">{sidePlaceholder(who, state)}</p>`.
  - Collect origin notes from the summary and from each side whose state is `"text"`.
  - Make the same matching change to `aria-label="The facts"` in `ItemFacts`.

- [ ] **Step 4: Run them and see them pass**
  Run: `pnpm vitest run test/item-sections.test.ts && pnpm check`
  Expected: PASS, with no Biome or tsc errors.

- [ ] **Step 5: Update the e2e test**
  - Change `facts` to `getByRole("region", { name: "The facts" })` and `discussion` to `getByRole("region", { name: "The arguments" })`.
  - At lines 67–68, assert `d.getByText("Proponents", { exact: true })` and `d.getByText("Board", { exact: true })` are visible. At line 123, assert `d.getByText("Proponents", { exact: true })` has count 0.
  - In the first test, also assert the label is visible as `getByText("The arguments", { exact: true })`, and that the proponent label's bounding box `x` is less than the board label's at the default viewport.
  - In the director-election test's viewport style, add a test that opens `/company/COST/2026-01-15/4` at 360 × 800: the board label's `y` is greater than the proponent label's, and `noOverflow(page, 360)` holds.

- [ ] **Step 6: Run e2e**
  Run: `pnpm e2e`
  Expected: all specs pass, with JavaScript both on and off.

- [ ] **Step 7: Commit**
  ```bash
  git add app/lib/ballot.ts test/ballot.test.ts app/components/ItemFacts.tsx app/components/ItemDiscussion.tsx test/item-sections.test.ts e2e/ballot-pages.spec.ts
  git commit -m "[BR-59] UPDATE: Show the item page's arguments in two columns under the preview's labels"
  ```

### Task 3: About preview matches: unnumbered labels, same column labels, uppercase

**Files:**
- Modify: `app/components/ExampleList.tsx:58,102,107,253`
- Modify: `app/content/examples.ts` (the `by` values at lines 143, 149, 234 and the other example's board)
- Modify: `app/styles.css` (`.ob .side-by`, around line 489)
- Test: `test/item-sections.test.ts` (add one test)

**Interfaces:**
- Consumes: none. Produces: none.

- [ ] **Step 1: Write the failing test:** `"the About preview matches the item page's labels"`. Render `ExampleList`.
  - The output contains `>The facts</p>`, `>The arguments</p>`, `>Community</span>`, `class="side-by">Proponents<`, and `class="side-by">Board<`.
  - It does not match `/\d · (The facts|The arguments|Community)/` and does not contain `argues</p>`.

- [ ] **Step 2: Run it and see it fail**
  Run: `pnpm vitest run test/item-sections.test.ts -t "matches the item page"`
  Expected: FAIL.

- [ ] **Step 3: Make the changes.**
  - Remove the `1 · `, `2 · `, and `3 · ` prefixes in `ExampleList.tsx`.
  - Render `{side.by}` without ` argues`.
  - Set every example's `by` to `"Proponents"` / `"Board"`. Check `test/content.test.ts` still passes, or update any assertion on `by`.
  - Add `text-transform: uppercase;` to `.ob .side-by`.

- [ ] **Step 4: Run the full suite**
  Run: `pnpm check && pnpm test && pnpm e2e`
  Expected: all pass, with coverage at or above the thresholds in `vitest.config.ts`.

- [ ] **Step 5: Commit**
  ```bash
  git add app/components/ExampleList.tsx test/item-sections.test.ts
  git commit -m "[BR-59] UPDATE: Drop the numbering from the About preview's section labels"
  ```
