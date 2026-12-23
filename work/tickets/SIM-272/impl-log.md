## Attempt 1 — 2026-12-23

### Files touched
| File | Required because |
|---|---|
| `src/lib/pet-battle/sheet.ts` | `arenaButton` takes `here` and can return `go` |
| `src/lib/sprites/arena.ts` | `arenaStandTile` (target tile), `ArenaRect` |
| `src/lib/sprites/move-input.ts` | `MoveHandle.goNear`, `GoNear` |
| `src/ui/pet-battle/arena-approach.ts` (new) | the intent store: arrival, accepted write, drops |
| `src/ui/pet-battle/usePetBattle.ts` | wiring of the store, `press` for `go`, hidden page |
| `src/ui/checkin/usePositions.ts` | `onWritten` after an accepted write |
| `src/ui/pet-battle/battle-sync.ts` | numbers the reads; `refresh` returns the first number sent after the call (out of plan) |
| `src/ui/pet-battle/useRoomBattle.ts` | `snapshot.readNo`; `refresh` returns that number (out of plan) |
| `src/ui/checkin/CheckinPage.tsx` | wiring and the `role="status"` message |
| `src/ui/roomlayout/RoomMap.tsx` | `goNear`; button type |
| `src/ui/roomlayout/ArenaOverlay.tsx` | button type |
| `src/ui/copy/pet-battle.ts` | `map.go`, `map.walk` messages (D36) |
| `docs/spec-v1.md` | GAM-09 *Accept* and *Walking over* |
| `src/app/dev/pet-battle/PetBattleDemo.tsx` | the new hook options, for typecheck (out of plan) |

Line numbers were rechecked after #590; no conflict.

Deviations from the plan:
- `usePetBattle` also takes `arena` (the shown map has an arena), to tell "arena removed" (gone message) from any other
  layout change (failed message).
- Coordinator's change after the first pass (criterion 3 with the signal stream down): on arrival the store asks for
  one room read and opens the sheet only from a read sent after that moment. "Newer" is the read's number from
  `createBattleSync`, not a clock: the clock of a read says when it was received, so a read in flight would pass.
  No timer and no added loop; a failed read is followed by the reader's existing retries (0.5, 1, 2 s) and then by the
  next normal read.
- `usePetBattle` also takes `roomReadNo`, and `refreshRoom` now returns a number.
- `usePetBattle` exposes `notice`, `moved`, `written`, `refused`; no separate `walking` (it is `notice === "walking"`).

### Tests added / changed
- `sheet.test.ts` › "far but checked in: go, only on another member's open challenge"; "no go for the challenger, a
  fighter, a D86 account or a viewer not checked in here"
- `arena.test.ts` › the three `arenaStandTile:` tests
- `arena-approach.test.ts` (new) › every test named in the plan (some as `it.each`), plus "a changed map drops it, also
  after a reload that passed through no map"
- `arena-approach.test.ts` › "on arrival asks for one read; one in flight or older does not open", "the fresh read
  shows the challenge gone: the message, no sheet", "a failed read changes nothing; the next good one opens",
  "dropped while waiting for the fresh read" (four ways)
- `battle-sync.test.ts` › "numbers the reads: refresh names the first one sent after the call" (out of plan)
- `ArenaOverlay.test.tsx` › "go shows Accept with the walking label"
- `usePositions.test.ts` › "reports an accepted write, not a refused one or one of a left room"

### Checks (actual output summary)
- typecheck: `pnpm typecheck` exit 0; `pnpm check:layers` "2747 files, no violations"
- format:check: "All matched files use the correct format."
- test: Test Files 1078 passed, 1 skipped; Tests 11720 passed, 7 skipped (run again after the change)
- build: `pnpm build` exit 0 (run again after the change)
- db integration (`pnpm test:db`): not run (CI-only; no server or DB change)

### Browser checks
Scratch copy (`scratchpad/i272`), `next dev`, `reactStrictMode: true`, Playwright Chromium. The harness renders the
real `CheckinPage` (so its real wiring, `RoomMap`, `usePetBattle`, `usePositions`, `useRoomBattle`) with a faked
`fetch` with delays and a fake signal stream. No page errors or console errors were reported. B2 to B5 were run again
after the fresh-read change, with the stream and without it; B6, B8 and the extra checks too. B1 and B7 are from the
first pass (the change does not touch the button or the layout). The fake answers a room read with what it held when
the request arrived.

