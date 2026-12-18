# One status label per arguments section, and a report flag (BR-79)

**Goal:** "The arguments" carries one status label at its bottom, and a flag next to "Item x of y" opens the report form under the header line.

**Spec:** `architecture/docs/specs/2026-12-10-unchecked-texts-and-reader-reports-design.md`, goals 3 and 6, Update (2026-12-17, #79). Issue: OpenBoardroom/architecture#79.

## Global constraints
- Label precedence, over the texts the section actually shows (the summary, and each side whose state is `text`):
  1. any model text not `approved` → `Drafted with AI from the proxy · not yet checked by a person`;
  2. else any model text `approved` → `Drafted with AI from the proxy and checked by a person`;
  3. else any reviewer text → `Written by a reviewer`;
  4. else no label (this covers the "being reviewed" note and the placeholders).
- The label is one `<p class="fine">… <a href="/#how">How?</a></p>`, the last element of the section, the same on item pages and company-page cards.
- The flag is a `<button type="button">` in the meta line after "Item x of y". It's named "Report a problem with this item" (aria-label and title), and has `aria-expanded` and `aria-controls="report-panel"`. Its SVG is `aria-hidden` and drawn in `currentColor`. It renders only after hydration.
- The panel (`id="report-panel"`, region "Reader reports") sits right under the meta line. Opening it from the flag moves focus to "Which part is wrong?". A refused submission keeps it open, and the `?reported=1` confirmation shows there.
- There's no `<noscript>` line and no bottom link.

## Review focus
1. A mixed section (an approved summary with pending sides) shows only the pending label, once.
2. A section with no shown text (only placeholders or the "being reviewed" note) shows no label.
3. The flag's focus ring, and its hit area on touch screens.
4. The panel opening after a refused POST without a click (failed results), with the reader's text kept.
5. Without JavaScript: no flag, no form, no noscript text.

## Task 1: `sectionNote` and the single label
- `app/lib/ballot.ts`: `Text` becomes `{ body: string }`. Add `sectionNote(texts: Pick<ItemText, "origin" | "reviewStatus">[]): string`. `discussionFor` returns `note: string`, computed over the shown texts.
- `app/components/ItemDiscussion.tsx`: drop the per-text labels and render `note` once, last in the section.
- Tests:
  - `test/ballot.test.ts`: the precedence cases, a mixed section, empty-section cases.
  - `test/item-sections.test.ts`: the label appears once and last.
  - `e2e/ballot-pages.spec.ts`: label counts become 1, and the BRK-B mixed page shows one pending label below both sides.

## Task 2: the flag and the panel
- `app/components/ReportForm.tsx`: export `ReportFlag({ open, onToggle })`. `ReportForm` takes `open` and renders the panel. Remove the `<details>` toggle and the `<noscript>` line, and focus the part select when opened by the flag.
- `app/routes/item.tsx`: `open` state starts true when `actionData` is present. The flag goes inside the meta line, and the panel directly after it. Remove the bottom `ReportForm`.
- `app/styles.css`: add `.report-flag`, a 24px minimum hit area with a focus ring, and remove `.report-toggle`.
- Tests in `e2e/report.spec.ts`:
  - flows open the flag by its role and name;
  - a new test checks the flag sits on the meta line, toggles `aria-expanded`, and focuses the select;
  - the JS-off test expects no flag, no form and no noscript;
  - axe passes with the panel open.

Verify with `pnpm test`, `pnpm typecheck`, `pnpm biome check`, `pnpm build`, and the full Playwright suite on the seeded database.
