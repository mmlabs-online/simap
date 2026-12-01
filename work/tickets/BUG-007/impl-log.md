## Attempt 1 — 2026-12-01

### Files touched
| File | Required because |
|---|---|
| `src/app/globals.css` | Wrapped `.state-layer > *` in `@layer components` so `absolute` / `sr-only` / `z-*` utilities win |
| `src/lib/color/tokens.test.ts` | Regression guard test |

### Tests added / changed
- `src/lib/color/tokens.test.ts › globals.css › state layer child rule sits in a cascade layer`. Failed before the fix (1 failed, 29 passed), passes after.
- One-off Playwright check (scratchpad, not committed; Chromium, built CSS, hand-copied nav link markup with the same classes as `AppShellView`, not `renderToStaticMarkup`).
  - Before the fix, collapsed 1267: icon left -10.8, centre delta -34.8, label/tooltip/indicator all `relative`. FAIL.
  - After the fix, collapsed 1267: icon left 24, centre delta 0, label `absolute` 1px wide, tooltip `absolute` opacity 0 left 80 (link right 72), indicator `absolute` left 8 (= link left). PASS.
  - Expanded 1400: tooltip and indicator now `absolute`. Icon left moved 40 to 24 (the relative indicator no longer takes row space), i.e. the intended padding. Label still in flow.
  - Mobile 400: layout unchanged (icon left 179.6, centred); tooltip and indicator now `absolute`.
  - A plain child of `.state-layer` (button span) still `relative`, z-index 1 in all cases.

### Checks (actual output summary)
- typecheck: pass (exit 0)
- check:layers: pass
- format:check: All matched files use the correct format.
- test: Test Files 451 passed | 1 skipped; Tests 4482 passed | 7 skipped
- build: pass (exit 0)

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Root `.state-layer { position: relative }` is unlayered and overrides `absolute` on the element itself: `src/ui/mapItems/MapItemCard.tsx:63` (`state-layer absolute bottom-1 right-1`) computes `relative`. Ming already decided: separate bug.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +12 / -3 lines
