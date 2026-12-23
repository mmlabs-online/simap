Status: READY

# Plan — SIM-272: Accept a pet battle from across the room by walking to the arena (GAM-09)

## In short
A checked-in member far from the arena sees **Accept** on another member's open challenge. A press walks their
character to the nearest free tile within 2 tiles of the arena. The accept sheet opens when the character has arrived
**and** the server has answered the position write. Any other move, or the end of the challenge, drops the intent.
No server, API or schema change. Second in the batch (BUG-047, SIM-272, SIM-273).

## Scope summary
- D245 (1): "a checked-in member far from the arena can press the button on an open challenge; their character walks to
  the arena and the accept sheet opens there; the 2-tile rule stays (SIM-272)". Ming: "lời thách đấu sẽ hiện ngay cả
  khi không đứng gần"; "Bấm để đi tới sàn".
- `docs/spec-v1.md` §6 GAM-09 *Where*: "To open or accept a challenge a member needs an active check-in in the arena's
  room and their own character within 2 tiles of the arena, by the GAM-03 *Where* rule. The server checks this at both
  steps". *Accept*: "Another near member sees **Accept** and confirms the same stake".
- PRE-09 walking rules (grid, sit spots, reduced motion jump) and PRE-16 (lobby members walk too).

**Spec text** (`docs/spec-v1.md`, GAM-09)
- *Accept*: replace "Another near member sees **Accept** and confirms the same stake" with "Another checked-in member of
  the room sees **Accept** and, once near, confirms the same stake". The rest is unchanged.
- New bullet after *Accept*:
  > - [ ] **Walking over** (D245). From anywhere in the arena's room, **Accept** walks the member's own character to the
  >   nearest free tile within 2 tiles of the arena that they can reach. The accept sheet opens when the character has
  >   arrived and the server has the new position; nothing is staked before the member confirms. Another walk or step,
  >   a check-out, move or room change, or a hidden page drops it, and no sheet opens. If the challenge ends on the way,
  >   or no free tile can be reached, a message says so. **Battle** still shows only near the arena.

**How it works today (read in the code)**
- A walk writes its destination when it **starts** (`ownMove.ts:129-137`, `onDestination` to `positions.write`), and
  the server measures from that entry (`lib/lottery/near.ts:24-35`).
- `near` comes from the **drawn** tile (`CheckinPage.tsx:536-588`), so it turns true in mid-walk.
- The page does not learn when a write is accepted: `positions.own.ack` changes only with a later read
  (`usePositions.ts:74, 98, 185-186`), up to 30 s with the stream down. A new callback is needed.
- A refused or lost write already calls `onRefused` (`position-queue.ts:47-59`); a 429 keeps the write and sends it
  again after `Retry-After`.

**Behaviour**
- *Button*: `arenaButton` gets `here` (checked in to the shown room, the `steer` flag) and returns `"go"` when the
  member is here, not near, and another member's challenge is open. Visible text stays **Accept**; the accessible name
  is "Accept: walk to the pet arena". Near: `"accept"` as today. **Battle**: near only.
- *Target tile*: a free standing tile (`walkTarget` kind `free`: never a seat spot or sit spot) within Chebyshev
  distance `KIOSK_REACH` of the arena, reachable by `pathTo`. Shortest path wins, ties row-major. Tiles where another
  member's position rests are used only if no other tile qualifies. A seated or sofa-sitting member stands up through
  the normal walk; a lobby member walks from the spawn tile or where they are.
- *Opens*: drawn own tile equals the target in this room, **and** the latest write is that tile and was accepted,
  **and** the same challenge is still open. No timer. Then `show({kind: "accept"})`, as today.
- *Dropped silently*: another click, arrow key or **Back to my seat** (a different destination is written); a move from
  another tab; check-out, seat or room move, room change; page hidden; another pet battle sheet; the member now has a
  live battle. A reload loses it (memory only). A click on the target itself keeps it; Escape only skips the animation.
