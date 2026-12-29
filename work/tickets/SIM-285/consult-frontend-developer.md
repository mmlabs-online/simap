## Before planning (all three)

**Needed from SIM-284 (not in `src/lib/xidach/view.ts` or `src/server/xidach/read.ts` today)**
1. Both reads must return a finished round for the 10 s reveal, with `deadlineAt` = end of reveal. The room read selects only `betting|players|banker`. The `/me` read goes through `xidach_participants`, so check it still finds a just-finished round.
2. A per-caller "my hand has ended" key, sent only to the owner. Without it the sheet cannot hide Draw and Stand after Stand, or after a reload.
3. Result fields: each hand's kind/result and the viewer's net.
4. `GET /api/xidach/rounds/[id]`, or a "my last result" field. Without it, a member whose tab was hidden past the reveal, or whose round was cancelled, cannot be told what happened.
5. Deal and stand must be safe to re-send: a repeat answers the current round, or the UI treats `hand_ended` / already dealt as success.

**Ticket conflict:** SIM-285 AC4 ("the banker can deal") needs SIM-284's deal route, but SIM-285 depends only on SIM-283. Add the dependency, or move the Deal button to SIM-286.

**Shared state model (built in SIM-285, extended by SIM-286, wired by SIM-287)**
- **Two reads.** `useRoomXidach(api, roomId, {active, live})` is modelled on `src/ui/pet-battle/useRoomBattle.ts`, and the own-round read on `usePetBattle.ts`.
- **Reuse `createBattleSync` as is** (`src/ui/pet-battle/battle-sync.ts`). It is generic over `{serverNow}`, keeps one read in flight, and drops late answers on `stop()`. Also reuse `ownPollMs` / `FIGHTER_POLL_MS` (2 s), and `POSITIONS_POLL_MS` for viewers. Do not move or rename these pet files (R4).
- **Wake time.** `wakeAt` = `deadlineAt` for every state including the reveal; margin 250 ms for players, 1000 ms for viewers. The reads settle overdue rounds, so the refetch is what advances the round.
- **Stuck-round fallback.** After the 3 retries the sync stops waking, and with the stream live there is no poll. Keep a slow safety poll (about 10 s) while an own round is past its deadline.
- **Merge, never go backwards.** POST answers and reads can arrive out of order. For the same round id compare status rank, player count, total card count, then own-ended; use `serverNow` only as the tie-break. This goes in pure `src/lib/xidach/sheet.ts`.
- **Clock.** `clockFrom` on every read and POST answer, `useServerNow(clock, active, 250)` for the countdown. Never use `Date.now()` against `deadlineAt`.
- **Org switch.** `AuthGate.tsx` passes through `checking` and remounts by `Fragment key={generation}`, so hook state is safe. Keep no module-level cache, and key room snapshots by `roomId`. One gap: an async "lost open, so read `/me`, then cancel" chain can outlive the unmount and may run with the new org's token. After dispose, the flow must not start a new read-then-cancel.

## SIM-285: open and bet sheets

**Findings**
- `src/ui/pet-battle/battle-flow.ts` already solves close-during-request and lost-open-then-recover. `src/ui/points/request-id.ts` (`submitOutcome`, `nextRequestId`) is directly reusable.
- The open replay is keyed by banker and request id, the bet replay by member and request id. Both return the first write even if the amounts were since edited.
- `LotteryDialog` and `useServerNow` in `src/ui/gaming/` are the shell. Refusal texts already exist in `src/ui/copy/api.ts`.
- `src/ui/gaming/xidach-api.ts` is the settings API, so pick another name.
- D260 changes `betCap` visibility and the empty-round limit (code still says `max: 10`).

**Recommendations**
- **Files.**
  - `src/ui/xidach/`: `table-api.ts`, `round-flow.ts`, `useRoomXidach.ts`, `useXidach.ts`, `XidachHost.tsx`, and `OpenView`, `BetView`, `WaitingView`.
  - `src/lib/xidach/sheet.ts`: sheet kind, merge, wake time.
  - `src/ui/copy/xidach.ts`: add `xidachSheetCopy`.
  - No `CheckinPage`, `RoomMap` or `useRoomEvents` edits (those are SIM-287).
- **Request ids (AC4).** One open id per sheet, one bet id per round id. Keep it on an unknown outcome, and read `/me` before offering retry. If the round exists, show the server's terms, not the form values. Rotate the id if the replayed round is cancelled or finished.
- **Closing (AC5).** A banker's sheet with no bet cancels, including on page leave and `pagehide` as the battle flow does. `round_has_bets` leaves the round running and shows a return chip. A player's waiting state (needed too) never cancels.
- **`betCap`.** It may be absent even for a near member if the server has an older position. Refetch the room when the sheet opens and when near-ness turns true (walking sends no `xidach` signal). Render without the cap when absent, and use `cap` from 422 `bank_limit`.
- **Amounts (AC1, AC2).** Use `openRefusal` / `betRefusal` / `HOLD_MULTIPLIER` from lib for inline checks; the server still decides. State the loss as the bank (banker) or 2 × bet (player).
- **AC6.** Labelled `inputMode="numeric"` fields, errors linked with `aria-describedby`, countdown outside any live region.
- **Tests and demo.** Table tests for `sheet.ts`; a fake-API test of the flow (unknown outcome, close in flight, cancel versus first bet); view render tests as in `StakeViews.test.tsx`. Demo at `src/app/dev/xidach/sheets`, gated like the existing page, with fixtures built through `roundViewFor` so they match the real viewer filter.

**Risks:** A second hold is already blocked by the one-round-per-member constraint. The real UI risk is showing amounts that were not the ones held.

**Open questions:** Which ticket owns Deal (see above)? Should leaving the page cancel an empty round, as battles do, or only closing the sheet (the spec only says closing)?
