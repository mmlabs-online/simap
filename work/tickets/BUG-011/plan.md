Status: READY

# Plan — BUG-011: Map item card's edit button is not pinned to the art's bottom-right corner (state-layer overrides absolute)

## Scope summary
Ticket Scope: "Fix the cause above so a positioned utility on a `.state-layer` element wins (e.g. move `.state-layer`
into `@layer components` like the child rule), keeping `position: relative` as the default for every other state-layer
element; nothing else." Out of scope: "Card design, other Map items page changes."
Spec/decisions: no conflict found (CLAUDE.md R4).

Root cause confirmed: `src/app/globals.css:173-176` `.state-layer { position: relative; isolation: isolate; }` is
unlayered, so it beats Tailwind v4 utilities (`@layer utilities`). `src/ui/mapItems/MapItemCard.tsx:63` has
`state-layer absolute bottom-1 right-1 ...` inside `div.relative` (line 47), so `absolute` loses. BUG-007 layered only
the child rule (lines 194-200). Grep of `src/ui` for `state-layer`: Button (57, 96), Chip (44), HelpFab (12, 116),
TabBar (74, 81), AppShellView (90, has explicit `relative`), EditorViews (15), RoomMapSection (139), MapItemCard (63).
Only MapItemCard combines it with a position utility; the rest have none, so they depend on the default `relative`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Regression test fails on `main`, passes after | Vitest `src/lib/color/tokens.test.ts › state layer root position sits in a cascade layer` (fails before: `.state-layer { position: relative }` is top-level) plus the one-off Playwright check in impl-log (pre-fix CSS = `relative`, post-fix = `absolute`) |
| 2 | Edit button computes `position: absolute`, at the art tile's bottom-right | Scripted check on built CSS: `getComputedStyle(button).position === "absolute"`; button rect right/bottom is 4 px (`bottom-1 right-1`) inside the `div.relative` art wrapper rect; button is not in the normal flow (card height does not include it) |
| 3 | Other state-layer elements keep `position: relative` and overlay | Same script renders one element per user (Button, icon Button, Chip, TabBar both variants, HelpFab pill and FAB, AppShellView nav link, EditorViews / RoomMapSection button class strings, copied from the source files) and asserts computed `position: relative`, `isolation: isolate`, `::after` computed `position: absolute`, opacity 0, and after `page.hover()` opacity 0.06 and during mouse down 0.1 (`:hover` / `:active` rules intact). Reviewer also confirms the `::after`, `:hover`, `:active` rules are untouched in the diff |
| 4 | All checks pass | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` |

## Ming verification after merge
On the Map items page (production, v0.2.9+), each card's pencil button floats over the art tile's bottom-right corner.
Spot-check a button, a tab and the help button for unchanged hover/press feedback.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/app/globals.css` | Lines 173-176: keep `.state-layer { isolation: isolate; }` as is and move `position: relative` into `@layer components { .state-layer { position: relative; } }` (one comment line: unlayered CSS beats utilities). May merge with the existing child-rule layer block at 194-200 only if the BUG-007 test regex is updated; prefer a separate block to keep that test untouched | The fix | No |
| `src/lib/color/tokens.test.ts` | Add guard test after line 221 | Regression test (source level) | No |

No component change (`MapItemCard.tsx` stays). The Playwright script lives in the scratchpad, not the repo; output goes
into impl-log.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| FIRST: one-off Playwright check (not committed; result in impl-log) | `pnpm build`; pick the CSS chunk in `.next/static/chunks/` containing "state-layer" (`grep -l state-layer`); `require('playwright')`, `chromium.launch()`; `setContent` with the CSS inlined and the markup per user listed under criterion 2/3 (MapItemCard markup via `renderToStaticMarkup` or hand-copied classes). Run on stashed pre-fix CSS (expect `relative`, fail) and post-fix (expect `absolute`, plus criterion 3 assertions) |
| `src/lib/color/tokens.test.ts › state layer root position sits in a cascade layer` | Source guard: regex `/@layer components\s*\{\s*\.state-layer\s*\{\s*position: relative;\s*\}\s*\}/` matches, and no top-level `.state-layer {` block contains `position:` (e.g. `/^\.state-layer\s*\{[^}]*position:/m` does not match). Existing tests keep covering `::after` / hover |

Pure-logic edge cases: none (CSS only).

## Approach
1. Reproduce first: build, run the scratchpad script on the current CSS, record `position: relative` and the button's x/y.
2. Edit `globals.css` as above. Tailwind v4 emits `@layer components` below `utilities`, so `absolute` wins on
   MapItemCard while every other user (no position utility) keeps `relative` and so stays the containing block for its
   absolute `::after`. Implementer confirms the first `@layer` line of the built CSS orders `components` before
   `utilities`.
3. Add the Vitest guard (fails before, passes after).
4. `pnpm build`, rerun the script, record in impl-log; run all checks.
Rules: R4 (two files only), R5 (green checks, test added); no stack change.

## Specialist input used
None (fast lane: Size XS, Gate none, no consult files).

## Assumptions
- `isolation: isolate` stays unlayered; it has no utility conflict.
- AppShellView's link has an explicit `relative` utility, so it is unaffected either way.
- Hotspots: `globals.css` and `tokens.test.ts` are also touched by BUG-007 (merged or in the same batch) and possibly
  BUG-010 (same batch, PR #217); expect a trivial rebase if BUG-007's block is not yet on main.

## Blocking questions
None.

## Split proposal
None.
