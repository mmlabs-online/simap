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

## SIM-287: room map

**Findings**
- The arena plugs in through `presenceView.arena {button, onPress, snapshot}` in `CheckinPage.tsx` (about lines 576-705), and `RoomMap.tsx` renders `ArenaBoard`, `ArenaAnnouncer` and `ArenaOverlay`.
- The `xidach` signal kind exists in `src/lib/realtime/signal.ts`, but `useRoomEvents` has no handler for it and the `refetch` ref has no entry.
- Cards are vector art via `paintCard` on a separate canvas at device resolution (`src/app/dev/xidach/XidachDemo.tsx`). Seven hands cover most of the table, with no room for names, range or results.

**Recommendations**
- **Wiring.** Add `onXidach` in `useRoomEvents` and call both reads there and in `onReady`. Add `presenceView.xidach`. Add `tableRect` like `arenaRect` using `XIDACH_TABLE_KEY`. Near = `kioskNearFor` with that rect. The room read is active when the table is placed.
- **Files.** `src/ui/roomlayout/XidachTableCards.tsx` (canvas), `XidachBoard.tsx` (names, range, results, state line, announcer), `XidachOverlay.tsx` (button), `src/lib/xidach/scene.ts` (pure: what is drawn per phase and viewer), `src/lib/sprites/xidach-board.ts` (placement). Keep `RoomMap.tsx` edits to mounting these.
- **Performance (VIS-05, AC4).**
  - Size the card canvas to the table's 96 × 80 sprite box, not the room.
  - Repaint only when the scene key, zoom or `devicePixelRatio` changes; no `requestAnimationFrame` loop and no map deal animation.
  - Return the same scene object for an unchanged poll, as `useArenaScene` does.
- **Layering.** Place the card canvas after the static canvas and before `WalkLayer`, so walkers are not covered by cards.
- **Hit testing and keyboard (AC1).** Canvas is `pointer-events-none` and `aria-hidden`. The only control is a real `<button data-map-xidach aria-haspopup="dialog">`, which `clickAction` already excludes from walking. Set it as `fallbackFocus`. `ArenaOverlay`'s 72 px width is too narrow for "Open a round", so write a separate component.
- **Board (AC2, AC3).** HTML text, not canvas, with a screen-reader equivalent of every hand at reveal. Add its rect to `SeatOverlay` `obstacles`. Render no bet or bank on the map at all, even for those allowed to see them.
- **Collisions.** A room can hold both arena and table: check board and button lift. `PetBattleHost`'s chip is `fixed bottom-center`, so an identical xì dách chip would sit on top of it.
- **Tests and demo.** `scene.ts` table tests (phase × viewer), board and button render tests, a `RoomMap` test that no button shows for a far member or grant account. Demo at `src/app/dev/xidach/map`: seven players, both fixtures, 1x/2x/4x, with a character standing below the table.

**Risks**
- `WalkLayer` redraws occluders in front of walkers and could paint the table over the cards. Verify with a walker beside the table.
- Characters on the static canvas below the table have heads overlapping the lower hands, which the card canvas would cover.
- Ranks at zoom 1 are very small, and fonts differ by OS; screenshots from Linux do not cover the Windows/macOS check in the ticket notes.

**Open questions**
- For `ux-architect`: board above or below the table on narrow screens, whether hands at reveal are also listed in the board, and whether the night tint covers cards.
- May the map show Join when `betCap` is absent or zero (bank fully covered)? With D260 other viewers cannot tell, so Join followed by a refusal is possible.