- *Dropped with a message*: challenge gone, taken or replaced by another id (reuse `sheet.ended.gone`: "That challenge
  is no longer open. No cookies were taken."); arena removed or battles off (same message); no reachable tile ("No free
  spot by the arena. Try again in a moment."); write refused or lost, or the layout changed ("Couldn't move you to the
  arena. Press Accept again."). While walking: "Walking to the arena…". A failing room read (`room === null`) waits.
- *After a failed write* the character may already look near. The next **Accept** sends the same tile again and opens
  only after it is accepted, so the member is not left with a sheet that answers `too_far`.
- A second press while walking does nothing.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A checked-in member anywhere in the room sees a button on another member's open challenge; near it is **Accept** as today | `sheet.test.ts` "far but checked in: go, only on another member's open challenge"; `ArenaOverlay.test.tsx` "go shows Accept with the walking label"; browser check B1 |
| 2 | Far press walks and opens the sheet on arrival; nothing staked before confirm | `arena-approach.test.ts` "opens once, after both arrival and the accepted write, in either order"; B2 (no sheet while the position POST is held; no accept POST before the confirm press) |
| 3 | Challenge ends on the way: no sheet, the member sees why | `arena-approach.test.ts` "challenge gone or replaced: dropped with the gone message"; B3 |
| 4 | Walking elsewhere: no sheet. No reachable tile: clear message | `arena-approach.test.ts` "another destination drops it silently"; `arena.test.ts` "null when nothing within 2 tiles can be reached"; B4, B5 |
| 5 | Challenger, a member in a battle, and members not checked in here get no button | `sheet.test.ts` "no go for the challenger, a fighter, a D86 account or a viewer not checked in here" |
| 6 | Keyboard, 390 px, reduced motion | B6, B7, B8 |

**Browser checks** (scratch copy, `next dev` with Strict Mode, real `RoomMap`, `usePetBattle`, `usePositions` and
`useRoomBattle` with the same wiring as `CheckinPage`, `fetch` faked with delays, as in the SIM-265 and SIM-266
reviews). The unit tests cannot see the wiring.
- **B1** far, near, challenger, fighter, not checked in: the right button or none.
- **B2** position POST held 3 s: no sheet until it answers, then exactly one, with and without the positions signal and
  room signals. Press during an own walk to the same tile. Double press. Close the sheet: it does not come back.
- **B3** during the walk the challenge is cancelled, expires, is accepted by another, is replaced; the arena is
  removed: message, no sheet, the new button works. Failing room reads: still waits, then resolves.
- **B4** during the walk, and between arrival and the POST answer: click elsewhere, arrow key, **Back to my seat**,
  other tab move, check-out, room switch and back, seat move, hidden then shown, reload. No sheet at any later time.
- **B5** POST lost, refused, 429: message or wait; the retry press sends one write and opens only after it.
- **B6** Tab to the button, Enter: walk; the status is announced once; on arrival focus is in the dialog and not on the
  confirm button (a second Enter stakes nothing); closing returns focus to the arena button. Arrival while typing in
  chat: Enter does not stake.
- **B7** 390 and 1100 px, fit zoom and 0.6, 1, 3, arena at the top, bottom and between, far checked-in viewer: the
  button stays off the open board (known exception from SIM-266: 2 to 8 px at zoom 0.4, arena row 0 or 1), is inside
  the map and at least 44 px high, **Accept** is not clipped, the message is on screen, no horizontal page scroll.
- **B8** `prefers-reduced-motion`: the character jumps, the sheet opens after the POST answer, no animation added.

Screenshots for the PR (far button, walking message, sheet at the arena, 390 px) and a GIF of the walk come from this
harness, committed under `work/tickets/SIM-272/screenshots/`.

## Ming verification after merge
- Two signed-in members on real devices, one far from the arena: press **Accept**, arrive, confirm; the match starts.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/pet-battle/sheet.ts` (120-134) | `arenaButton` takes `here`, returns `"battle" \| "accept" \| "go" \| null` | button rule | no |
| `src/lib/sprites/arena.ts` | pure `arenaStandTile(grid, arena, from, avoid, who)`; uses `chebyshevToRect`, `KIOSK_REACH`, `walkTarget`, `pathTo` | target tile | no |
| `src/lib/sprites/move-input.ts` (18-22) | `MoveHandle.goNear(rect, avoid)` returns the tile, or a reason | the page needs the chosen tile | no |
| `src/ui/pet-battle/arena-approach.ts` (new) | the intent as a plain store, no React, like `battle-flow.ts` | testable arrival and cancel rules | no |
| `src/ui/pet-battle/usePetBattle.ts` | new options `here`, `seatId`, `ownTile`, `layoutKey`, `walk`, `send`; `press` handles `"go"`; drop on hidden page, room change or another sheet; expose `moved`, `written`, `refused`, `walking`, `notice` | wiring | no |
| `src/ui/checkin/usePositions.ts` | `onWritten(w)` after an accepted write (next to `onRefused`, lines 50, 96-108, 167-191) | "server has the position" | no |
| `src/ui/checkin/CheckinPage.tsx` | call `written` and `refused` from `usePositions`, `moved` from `onDestination` and from `ownRemote`; `walk` through `moveHandle`; message in the `notice` slot (908-914) as a persistent `role="status"` (`sr-only` when empty) | wiring | no |
| `src/ui/roomlayout/RoomMap.tsx` (194-200, 445-468) | button type gets `"go"`; fill `goNear` from the grid and own motion (start tile as in `spotTaken`), then send the normal `goto` intent | handle | no |
| `src/ui/roomlayout/ArenaOverlay.tsx` | button type gets `"go"` | label | no |
| `src/ui/copy/pet-battle.ts` | `map.go` (text "Accept", label "Accept: walk to the pet arena") and the three walk messages | D36 | no |
| `docs/spec-v1.md` | the two GAM-09 edits above | scope | no |
| `src/lib/pet-battle/sheet.test.ts`, `src/lib/sprites/arena.test.ts`, `src/ui/pet-battle/arena-approach.test.ts` (new), `src/ui/roomlayout/ArenaOverlay.test.tsx`, `src/ui/checkin/usePositions.test.ts` | tests below | R5 | no |

`arena-board.ts` is **not** changed: `RoomMap.tsx:761-770` already reserves room for any non-null button, and the
button lift applies to it. A far checked-in viewer now gets the same board place as a near one, so the open board no
longer moves when they walk up. `walk-path.ts` needs no change.

## Data model / migration
None.

## API contract
None. The existing position write and accept routes and the 2-tile check are unchanged.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `sheet.test.ts` › "far but checked in: go, only on another member's open challenge" | free, running and finished give null when far |
| `sheet.test.ts` › "no go for the challenger, a fighter, a D86 account or a viewer not checked in here" | criterion 5 |
| `arena.test.ts` › "arenaStandTile: the shortest reachable free tile within 2 tiles" | reach on both axes, tie order |
| `arena.test.ts` › "arenaStandTile: never a seat spot or sit spot, occupied tiles only as a last resort" | taken tiles |
| `arena.test.ts` › "arenaStandTile: null when nothing within 2 tiles can be reached" | walled arena |
| `arena-approach.test.ts` › "opens once, after both arrival and the accepted write, in either order" | arrival |
| `arena-approach.test.ts` › "a write accepted for another tile does not confirm" | latest-wins queue |
| `arena-approach.test.ts` › "no write from the walk (already heading there): sends one" | press during own walk |
| `arena-approach.test.ts` › "another destination drops it silently" | click, step, seat, other tab |
| `arena-approach.test.ts` › "seat, room, hidden or another sheet drops it" | cancel list |
| `arena-approach.test.ts` › "challenge gone or replaced: dropped with the gone message; an unknown room read waits" | criterion 3 |
| `arena-approach.test.ts` › "refused or lost write: message; the next press sends it again and waits" | failed write |
| `ArenaOverlay.test.tsx` › "go shows Accept with the walking label" | name contains the visible text |
| `usePositions.test.ts` › "reports an accepted write, not a refused one or one of a left room" | `onWritten` |

## Approach
1. Pure rules first: `arenaButton`, `arenaStandTile`, `arena-approach.ts`, each with tests.
2. `onWritten`, then `goNear`, then `usePetBattle` and `CheckinPage`. `goNear` writes synchronously through
   `onDestination`; the intent is recorded after it, and sends the write itself only if the latest one is not that tile
   or failed.
3. `CheckinPage` calls into the battle hook from callbacks declared before it, through a ref (as `refetch`, line 215).
4. Spec, copy, browser checks, screenshots.
5. R1 holds (ui and lib only); R3, R6, R7 untouched.

Estimate: about 220 product lines and 220 test lines, one implement and review cycle.

## Specialist input used
None (fast lane).

## Assumptions
- Builds on BUG-047 (first in the batch): it changes only `cancel()` in `battle-flow.ts`, which this ticket does not
  edit.
- SIM-270 is merged; SIM-266 is merged.
- SIM-273 (next) also edits `RoomMap.tsx` and the board (`arena-board.ts`, smaller board). It builds on this branch;
  B7 must be run again with its board size. `copy/pet-battle.ts` and `docs/spec-v1.md` are also shared.
- `ownTile` and `onListenerTile` are reported only while the member can steer, which is when `"go"` can show.
- Opening another dialog (seat, music, lottery) does not drop the walk; only the listed events do.
- A near member who presses **Accept** with no failed write gets the sheet at once, as today.

## Blocking questions
None. Non-blocking questions for Ming:

1. Button text when far. Default: **Accept**, the same as near (it fits the 72 px button); screen readers hear
   "Accept: walk to the pet arena".
2. The page is hidden (tab switch, phone locked) during the walk. Default: drop it, so no sheet appears later.
3. Where to stand. Default: a free standing tile only, never a sofa or chair, preferring one nobody stands on.
4. The member is typing in chat when they arrive. Default: the sheet opens anyway and takes focus; Enter cannot stake.

## Split proposal
None.
