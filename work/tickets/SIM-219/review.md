## Attempt 1 — 2026-12-16
Verdict: PASS

Scope reviewed: slice 1 only (kiosk panel and shared lottery state layer). The My Portal → Cookies card is SIM-219.2 (split approved, ticket.md Notes).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 2454 files, no violations".
- `pnpm test` — exit 0, `Tests 9923 passed | 7 skipped (9930)` (matches impl-log).
- `pnpm build` — exit 0.
- `pnpm test:db` — not run (CI-only; no schema, SQL or server change in the diff).

### Acceptance criteria
- [x] Anyone viewing can open the panel; only a near, checked-in member sees Buy. Evidence: `src/lib/lottery/panel.test.ts › buyGate: every reason in order and the show case`, `› nearKiosk: 2 tiles in, 3 out …` (uses the same `isNearKiosk` rect `{w:1,h:1}` as `src/server/lottery/near.ts`); `KioskOverlay.test.tsx` (labelled button, click → onOpen, no kiosk → null); `RoomMap.test.tsx › the kiosk button renders only with presenceView.kiosk`; `LotteryPanel.test.tsx › Buy area only when gate shows; otherwise "Walk up to the kiosk to buy"`. Wiring read in `src/ui/checkin/CheckinPage.tsx:452-479, 509, 849-862`: overlay for every viewer of the kiosk room (`kioskHere`), viewer = own check-in room + near hint + super-admin flag. Server rechecks on buy (`too_far` etc. mapped in `lottery-buy-flow.ts`). See Issue 1 for an ordering weakness in the near hint.
- [x] Buying updates jackpot and my tickets for everyone viewing within a few seconds. Evidence: `lottery-sync.test.ts` (coalescing, 15 s poll only while not live and visible, boundary + 1 s re-reads, settling retries); `lottery-buy-flow.test.ts` (success refetches, clears the draft); `CheckinPage.tsx:206,213,259` wires `onLottery` and `onReady` to `lottery.refresh`; `useRoomEvents.ts:40` dispatches `lottery`; server signals the kiosk room on buy (`src/server/lottery/buy.ts:267`).
- [x] Keyboard and screen-reader accessible; works at 390 px. Evidence: `LotteryPanel.test.tsx › LotteryPanelView a11y` (labelled dialog, countdown `aria-hidden` + sr-only line, one polite region in the panel view), `› LotteryBuyForm` (labels, `inputmode`, `maxlength`, `aria-disabled` + `aria-describedby`), results rows as `<button aria-expanded aria-controls>`; `clock.test.ts › countdownCue`; dialog width `w-[calc(100%_-_2*var(--space-5))] max-w-md`, controls `min-h-11`, hashes `break-all`.

Ming verification after merge (carried to the PR):
- Buy as two members on two real devices in the kiosk room.
- The panel on a real phone (390 px class) and with a screen reader (VoiceOver or TalkBack): countdown not read every second, result read once.

### Issues
#### Issue 1 — 🟡 should-fix — correctness (near hint ordering)
- **Where**: `src/ui/checkin/CheckinPage.tsx:475-479` (reset effect) with `:460-468`.
- **Expected**: after checking in (or switching room) with the own character already resting within 2 tiles of the kiosk, Buy shows without moving.
- **Actual**: the reset effect `useEffect(() => { setLotteryOpen(false); setKioskNear(false); }, [roomId, steer])` is a passive effect of the parent, so it runs after RoomMap's `useLayoutEffect` that reports the rest tile in the same commit (`RoomMap.tsx:244-248`), and it overwrites the fresh `true` with `false`. The kiosk re-judge effect does not re-run because `kiosk.tileX/tileY` did not change. It likely heals when `useOwnSync` updates the motion and re-reports, but it relies on effect timing.
- **Fix instruction**: do not reset the boolean; derive it. Keep the last reported tile in state or the ref, and pass `near: steer && nearKiosk(ownTile, kiosk)` (or keep `setKioskNear` but drop `setKioskNear(false)` from the `[roomId, steer]` effect and guard with `steer` at the `viewer` prop). Optional for this ticket; SIM-220 touches the same wiring.

#### Issue 2 — 🟡 should-fix — a11y (plan deviation)
- **Where**: `src/ui/gaming/LotteryBuyForm.tsx` (success message `role="status"`).
- **Expected** (plan Approach 6): one polite live region carries cues, the new result and buy success.
- **Actual**: buy success is a second polite region inside the form (also noted by the implementer as a follow-up). Errors as `role="alert"` match the plan.
- **Fix instruction**: route the success text to the panel's `announce` region and render it in the form as plain text, or accept and record it as a follow-up.

### Rules (CLAUDE.md)
No violations found. R1: new UI imports only `@/lib/**` and `../` UI modules; `check:layers` clean. R3: no env or secrets. R4: file list matches the plan; `src/ui/gaming/lottery-fixtures.ts` is justified under Out-of-plan files (test DTO builders). No High path touched. R5: new logic has tests. R6/R7: no server or route change; the UI shows only the caller's DTO fields. D36: copy in `src/ui/copy/lottery.ts`; fun line re-exported from `gamingCopy`. D168: request id kept only on an unknown outcome (`lottery-buy-flow.ts`, tested).

### Blockers from review agents
None.

### Nits (do not block)
- `useLotteryBuy.ts`: while `override` (after `draw_closed`) is active, `held` is `[]` and `remaining` is `maxTickets`, so a member who already holds tickets in the next draw gets a server refusal instead of a disabled reason until the next state read (refetch is immediate, so the window is short).
- `ResultRow` re-computes `drawTimeLabel` every second via `serverMs`; harmless.

### Follow-ups (out of scope)
- In-browser "Check" of a result hash (plan Rejected list).
- Header cookie balance refresh right after a buy (plan Assumptions).
