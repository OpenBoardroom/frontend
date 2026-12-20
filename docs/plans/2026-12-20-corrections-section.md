# Reader reports in a "Corrections?" card section (BR-85)

**Goal:** The report form moves from the header-line flag into a collapsible "Corrections?" section at the end of the item page's card, with the flag icon as its indicator.

**Spec:** `architecture/docs/specs/2026-12-20-corrections-section-design.md` (and the 2026-12-20 update to goal 6 of `2026-12-10-unchecked-texts-and-reader-reports-design.md`). Issue: OpenBoardroom/architecture#85.

## Global constraints
- The section is a `<details className="panel report">` and the last child of the open card's `.body`, after "The arguments". It's closed by default. Its `<summary>` holds `<span className="layer">Corrections?</span>` and the flag SVG (`aria-hidden`, `currentColor`) on the right, where the card's chevron sits.
- The open state comes from the route and starts true when `actionData` is present (a refused submission) or `?reported=1` (sent). It resets to closed on navigation to another item. Clicking the summary toggles it (`onToggle`).
- Before hydration (and without JavaScript), the opened section shows exactly `Reporting needs JavaScript.`; no `<noscript>`.
- After hydration, an open section shows the confirmation when sent, otherwise the form. The form keeps today's fields, copy, Turnstile loading (only once open) and error handling. Opening the section by a click focuses "Which part is wrong?".
- The section has an accessible name equal to its visible label, "Corrections?". The summary keeps a visible focus ring, and its height is at least 24px.
- No flag in the meta line. Closed cards (company pages, About examples) render no section.

## Review focus
1. Sent then closed then reopened: the confirmation shows again, and the spent form isn't offered.
2. A refused POST: the section opens without a click, the text is kept, and focus isn't stolen.
3. Moving to the next item through client navigation: the section closes and no stale Turnstile widget remains.
4. Pre-hydration markup matches the first client render (no hydration warning), because "needs JavaScript" is swapped out in an effect.
5. Keyboard: Enter/Space on the summary toggles it, and the focus ring is visible on the summary.

## Task 1: `ItemCard` takes a report slot
- `app/components/ItemCard.tsx`: add a prop `report?: ReactNode`, rendered as the last child of `.body` only when `open` is true.
- Test, in `test/item-sections.test.ts` under `ItemCard`: "renders the report slot last in the open card only". Open, with `report={<details className="report" />}`, it's after "The arguments". Closed, it's absent.

## Task 2: `ReportSection` replaces `ReportFlag` and the panel
- `app/components/ReportForm.tsx`: remove `ReportFlag`. Export `ReportSection({ siteKey, sent, result, open, onToggle }: { …; open: boolean; onToggle: (open: boolean) => void })`, which renders the `<details>` described above. Its contents are the confirmation, the blocked note, the form, or the needs-JavaScript line. Keep `useHydrated`, `loadTurnstile` and the token reset. Focus the select only when `open && result === null && !sent`.
- `app/routes/item.tsx`: drop the flag and the panel from the meta line. `open` = `reporting ?? (failed || sent)`, reset on `pathname`. Pass `report={<ReportSection …/>}` to `ItemCard`.
- `app/styles.css`: remove `.report-flag` and `.report`. Add `.ob details.report > summary` (flex, space-between, min-height 24px, focus ring) and an indicator colour (muted, link colour when `[open]`). The section gets `margin-top: 12px` to sit apart from the arguments row.
- Tests in `e2e/report.spec.ts` (rewrite): the section is found as `page.locator("details.report")`, and the summary by the text "Corrections?".
  - "the card ends with a closed Corrections? section": it follows "The arguments", is not open, has no form, and nothing in the meta line is a button. Then axe.
  - "opening it shows the form and focuses the first field"; closing removes the form.
  - "a reader sends a report and sees the confirmation": after the redirect the section is open with the thanks copy and no form field.
  - "a short report …": keep as is, with the section opened first. The section stays open after the refusal.
  - JavaScript off: the section exists, and opening it shows "Reporting needs JavaScript." with no form or textbox.
  - Keep the no-store test.
- Run `pnpm check`, `pnpm test`, `pnpm e2e`.

## Done
- PR body: a Neutrality review covering the "Corrections?" label and the "Reporting needs JavaScript." copy. Closes OpenBoardroom/architecture#85.
