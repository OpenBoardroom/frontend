# One Sources row, and Corrections? on every item card (BR-94)

**Goal:** Link each filing once in a Sources row, drop "Open this item's page", and end every item card (live and example) with Corrections?.

**Spec:** `architecture/docs/specs/2026-12-21-sources-row-and-corrections-everywhere-design.md`. Issue: OpenBoardroom/architecture#94.

## Global constraints
- The copy matches the spec.
- The report form, its action and the database don't change.
- The Corrections? link on a closed card sits outside `<summary>`, which must hold no interactive content.

## Review focus
1. No `proxy ↗` or `Results filing ↗` link is left inside a card, and Sources lists each URL once.
2. `?correct=1` opens the section on the server render too, and the reader's toggle still wins (no hydration flash).
3. Names: each Corrections? link on a company page is unique and starts with its visible text.

## Task 1: Sources row, test first
- `test/item-sections.test.ts`: the facts have no `proxy ↗`, and their last row is Sources, linking the proxy and the distinct result URLs. Number them when there are several, and leave the row out when there are no URLs. `ResultBlock` has no "Results filing".
- `app/components/ItemFacts.tsx`: drop `proxyLink` and add the Sources row. `app/components/ResultBlock.tsx`: drop the link.
- `e2e/ballot-pages.spec.ts`: update the `proxy` link count, the "Corrected … · proxy" text, and the "Results filing" link in the facts.

## Task 2: Corrections? on closed cards
- Unit: the closed card has no "Open this item's page". Its body ends with a link to `…?correct=1#corrections`, with text "Corrections?" and a name that carries the item context.
- `ItemCard.tsx`: replace the link with a `CorrectionsLink` from `ReportForm.tsx`, sharing the flag icon. CSS: `.report-link` looks like the closed summary.
- `item.tsx`: `correct=1` opens the section by default and focuses its first field. Give the section the `id="corrections"`.
- e2e: from `/company/AAPL`, clicking Corrections? on a card lands on the item page with the form open and focused.

## Task 3: About examples
- `test/content.test.ts`: the new facts note, the bullet text, and the example Corrections? copy.
- `ExampleList.tsx`: add a closed `details.panel.report` with the copy, no form. Update `examples.ts` and `about.ts`.
- e2e (About): the example card's Corrections? opens to the copy and has no form.

Run `pnpm check`, `pnpm test`, `pnpm e2e`.
