Status: READY

# Plan — BUG-008: Tab bar shows its own vertical scrollbar (1 px overflow from the tabs' -mb-px)

## Scope summary
Ticket Scope: "Fix the cause above in `TabBar` so the tablist never scrolls vertically; keep horizontal scrolling and the underline look; nothing else."
Ticket Expected: "The tab row never shows a vertical scrollbar ... The tab row may still scroll horizontally when tabs do not fit."
Root cause confirmed from code: `src/ui/TabBar.tsx:46` (underline tablist `flex w-full overflow-x-auto border-b border-divider`; a non-visible overflow-x forces overflow-y to `auto`) and `TabBar.tsx:81` (tab has `-mb-px border-b-2`, so it extends 1 px into the tablist's bottom border, which is outside the scrollable padding box, so scrollHeight 44 > clientHeight 43). Note: the ticket cites line 80 for the tab; the class list is at line 81. The pill variant (`TabBar.tsx:45`, no `-mb-px`, no border) is not affected.

Design caution: the ticket hint "overflow-y-hidden" alone would clip the overlapping 1 px of the selected 2 px underline (clipping happens at the padding box edge, the overlap sits over the border), so the underline would render 1 px thick. To keep "the selected underline looks as before", remove the overlap instead of clipping it:
- tablist: drop `border-b border-divider`, add `overflow-y-hidden` and an inset shadow that draws the 1 px divider inside the box: `shadow-[inset_0_-1px_0_var(--color-divider)]` (token exists, `src/app/globals.css:274`).
- tab: drop `-mb-px`. The tab's own `border-b-2` (transparent or workspace-primary) now sits on top of the inset shadow in the bottom 2 px of the box. Layout height is unchanged (before: box = content 44 incl. 1 px border -> 43 inside + 1 border; after: tab 44 px with no border, same total 44... verify in Chromium that the tablist's outer height is unchanged, see check 3).
- `overflow-y-hidden` stays as a guard so a sub-pixel rounding overflow can never show a scrollbar.
Fallback if Chromium shows a visible difference (divider colour, height): keep `border-b` + `-mb-px` and use `overflow-y-hidden` only if the selected underline still measures 2 px; otherwise record the finding in impl-log and ask the orchestrator.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A regression test reproduces the bug: fails on `main` before the fix, passes after | `pnpm test src/ui/layout-blocks.test.tsx -t "underline tablist has no vertical overflow"`; run on `main` code (stash the fix) to see it fail, then pass |
| 2 | Underline tablist has no vertical scroll; horizontal scroll still works; selected underline looks as before | Vitest asserts classes (`overflow-x-auto`, `overflow-y-hidden`, no `-mb-px` on tabs, selected `border-b-2 border-workspace-primary`). One-off Chromium check recorded in impl-log (below) |
| 3 | All checks pass | `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm test`, `pnpm build` (per `.claude/loop.config.md` Checks) |

One-off Chromium check (impl-log, not committed): `pnpm build`; render `CheckinSidePanel` with `renderToStaticMarkup` into a 270x500 flex column; load with the `.next/static/chunks/*.css` containing "state-layer"; `require('playwright')`, `chromium.launch()`. Record for the tablist: (1) scrollHeight vs clientHeight before the fix (44 vs 43) and after (equal); (2) `scrollWidth > clientWidth` still scrolls horizontally when a narrow container (e.g. 120 px) is used; (3) outer tablist height before vs after, and a screenshot or pixel colours of the bottom 2 rows under the selected and an unselected tab (selected = workspace-primary 2 px, unselected = divider 1 px visible).

## Ming verification after merge
Open a room's check-in view on desktop (production): the Chat / Online tab row has no scrollbar, only the message list scrolls; the active tab underline looks as before.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/TabBar.tsx` | Underline tablist class (line 46): replace `border-b border-divider` with `overflow-y-hidden shadow-[inset_0_-1px_0_var(--color-divider)]`; tab class (line 81): remove `-mb-px` | Root cause | no (confirm against `.claude/loop.config.md` High paths; ui component) |
| `src/ui/layout-blocks.test.tsx` | Add regression test in `describe("TabBar")` (file already tests TabBar markup, line 27) | Regression test | no |

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/ui/layout-blocks.test.tsx` › TabBar › "underline tablist has no vertical overflow: overflow-y-hidden, no -mb-px on tabs" (FIRST; fails on current code: tablist lacks `overflow-y-hidden`, tab has `-mb-px`) | Regression for the bug; also asserts tablist keeps `overflow-x-auto` and has no `border-b` class, selected tab keeps `border-b-2 border-workspace-primary` |
| same file › "pill tablist unchanged" is already covered by the existing "TabBar pill" tests (lines 67-70) | Pill variant not affected |

Existing assertions to keep green: `kit.test.tsx` TabBar tests (lines 210, 384-402) and `layout-blocks.test.tsx` lines 28-49 (they check tab classes `border-transparent text-text-secondary`, `border-workspace-primary text-text-primary`, which stay).

## Approach
1. Write the regression test first, run it, confirm it fails.
2. Edit `TabBar.tsx` as in the table (underline branch only; pill branch untouched).
3. Run the test, then the full checks.
4. Run the one-off Chromium check before/after (use `git stash` for "before") and write the numbers to `impl-log.md`.
5. If the Chromium check shows a visual difference, use the fallback in the Scope summary.
Rules: R4 (only TabBar and its test), R5 (tests + green checks). No copy, no server code, so R1/R2/R6/R7 are not touched.

## Specialist input used
None (no consult files).

## Assumptions
- BUG-007 is fixed on the same branch/PR (ticket note). If BUG-007 also edits `src/ui/TabBar.tsx` or `layout-blocks.test.tsx`, expect a rebase/merge; the edits here are two class strings and one new test.
- Tailwind v4 arbitrary shadow `shadow-[inset_0_-1px_0_var(--color-divider)]` compiles; confirm in the built CSS during the Chromium check.
- Deviation from the ticket's hint (`overflow-y-hidden` only) is intentional, to protect "underline looks as before"; the reviewer should accept either if the Chromium check shows an identical 2 px underline.

## Blocking questions
None.

## Split proposal
None.
