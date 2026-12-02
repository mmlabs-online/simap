## Attempt 1 — 2026-12-02

### Files touched
| File | Required because |
|---|---|
| `src/app/globals.css` | `position: relative` of `.state-layer` moved into `@layer components` (isolation stays unlayered), so `absolute` utility wins |
| `src/lib/color/tokens.test.ts` | Regression test (source guard) |

### Tests added / changed
- `src/lib/color/tokens.test.ts › globals.css › state layer root position sits in a cascade layer`. Failed before the fix (1 failed | 30 passed), passes after.
- One-off Chromium check (scratchpad script, not committed; google-chrome + playwright), on built CSS (`pnpm build`, chunk with "state-layer"), markup: MapItemCard edit button inside `div.relative` (240 px card, 144 px art), plus a plain `state-layer` button and link:
  - Before fix: edit button `position: relative`, rect x 16..60, y 160..204 (below the art, wrapper 188 px tall, card 238 px). Bug reproduced.
  - After fix: edit button `position: absolute`, right 256 / bottom 160 vs wrapper right 260 / bottom 164 (4 px inset, `bottom-1 right-1`); wrapper 144 px, card 194 px (button out of flow).
  - Other state-layer elements after fix: plain button and link `position: relative`, `isolation: isolate`, `::after` absolute, opacity 0, hover 0.06, active 0.1 (same as before).
  - Built CSS layer order: properties, theme, base, components, utilities (components before utilities).
  - Not covered: the per-component sweep in plan criterion 3 was reduced to a generic button and link (no other state-layer element has a position utility; reviewer can confirm via grep).

### Checks (actual output summary)
- typecheck: pass (`pnpm typecheck && pnpm check:layers`: "check-layers: 1197 files, no violations")
- format:check: "All matched files use the correct format."
- test: Test Files 465 passed | 1 skipped; Tests 4603 passed | 7 skipped
- build: pass (exit 0)

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +16 / -1 lines (plus this log)
