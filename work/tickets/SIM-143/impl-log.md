## Attempt 1 — 2026-12-07

### Files touched
| File | Required because |
|---|---|
| `src/lib/snow.ts` (+test) | Pure flake model, clock, looks, draw, constants. |
| `src/ui/shell/snow-loop.ts` (+test) | rAF loop, 30 fps step, hidden-tab stop, resize. |
| `src/ui/shell/snow-gate.ts` (+test) | `data-season-snow` + reduced motion / forced colours gate, live. |
| `src/ui/shell/SeasonEffects.tsx` (+test) | The canvas overlay component. |
| `src/ui/shell/snow-z.test.ts` | Z-order drift guard. |
| `src/app/layout.tsx` | Mount `<SeasonEffects />` after `{children}` in `<body>`. |
| `src/ui/AppShellView.tsx` | Comment block with the z scale (no class change). |
| `src/ui/roomlayout/RoomMap.tsx` (+test) | Scroll region `isolate` in every placement. |
| `src/ui/checkin/EmojiPicker.tsx`, `MentionList.tsx` | `z-10` -> `z-30` (above snow). |

SIM-142 names used as merged: `EFFECT_DATASET.snowfall` ("seasonSnow"), `EFFECT_ATTR.snowfall`, `EFFECT_ATTR_ON` (match the plan).

### Tests added / changed
- `src/lib/snow.test.ts`, `src/ui/shell/snow-loop.test.ts`, `snow-gate.test.ts`, `SeasonEffects.test.tsx`, `snow-z.test.ts`, `RoomMap.test.tsx › "scroll region is isolate in every placement"` (all as planned names).
- Deviation: advanceClock "16 ms twice -> 0 then 1" is wrong arithmetically (32 < 33.3); the test asserts 0 then 0, then 1 on a third step.
- Gate test "observer is created on <html> with attributeFilter" is split: the default `MutationObserver` factory is not exercised in node; the injected observer is tested, the attributeFilter is read from code only.

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck + check:layers: clean; "check-layers: 1592 files, no violations".
- test: Test Files 627 passed | 1 skipped; Tests 6441 passed | 7 skipped.
- build: exit 0.

### Manual / headless (Playwright + Chromium against `pnpm dev`, localStorage season=christmas, effects=snowfall, sign-in screen)
- 1440x900: canvas present, computed pointer-events none, z-index 25, 1844 painted pixels; `reducedMotion: reduce` and `forcedColors: active`: no canvas.
- 390x844: canvas on; emulating reduced motion while open removes it, switching back restores it (no reload); removing `data-season-snow` removes it; 464 painted pixels.
- NOT run: click/hover/drag/wheel passes over a check-in map with walkers, popovers/dialogs over snow, light vs dark readability, hidden-tab frame stop in a real browser (unit-tested only), print.
- Performance (AC5): NOT run (no seeded DB / Chrome Performance traces in this environment). Needs Ming or a reviewer with `pnpm seed:dev`.

### Out-of-plan files
- `scripts/check-tokens.mjs` — added `src/lib/snow.ts` to ALLOWLIST (canvas flake colours are rgba literals; the token guard failed `pnpm test` otherwise).

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No.
