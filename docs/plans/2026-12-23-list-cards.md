# List cards (BR-103): implementation plan

Spec: `architecture/docs/specs/2026-12-23-list-cards-design.md`. Branch: `task/BR-103` from `main` (BR-100 and BR-101 are merged). Every task is written test-first.

## Task 1: data
- `BallotRow` gains `proxyFiledAt: Date | null`, read from `published_meetings.proxy_filed_at` in `loadBallot`.
- `ItemHit` gains `withdrawn: boolean` in Explore's `loadItems`, matching `loadUpcomingItems`.
- Integration tests: FIXT's proxy date is 2099-04-01. With "Report" as the keyword, BRK-B item 2 is withdrawn and the others aren't.

## Task 2: the `ListCard` component and its CSS
- `ListCard({ to, meta, title, sum?, side? })` renders a `div.list-card` with:
  - the meta line
  - the title as a `Link`, stretched over the card with `::after { inset: 0 }`
  - the optional sum line
  - the optional side column
  - an `aria-hidden` `›`
- The CSS uses the item card's values (border, 8px radius, `12px 14px` padding, 10px gap between cards), with a brown border on hover and the focus outline through `:focus-within`. At 640px and below, the side column moves under the title.
- The lists lose their border lines between rows; each list keeps its class.
- Unit test: the slots render, the link's text is the title alone, and nothing renders for an empty `sum` or `side`.

## Task 3: the lists use it
- **CompanyList:** meta `TICKER · 2026 annual meeting`; title is the company name; sum `N items`; side is `label.text`.
- **BallotList:** meta `TICKER · Annual meeting`; title `Name · <span class="date">long date</span>`; sum `N items`; side `filingLabel(row, ["proxy"])` text. The "No upcoming meetings" links stay plain.
- **ProposalList:** meta `Company · date · Proposal N`; title is the proposal title; side `Withdrawn` when it applies. "Withdrawn" leaves the meta line.
- Update the unit tests in `ballot-page.test.ts` and `proposal-list.test.ts`, plus a new CompanyList test, to expect the spec's text in each slot.

## Task 4: end to end
- JavaScript on and off: clicking a card's side text opens its page, for a company, a meeting and a proposal.
- Hover turns the border `rgb(122, 59, 59)`.
- Adjust existing tests only where text moved (for example "Withdrawn", and the Ballot row text).
- axe and no overflow at 360 and 1280px on `/explore`, `/explore?keyword=Report`, `/ballot` and `/ballot?keyword=Auditor`.
- Take screenshots at 375 and 1280px and check them by eye.
- Full run: `pnpm check`, `pnpm test` (coverage at least `main`'s), and `CI=1 pnpm e2e` on a fresh seed.

## Review focus
- The stretched link must not cover anything else that's clickable (none of these cards have other controls).
- Long company names or titles wrap inside the card at 360px.
- A company or meeting with no filing date shows an empty side column, not "null".
- Tests still find the old list classes.
