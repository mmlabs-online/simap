# Implementation log — SIM-220

## Attempt 1 (slice 1)

### Files touched
- `assets/art/derive/kiosk-lottery.json`, `assets/art/export/kiosk.lottery.png` (new): the Claude-drawn 32x48 kiosk (D138); required because the plan's art step.
- `public/sprites/office.png`, `office.json`: repacked with `pnpm sprites:pack --keep-atlas`; the frame stayed at x597 y111 32x48, anchor [0,-16], `meta.sources["kiosk.lottery"] = "export"`. `officeScene.ts` offsets did not move (test passes; file untouched); golden snapshots unchanged.
- `src/lib/sprites/kiosk.ts`: `KIOSK_HEADROOM`, `KIOSK_FACE`, `KIOSK_LED`, `KIOSK_LAMPS`, `KIOSK_BOARD`, `LED_COLOURS`. `LED_COLOURS` lives here (not in `led.ts`) because `check-tokens` allows hex colours only under `src/lib/sprites/**`; `led.ts` re-exports it.
- `src/lib/lottery/led.ts`, `kiosk-view.ts` (new): LED glyphs, compact jackpot, countdown, UTC+7 clock, `facePixels`, `boardPixels`; moment timeline, `nextMoment`, `digitsAt`, `countUp`, `lampsLit`, `kioskView`, `kioskViewKey`, `kioskTicking`.
- `src/ui/gaming/useKioskMoment.ts` (new), `src/ui/roomlayout/KioskDisplay.tsx` (new), `RoomMap.tsx` (`kiosk.display`, rendered before `SeatOverlay`), `src/ui/checkin/CheckinPage.tsx` (hook and `display`), `src/ui/copy/lottery.ts` (`kiosk.result`).
- `docs/art/style-guide.md`: "SiLoteri kiosk (SIM-220)" subsection.
- `work/tickets/SIM-220/kiosk-contact.png` (new): the review sheet for Ming (AC2), copy of `.cache/sprites/kiosk-contact.png`.

### Differences from the plan's assumptions of SIM-219
- Real names matched the plan: `useLotteryState` -> `snapshot { state, clock }`, `serverNowMs`, `newResult`, `panelMode`, `headlineDraw`, `list.kiosk` (footprint box), `PresenceMapProps.kiosk`. `Zoom` is exported from `@/lib/sprites/layout`, not `zoom`. `LotterySnapshot` is re-exported from `useLotteryState`. `drawPhase` was not needed (the countdown clamps at "0:00").
- `kiosk.winners(n)` copy function was not added: the plural is inlined in `kiosk.result`.
- The face canvas top is not clamped (only the board and bubble are), because clamping would misplace the LED.
- Board/bubble: when the kiosk is on the top row the bubble can overlap the kiosk (clamped to 0), as the plan says.

### Tests added
`src/lib/lottery/led.test.ts`, `kiosk-view.test.ts` (local fixtures: lib must not import ui), `src/ui/roomlayout/KioskDisplay.test.tsx`, `RoomMap.test.tsx` (kiosk display block), `src/ui/copy/lottery.test.ts`, `scripts/sprites/kiosk-art.test.ts` (writes the sheet), `committed-atlas.test.ts` (kiosk pin).

### Check results
- `pnpm format:check`: "All matched files use the correct format."
- `pnpm typecheck`: exit 0. `pnpm check:layers`: "check-layers: 2463 files, no violations".
- `pnpm test`: "Test Files 971 passed | 1 skipped (972); Tests 10003 passed | 7 skipped (10010)". (First run failed `check-tokens` on hex colours in `led.ts`; fixed by moving `LED_COLOURS` into `src/lib/sprites/kiosk.ts`.)
- `pnpm build`: exit 0.

### Out-of-plan files
- `work/tickets/SIM-220/impl-log.md` only (log). `src/lib/sprites/kiosk.ts` also holds `LED_COLOURS` (see above).

### Follow-ups
- Not verified in a browser (no display here): the Ming manual checks (two-device draw, 8 walkers, DevTools reduced motion) remain.
- SIM-220.2: winner confetti and prize bubble, buying pose.

### Scope self-check
Slice 1 only; no API, migration, or High-path change. AC2 (Ming approves the art) is open: review `work/tickets/SIM-220/kiosk-contact.png`.
