# Copy-link button on ballot item cards (BR-98)

**Goal:** Put a copy-link icon after each item card's meta line that copies the item page's absolute URL.

**Spec:** `architecture/docs/specs/2026-12-22-copy-item-link-design.md`. Issue: OpenBoardroom/architecture#98.

## Global constraints
- Nothing interactive inside `<summary>` (axe nested-interactive).
- Without JavaScript the icon is a plain `<a href>` to the item page.
- `details.item` keeps its class.

## Review focus
1. Closed card: the meta row is outside `<summary>`; the wrapper carries the border; the narrow layout still fits at 375px.
2. Clipboard failure or absence falls back to navigation, never to a false "Link copied".

## Task 1: `CopyLink` component, test first
- `test/copy-link.test.ts` (jsdom where needed): renders `<a href=path aria-label=…>`; a click with the Clipboard API copies `origin + path`, prevents navigation, and shows "Link copied" in a live region; with no Clipboard API it doesn't prevent navigation.
- `app/components/CopyLink.tsx`.

## Task 2: card structure, test first
- `test/item-sections.test.ts`: the closed card starts with `<div class="item-card">`, its meta row and copy link come before `<details class="item">`, and the summary has no `<a `. The open card's head has the meta line and copy link.
- `app/components/ItemCard.tsx` and `app/styles.css`.

## Task 3: e2e
- `e2e/ballot-pages.spec.ts`: the `card` helper and card count use `.item-card`; the meta text sits in the card, outside the summary; on the item page, clicking the copy link (with clipboard permissions) puts the absolute URL on the clipboard and shows "Link copied".
- Run `pnpm check`, `pnpm test`, `pnpm e2e`.

## Task 4: colors and example cards (follow-up review by Quinn)
- `test/copy-link.test.ts`: the live region has class `copy-done`. `test/item-sections.test.ts`: each example is a `div.item-card` with the card's `id`, its meta row and a copy link to `/#<id>` above `<details class="item">`, and nothing interactive in the summary.
- `app/components/CopyLink.tsx`, `app/components/ExampleList.tsx`, `app/styles.css` (`--ob-success`, the brown hover, the green "Link copied").
- e2e: the hover color and the success color on the company page; the example's copy link puts `<baseURL>/#<id>` on the clipboard and leaves the card closed.
