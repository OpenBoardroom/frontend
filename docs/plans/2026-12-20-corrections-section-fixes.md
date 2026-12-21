# Corrections? section: loading, focus and navigation fixes (BR-87)

**Goal:** Fix the six rough edges the BR-85 review found, without changing the section's design.

**Spec:** `architecture/docs/specs/2026-12-20-corrections-section-design.md` (unchanged). Issue: OpenBoardroom/architecture#87.

## Global constraints
- The copy, markup and styles stay as BR-85 shipped them, except a `tabIndex={-1}` on the confirmation.
- The thank-you replaces the form after a send (Quinn, 2026-12-20).

## Review focus
1. A refused report, closed and reopened: the typed text is kept, and the old errors are gone.
2. A shared `?reported=1` link: no focus jump or scroll on load.
3. The Turnstile stub lacking `remove`, or the real script not loaded yet: closing must not throw.

## Task 1: all six fixes, in `app/routes/item.tsx` and `app/components/ReportForm.tsx`, test first
Tests in `e2e/report.spec.ts`. The Turnstile stub gains `remove(id)`, which counts calls in `window.__removed`.

| Fix | Test (written first, watched fail) | Change |
|---|---|---|
| 1. No flash on the next item | Click the next item; in the first frame the new URL shows, `details.report` isn't open (checked in a `requestAnimationFrame` after `popstate`/URL change) | Key the route's `reporting` state by `useLocation().key` (`{ key, open } \| null`; stale keys count as null) instead of resetting in an effect. Give `ReportSection` `key={pathname}` so its widget and `blocked` state start fresh per item |
| 2. `?reported=1` before hydration | JavaScript off, `goto(ITEM + "?reported=1")`: the section is open and shows the thanks, not "Reporting needs JavaScript." | Render the confirmation when `sent`, hydrated or not; the JavaScript note only when `!ready && !sent` |
| 3. Reopen after refusal | Refuse a short report, close, reopen: "Which part is wrong?" is focused, no `role="alert"` remains, "short" is still in the textarea | A `focusOnOpen` ref, set when the reader opens it, drives focus (not `result === null`). A `dismissed` state, set when the reader closes and cleared when `result` changes, hides the message and errors but keeps `values` |
| 4. Focus after send | After the send redirect, the thanks paragraph is focused. On a fresh load of `?reported=1`, nothing in the section is focused | The confirmation gets `tabIndex={-1}` and is focused when `sent` turns true during this mount |
| 5. Remove the widget | Open, then close: `window.__removed` is 1 | `Turnstile` type gains `remove(id: string): void`. Cleanup calls `window.turnstile?.remove(id)` when a widget was rendered |
| 6. No dev hydration warning | Open before hydration (hold `/assets/` scripts, click, release): the form appears and is focused | `suppressHydrationWarning` on `<details>`, with a comment. The dev-only warning itself is checked by hand with `pnpm dev`, because the e2e build is production and Vitest has no DOM |

- Run `pnpm check`, `pnpm test`, and `pnpm e2e`.
