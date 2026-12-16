## Attempt 1 — 2026-12-16

Slice 1 only (kiosk panel and shared lottery state layer). The My Portal card is SIM-219.2 and is not built.

### Files touched
| File | Required because |
|---|---|
| `src/lib/lottery/{clock,panel,picker}.ts` (+ tests) | Server-time countdown, panel mode/gate/near, number picker (plan) |
| `src/lib/sprites/kiosk.ts` (+ `kiosk.test.ts`) | `kioskPlaced` fetch gate |
| `src/lib/sprites/placement.ts` (+ test) | opt-in `art.kiosk` -> `DrawList.kiosk` footprint box, no new ops |
| `src/ui/copy/lottery.ts` | Panel copy (D36) |
| `src/ui/gaming/lottery-api.ts` (+ test) | Typed state/buy calls with status, `next`, `remaining` |
| `src/ui/gaming/lottery-sync.ts` (+ test) | Coalesced reads, 15 s fallback poll, boundary and settle re-reads |
| `src/ui/gaming/useLotteryState.ts`, `useServerNow.ts`, `useLotteryBuy.ts` | React wrappers |
| `src/ui/gaming/lottery-buy-flow.ts` (+ test) | Refusal handling, D168 request id |
| `src/ui/gaming/LotteryParts.tsx`, `LotteryBuyForm.tsx`, `LotteryPanel.tsx` (+ test) | Panel views and container |
| `src/ui/roomlayout/KioskOverlay.tsx` (+ test) | Kiosk click target (GAM-04) |
| `src/ui/roomlayout/RoomMap.tsx` (+ test) | `presenceView.kiosk`, overlay, memo dep |
| `src/ui/checkin/CheckinPage.tsx` | Wiring: state, near hint, signals, panel |

### Tests added / changed
- clock, panel, picker, kiosk, lottery-api, lottery-sync, lottery-buy-flow, LotteryPanel (view + buy form), KioskOverlay tests as listed in the plan.
- `placement.test.ts › kiosk draw list (SIM-219)`; `RoomMap.test.tsx › RoomMap kiosk`.

### Checks (actual output summary)
- typecheck: `pnpm typecheck` exit 0; `pnpm check:layers`: "2454 files, no violations".
- format:check: exit 0, "All matched files use the correct format."
- test: `Test Files 965 passed | 1 skipped (966)`, `Tests 9923 passed | 7 skipped (9930)`. (An earlier run failed `scripts/check-tokens.test.ts` on `py-0.5`/`gap-0.5` in LotteryParts; fixed to `py-1`/`gap-1`.)
- build: `pnpm build` exit 0.
- test:db not run (no schema or server change).

### Out-of-plan files
- `src/ui/gaming/lottery-fixtures.ts` - shared DTO builders for the new tests (non-test file name, used only by tests).

### Follow-ups (noticed, not done)
- Success message of a buy is `role="status"` inside the Buy form, a second polite region besides the panel's cue/result region.
- No browser run was done here (no manual two-browser or 390 px check); Ming verification per plan.

### Scope self-check
- Could the diff be smaller? No; the plan's file list is followed, one extra test-support file.
- Diff size: new files plus small edits to placement.ts, kiosk.ts, RoomMap.tsx, CheckinPage.tsx.
