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

## SIM-286: play sheet and reveal

**Findings**
- The match pattern is `PetBattleHost.tsx`: focus recovery, the `saidKeys` announce-once set, `scrimCloses` off during play.
- `PlayingCard` sizes are `CARD_SHEET_W` 65 and `CARD_SHEET_SMALL_W` 45. Five cards are 341 px and 241 px.
- `allowedActions` / `evaluateHand` in `src/lib/xidach/rules.ts` give the total and the disabled reasons from own cards. `createPlayFlow` is shaped around battle moves and is not worth generalising.

**Recommendations**
- **Files.** `PlayView.tsx`, `RevealView.tsx`, `HandRow.tsx`, `round-play.ts` (draw, stand, deal), `src/lib/xidach/announce.ts`, extending `XidachHost`.
- **Draw (D168).** Send `cardCount` = cards held at press, one request at a time. On an unknown outcome, refetch. Retry only with the same count, never an automatically incremented one. If the refetch shows one more card, the draw landed.
- **Keep the reveal.** Retain the last finished round locally until the member closes it; the server drops it after 10 s while they may still be reading.
- **Keyboard (AC2, AC5).** A disabled button loses focus. Use `aria-disabled` with a no-op and a visible reason, or move focus deliberately.
- **Announcements (AC5).** Keys `roundId:card:n` and `roundId:result`, one polite region. Cards get `label` text with the suit name. Do not re-read the whole hand on resume or on polls.
- **390 px (AC5).** 341 px leaves almost no padding inside a dialog. Verify it, and allow the own hand to shrink or overlap. Name goes on its own line above each small hand. The reveal with seven rows will scroll, so put the viewer's own cookie result at the top.
- **Reduced motion (AC4).** Static by default; add any deal or flip only behind `motion-safe`.
- **Privacy.** Render others only from `cardCount` until `finished`. A test should assert no card face appears for others in each pre-reveal fixture, for banker and player.
- **Tests and demo.** Phase × role view tests, a fake-API draw-retry test, announce-once tests. Extend the sheets demo with 1 and 6 players, phase switches and a stepping fake clock.

**Risks:** Requirements 1 to 4 above block AC1, AC3 and AC4. A dialog that auto-opens on resume can stack with an open pet battle sheet; show the chip instead when another dialog is open.

**Open questions:** If a member missed the reveal, is a result view on return required, or is points history enough?
