# The correction log becomes "Revision History" (BR-88)

**Goal:** Call the public correction log "Revision History" everywhere it's named, and say on its page what it lists.

**Spec:** `architecture/docs/specs/2026-12-20-revision-history-design.md`. Issue: OpenBoardroom/architecture#88.

## Global constraints
- The copy is exactly as in the spec's table.
- The URL stays `/corrections`, and so do the `#<id>` anchors and the "Corrected <date>" notes.
- Code identifiers (`loadCorrections`, `CorrectionEntry`, CSS classes, `own-corrections`) don't change.

## Review focus
1. Any remaining reader-facing "correction log" or "Corrections" text, outside "Corrections?" and "Corrected <date>".
2. The item page's region is still named from its heading (`aria-labelledby`).

## Task 1: the copy, test first
- Update the tests to the new copy and watch them fail:
  - `test/ballot-page.test.ts`: the footer link text.
  - `test/content.test.ts`: the About values paragraph, the bullet text, and a new check that the label reads `Revision history:`.
  - `e2e/ballot-pages.spec.ts`: the item region name, plus a "Full revision history" link to `/corrections`; the `/corrections` title, h1 and intro; the footer link name.
  - `e2e/report.spec.ts`: the thank-you text and its "revision history" link.
- Change the copy in:
  - `app/components/SiteFooter.tsx`
  - `app/routes/corrections.tsx` (meta, the unavailable heading, h1, intro, empty state)
  - `app/routes/item.tsx` (heading, link)
  - `app/components/ReportForm.tsx` (thank-you)
  - `app/content/about.ts`
- Also update the comments that call it the correction log.
- Run `pnpm check`, `pnpm test`, `pnpm e2e`.