| Check | Result |
|---|---|
| B1 buttons | PASS. Far: "Accept: walk to the pet arena". Near: "Accept the pet battle challenge". Challenger, fighter, checked in elsewhere: none. Not checked in: the welcome card, no button. D86 account: not run in the browser (unit only). |
| B2 held POST (6 s) | PASS, both: no sheet while held, one sheet, one POST, no accept POST, one room read for the walk. With the sheet open no room read in 10 s; without the stream `/me` is polled as before. Closed: it did not come back (5 s, 35 s). Press during an own walk, double press: one POST, one read. |
| B3 challenge ends on the way | PASS, both (first pass without the stream failed; fixed): cancelled, expired, taken, replaced, arena removed, battles off give the gone message and no sheet, with one room read. A read in flight at arrival (sent before the cancel) is ignored: two reads, no sheet. Failed read on arrival: 4 reads (the existing retries), none in the next 5 s, then the next normal read opens the sheet (signal, or the 30 s poll). Hidden or a click while waiting: no sheet. |
| B4 other moves | With the stream: PASS during the walk and between arrival and the answer (click, arrow key, Back to my seat, check-out, seat move, room switch and back, hidden then shown, reload; other tab during the walk; `pagehide`). Other tab while the own POST is held: the sheet opens, the own write lands later and wins. **Without the stream, another tab move and a seat move (made elsewhere) are not dropped**: the page hears of them only at its 30 s poll, so the sheet opens. The rest passes. A dropped walk sends no extra room read. |
| B5 lost, refused, 429 | PASS, both. Lost and refused: message; the next press sends one more write and opens only after its answer and a fresh read. 429 with `Retry-After: 8`: waits, resends, opens. One room read per opened walk. |
| B6 keyboard | PASS. Tab, Enter walks; each message set once; focus on arrival is in the dialog body, a second Enter stakes nothing; Escape returns focus to the arena button. Held Enter: one POST, one sheet, no accept. Typing on arrival: Enter stakes nothing, focus returns to the field. The field was "Find a colleague", not chat (the fake did not produce a chat composer). |
| B7 sizes | **Partly fails**, see below. Button 44 px high, inside the map, label on one line and not clipped, no horizontal page scroll, in all 80 cases (390 and 1100; arena top, row 1, middle, bottom; fit, 0.6, 1, 3 in the small room; fit and 0.6 in a 28 x 20 room). |
| B8 reduced motion | PASS. The character jumps, the sheet opens after the POST answer, no animation running. |
| Extra | No reachable tile: message, no POST; a step clears it. Requests in 10 s after a drop or with the sheet open: only the existing polls (none with the stream up). |

B7 findings (the button's place is unchanged by this ticket; a near viewer gets the same place, checked at 390):
- At 390 px the music volume control covers the button when the arena is in the upper or middle part of the map
  (top right, row 1, middle), so a tap does not reach it at fit zoom; keyboard works, and panning works when the map
  is large enough to scroll. Far viewers now meet this too.
- The button overlaps the open board by 16 px (arena row 0) and 11 px (row 1) at fit zoom 0.3 (28 x 20 room, 390 px).
  SIM-266 recorded 2 to 8 px at 0.4. No overlap at 0.6 and above.
- At zoom 3 the message is below the fold (8 px at 390 x 844; more at 1100, where the harness has no app shell to
  bound the map height, so that number says little). On screen at every other zoom.
- Zoom 0.6 is not offered in the small room (clamped to the lowest allowed), so it was checked in the large one.

Not run: a lobby member (no seat) walking over, in the browser; real devices and a real server.

Screenshots and GIF (made-up names): `work/tickets/SIM-272/screenshots/` — `far-button.png`, `walking.png`,
`sheet.png`, `390-far-button.png`, `390-walking.png`, `390-sheet.png`, `walk.gif`.

### Out-of-plan files
`src/app/dev/pet-battle/PetBattleDemo.tsx` — it calls `usePetBattle`, which has new required options.

### Follow-ups (noticed, not done)
- Music volume control over the arena button at 390 px (SIM-266 position; SIM-273 changes the board, so look there).
- With the signal stream down, a seat move or a move from another tab is not heard of before the 30 s poll, so the
  sheet can open and the accept can answer `too_far` (nothing staked). The arrival could re-read presence and positions
  too.
- With the stream down and the arrival read failing, "Walking to the arena…" stays until the next poll (up to 30 s).
- A position POST that never answers leaves "Walking to the arena…" until the next move (no timer, as planned).
- The gone and no-spot messages stay until the next move, press, sheet or room change; a second "No free spot" press
  is not announced again (same text).
- `arenaStandTile` avoids resting positions only; a lobby member still on the spawn tile is not counted.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: +360 / -46 lines or so in 18 tracked files, plus 2 new files (`arena-approach.ts` 159, its test 227);
  about 400 product lines against the plan's estimate of 220.
