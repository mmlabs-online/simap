## Attempt 1 — 2026-12-17

### Files touched
| File | Required because |
|---|---|
| `src/lib/lottery/kiosk-view.ts` | `blinkWindowMs(intervalMinutes)`; `lampsLit` takes the window; `kioskView` passes `settings.intervalMinutes` |
| `src/lib/lottery/clock.ts` | `countdownCue` takes the interval: "5min" only over 10 min, "1min" from 10 min |
| `src/ui/gaming/LotteryPanel.tsx` | passes `settings.intervalMinutes` to `countdownCue` |
| `src/lib/lottery/kiosk-view.test.ts`, `src/lib/lottery/clock.test.ts` | new and updated unit cases |
| `src/app/dev/kiosk/page.tsx`, `KioskDemo.tsx` (new) | dev-only demo page for screenshots (`?interval&left&moment&reduced`) |
| `work/tickets/SIM-246/screenshots/*` | PR evidence (6 PNGs, 1 GIF) |

`src/ui/gaming/useKioskMoment.ts` unchanged: a new result's `setMoment(m)` replaces the playing moment and the `[moment]` effect clears the old end timer. The moment is 10 s from `settledAt` and the shortest interval is 60 s, so it cannot overlap the next draw's moment; locked by tests.

### Tests added / changed
- kiosk-view.test.ts › `blinkWindowMs` (1, 9, 10, 24, 25, 240 min)
- kiosk-view.test.ts › `lampsLit` fast blink starts exactly at the window (1 min and 240 min)
- kiosk-view.test.ts › `moment at a 1-minute interval` (next moment replaces the last; reduced shows the bubble at once; LED "00:12")
- clock.test.ts › `countdownCue per interval` (1, 9, 10, 11, 240); existing cue test now passes interval 240
- `lampsLit` base in existing tests gets `blinkWindowMs: 300_000`

### Checks (actual output summary)
- typecheck + check:layers: types generated, tsc clean; "check-layers: 2556 files, no violations"
- format:check: "All matched files use the correct format."
- test: "Tests 10708 passed | 7 skipped (10715)"
- build: exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- The dev page shows the overlay on a plain backdrop, not the real kiosk sprite; the Next dev badge shows in the corner of the shots.

### Scope self-check
- Could the diff be smaller? No.
- Screenshots and GIF taken with Playwright (script in the session scratchpad, not in the repo) from `/dev/kiosk` under `next dev`; the dev server was stopped.
