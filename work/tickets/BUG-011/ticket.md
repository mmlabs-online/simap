# BUG-011: Map item card's edit button is not pinned to the art's bottom-right corner (state-layer overrides absolute)

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S3 |
| Priority | P2 |
| Size | XS |
| Areas | ui |
| Gate | none |
| Found in | v0.2.8+ (main f7cfa1cb); seen while fixing BUG-007 |
| Introduced in | v0.2.0 (SIM-070.1 map items card grid, merged in f0e01abd) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/217 |

## Report
Found by the BUG-007 planner and security reviewer; Ming, 2026-12-02: "ghi bug MapItemCard rồi sửa luôn". On the Map
items page each card's round edit (pencil) button should float over the bottom-right corner of the art tile; it is
laid out in the normal flow instead (below the art, at the left).

## Environment
- Map items admin page (`src/ui/mapItems/MapItemCard.tsx`), any browser; reproduced in Chromium with the built CSS.

## Steps to reproduce
1. Open the Map items page as an Admin.
2. Look at a card's edit button.

## Expected
- The edit button is absolutely positioned at `bottom-1 right-1` of the art tile wrapper (`div.relative`).

## Actual
- `getComputedStyle(button).position` is `relative`; the button sits under the art at x 0–40 px of a 240 px card
  (measured), taking space in the card instead of floating over the corner.

## Root cause
**Confirmed** (Chromium, built CSS). `src/app/globals.css` `.state-layer { position: relative; isolation: isolate; }`
is unlayered CSS, so it beats Tailwind v4 utilities (in `@layer utilities`). The edit button at
`src/ui/mapItems/MapItemCard.tsx:63` has `state-layer absolute bottom-1 right-1 …`, so `absolute` loses. BUG-007
layered only the `.state-layer > *` child rule; the root rule is the same problem. No other element combines
`state-layer` with `absolute` / `fixed` / `sticky` today (grep of `src/ui`).

## Scope
- Fix the cause above so a positioned utility on a `.state-layer` element wins (e.g. move `.state-layer` into
  `@layer components` like the child rule), keeping `position: relative` as the default for every other
  state-layer element; nothing else.

## Out of scope
- Card design, other Map items page changes.

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` before the fix and passes after (name the test).
- [ ] The edit button computes `position: absolute` and sits at the art tile's bottom-right corner.
- [ ] Other `state-layer` elements (buttons, chips, tabs, nav links, help FAB) still compute `position: relative`
      and keep their hover/press overlay.
- [ ] All checks pass.

## Technical notes
- Files: `src/app/globals.css` (state layer block), the globals/tokens test that BUG-007 added
  (`src/lib/color/tokens.test.ts`).
- Test level: Vitest source guard (like BUG-007) plus a one-off Chromium check on the built CSS recorded in impl-log.

## Notes / answers from Ming
2026-12-02 Ming asked to record and fix now (same batch as BUG-010, PR #217).

## Handoff

### 2026-12-02 — claude — DONE
- Agent calls: 3, tokens ~73k total (planner×1 sonnet 23k, implementer×1 25k, reviewer×1 sonnet 24k)
- Done: reproduced in Chromium (edit button computed relative); `.state-layer` position moved into `@layer components`; regression guard failed before, passes after; reviewer re-ran the Chromium sweep; review PASS. Batch PR #217 with BUG-010.
- In progress / next: Ming checks the Map items page and merges.
- Gotchas: none.
