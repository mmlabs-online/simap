Status: READY

# Plan — SIM-295: The tug-of-war machine on the room map (GAM-21), slice 1 of 2

> The ticket is larger than the 400-line guide, so it is split (*Split proposal*). The sections below plan **slice 1
> (SIM-295): what everyone sees**. Slice 2 (SIM-295.1: **Play** and the sheet) is settled under *Split proposal*.
> Line numbers are of the current checkout.

## Scope summary
`docs/spec-v1.md` GAM-21 (4538):
- *Play button* (4539): "On the near member's own screen **Play** floats on the nearest free machine. A busy machine shows who is playing." (button: slice 2)
- *On the map* (4545): "Everyone viewing the room sees the character facing the machine, the opponent on its screen, and for a few seconds a win ("Lan beat the buffalo!"). The rope is not shown live, a loss is not announced, and nothing lists plays later. Each start and end sends a data-free `tug` room signal (D93)."
- *Accessibility* (4550): "With reduced motion nothing shakes or flashes [...] The time and the result are announced once each".
- (4553): "The VIS-05 performance bar holds with the highest number of machines in the room, all in use. Words in `src/ui/copy/tug.ts` (D36)."

GAM-18 (4475): a room has "**several**, by default at most 10". GAM-20 *One at a time* (4525): "A machine takes one player at a time and is free again when the result arrives, or when the match time is over."

OQ-384: "a busy machine refuses others [...]; others see who". OQ-385: "any room [...] at most 10". D261 / ticket note: "a win shows for 5 seconds, also when it pays nothing; a match that ends without a win is not shown as a loss (GAM-21). No signal is sent when a match time runs out, so use the end time in the answer."

## Acceptance criteria → verification
| # | Criterion (ticket) | Slice | How the reviewer verifies it |
|---|---|---|---|
| 1 | Play only on the near member's own screen, on the nearest free machine, also side by side | 2 | See *Split proposal* |
| 2 | A busy machine shows who is playing and offers no Play button | 1 (who), 2 (no button) | `map-scene.test.ts`, `TugMachines.test.tsx`; `/dev/tug/map?state=busy` shows name and opponent on the screen |
| 3 | Everyone sees the opponent on the screen and a win for a few seconds; a loss is not announced | 1 | `map-scene.test.ts` (win ends at `at` + 5 s; a freed machine with no win shows nothing), `placement.tug.test.ts`, `TugMachines.test.tsx`; `?state=win` disappears by itself, `?state=loss` just frees the machine |
| 4 | Changes by the `tug` signal, and by the PRE-06 poll when the stream is down | 1 | `useRoomEvents.test.ts` › tug; `useRoomTug.test.ts` (poll `POSITIONS_POLL_MS` only while not live, refresh reads once); `CheckinPage` wiring read in the diff |
| 5 | The VIS-05 bar holds with 10 busy machines | 1 | `/dev/roommap-busy?tug=1` against the same page without it, 1x and 2x, same machine, 10 s window: p95 at most 1 ms higher; numbers in impl-log |

**How to see it before SIM-296.** `TUG_AVAILABLE` is false (`src/lib/tug/settings.ts:3`), so the real read answers `enabled: false` and nothing shows anywhere, production included. The reviewer uses `/dev/tug/map` under `next dev`, the real `RoomMap` and `useRoomTug` over a made-up read. Do not flip the constant in this ticket.

## Ming verification after merge
None for slice 1: nothing shows in production before SIM-296. (Slice 2 has device checks, listed there.)

## Files to create / modify
No High path (`.github/risk-tiers.yml`): nothing under `src/server/**` or `src/app/api/**` changes, no migration, no config. So no security review.

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/tug/map-scene.ts` + `.test.ts` | Create: what the map shows at a server instant | AC 2, 3, pure | No |
| `src/lib/sprites/tug-board.ts` + `.test.ts` | Create: machine boxes from the layout, screen keys, facing, placement of labels and win bubbles | AC 2, 3 | No |
| `src/lib/sprites/placement.ts` (art options 282-295; `frameOp` call 915) + new `placement.tug.test.ts` | New optional `tugScreens` | Opponent on the screen, with depth and masks right | No |
| `src/ui/tug/room-api.ts` + `.test.ts` | Create: `GET /api/tug?roomId=` as a `BattleResult<TugRoomState>` | Read (keeps `play-api.ts` untouched) | No |
| `src/ui/tug/useRoomTug.ts` + `.test.ts` | Create: read, refresh, fallback poll | AC 4 | No |
| `src/ui/roomlayout/useTugScene.ts` + `.test.ts` | Create: the scene, updated at its next end time | AC 3 | No |
| `src/ui/roomlayout/TugMachines.tsx` + `.test.tsx` | Create: name labels, win bubbles, hidden state lines, announcer | AC 2, 3 | No |
| `src/ui/roomlayout/RoomMap.tsx` | A few lines, step 6 | Mount | No |
| `src/ui/roomlayout/RoomMap.tug.test.tsx` | Create (not in `RoomMap.test.tsx`, which SIM-298 edits) | Wiring | No |
| `src/ui/checkin/useRoomEvents.ts` (9-47) + `.test.ts` | `onTug` | AC 4 | No |
| `src/ui/checkin/CheckinPage.tsx` (226-255, 292-309, after 656, 748-750) | Hook, signal, `presenceView.tug` | AC 4 | No |
| `src/ui/copy/tug.ts` | New export `tugMapCopy` at the end | Words (D36) | No |
| `src/app/dev/tug/map/{page.tsx,TugMapDemo.tsx,page.test.tsx}` | Create: `state` = free, busy, win, loss, off; `n` = 1-10; `zoom`; `names=long`; `near` | Screenshots and review | No |
| `src/app/dev/roommap-busy/{page.tsx,BusyRoomDemo.tsx,busy-fixture.ts}` | `?tug=1`: ten busy machines | AC 5 | No |
| `work/tickets/SIM-295/screenshots/*.png` | Create | PR body | No |

**Not touched:** `src/server/**`, `src/app/api/**`, `WalkLayer.tsx`, `move.ts`, `ownMove.ts`, `walk-path.ts`, `pet-follow.ts`, `move-input.ts`, the arena, kiosk and xì dách files.

## Data model / migration
None.

## API contract
None changed. The existing read is enough (`src/server/tug/read.ts:37-113`, `src/lib/tug/play.ts:63-81`):

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET (existing) | `/api/tug` | `roomId` | `TugRoomState`: `serverNow`, `enabled`, `pointsOn`, `eventRunning`, `machines[{x,y,player{memberId,name,opponent,until}}]`, `wins[{x,y,memberId,name,opponent,at}]` | 200, 400, 401/403, 404, 503 | signed-in member |

- Signal: the server already sends `tug` on start and result (`plays.ts:242`, `:328`) and `tug` is a known kind (`src/lib/realtime/signal.ts:13`). Only the client handler is missing.
- Machines are joined to the layout by tile (`x`, `y`); the server checks the same pair on a start.
- `POST /api/tug/plays` already enforces reach, one player per machine and one match per member (`plays.ts:155-195`).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `map-scene.test.ts` › busy | Player shown before `until`, gone at it without a new read; no player = free |
| › wins | Shown from `at` until `at` + `TUG_WIN_SHOW_MS`; newest one per machine; a win and a new player on one machine both kept; nothing for a freed machine without a win (a loss) |
| › off | `enabled: false` gives an empty scene, also with players and wins in the answer |
| › next end | `nextAt` is the earliest of all `until` and win ends; null when none |
| `tug-board.test.ts` › boxes | 2 x 1 per `machine.tug` fixture, 10 side by side, other fixtures ignored; a read for a tile with no machine is dropped |
| › facing | A standing, resting character near its machine turns to it (above, below, left, right); unchanged object when seated, on a sit spot, walking, far, or not a player |
| › placement | 10 machines in a row and in two adjacent rows at zoom 0.4, 1, 2, 4: labels never overlap each other sideways, stay in the map; narrow machine width hides the label; win bubbles avoid each other and `avoid`; a long Vietnamese name does not widen a box |
| `placement.tug.test.ts` | With `tugScreens` the machine at that tile uses `machine.tug.on.<opponent>`, its neighbour stays free; occluders follow; without the option the list is as before; a missing frame falls back to `machine.tug` |
| `room-api.test.ts` | Good answer with timing; bad shape, error status, thrown fetch never throw |
| `useRoomTug.test.ts` | No read without a machine; poll only while not live; another room's answer is not shown; a failed read keeps the last |
| `useTugScene.test.ts` | Same object for an unchanged read; updates at `nextAt` on the server's clock (device clock wrong) |
| `TugMachines.test.tsx` | Label text and `aria-hidden`; one state line per busy machine with name and opponent; a win is announced once, not again on a re-read, not for wins present at first load; empty name shows the unnamed word |
| `RoomMap.tug.test.tsx` | Nothing without `presenceView.tug`, with another room's snapshot or when off; labels become tag obstacles |
| `useRoomEvents.test.ts` › tug | Calls only `onTug`; nothing when absent |
| `dev/tug/map/page.test.tsx` | Production and test mode call `notFound` |

## Approach
1. **Scene (pure).** `tugMapScene(state, serverMs)` returns `{ busy, wins, nextAt }`. It is empty when `enabled` is false (default 1). Points off or the event ranking do not hide a running play (GAM-18 *Stopping*: it finishes).
2. **Read.** `useRoomTug(api, roomId, { active, live, layoutVersion })` follows `useRoomXidach.ts:35-85`: `createBattleSync` (`ui/pet-battle/battle-sync.ts`, imported, not changed), `wakeAt: () => null`, `setPoll(live ? null : POSITIONS_POLL_MS)`, a re-read when visible again and when `layoutVersion` changes. It returns `{ snapshot: { roomId, state, clock } | null, refresh }`. `active` = the shown room's layout has a `machine.tug`.
3. **End times.** `useTugScene` computes the scene with `serverNowMs(clock, performance.now())` and sets one `setTimeout` to `nextAt`; it recomputes on `visibilitychange`. No interval, no frame loop, no extra request.
4. **Screen art.** `buildDrawList` gets `tugScreens?: ReadonlyMap<"x,y", TugOpponentId>`. In `emitItem`, only the `frameOp` call changes key, to `tugMachineBusyKey(opponent)` when the manifest has it. The frames are in the atlas since SIM-291. No overlay canvas, so walkers in front and behind stay correct.
5. **Facing (viewer side).** The server stores no direction (`ownMove.ts:249`), so every viewer derives it: for each busy machine, the character whose `who.seed` is `player.memberId` is drawn with `rest.dir` towards the machine (`kioskFaceDir`, `lib/lottery/panel.ts:74`). Only a standing character at rest near it; a seated one keeps its seat pose. This changes what is passed to `WalkLayer`, never the stores, and writes nothing.
6. **`RoomMap.tsx`, small edits only:**
   - `PresenceMapProps.tug?: { snapshot }` beside `xidach` (215-222).
   - `useTugScene` after `useXidachScene` (625); `tugScreens` into `buildDrawList` (644-671), keyed by a string so the list rebuilds only when a screen changes.
   - After the arena, kiosk and jukebox boxes are known (828-864): `tugBoxes(...)`. Those boxes go into its `avoid`, and its result goes into the xì dách `avoid`, `obstacles` (889) and `followStore.current.avoid.boxes` (890). The `avoid` list is built only when there is a table today: build it also when there is a machine.
   - `own={...}` and `remote={...}` of `WalkLayer` (1016, 1019) take the faced motions from one memo.
   - Mount `<TugMachines>` next to the xì dách block (1104-1117).
7. **Labels and wins** (`TugMachines`, all `pointer-events-none`, `z-20`):
   - **Busy:** the player's name on a pill above the machine art, cut with an ellipsis. Its width is at most the gap to the next machine, so neighbours never overlap sideways. Under 40 px of room it is not drawn (default 5). The opponent is on the screen.
   - **Win:** "Lan beat the buffalo!" above the machine for 5 s, the name cut first, at most 180 px, moved up when it would overlap another box. Drawn over labels.
   - A label or bubble is `aria-hidden`. `sr-only` lines say "Tug-of-war machine: Lan is playing the buffalo." and are not live (10 machines would talk all the time). One `role="status"` announces each new win once, keyed `tug:<room>` (as the xì dách announcer, 1113).
   - No animation at all, so reduced motion needs no branch.
8. **`CheckinPage.tsx`:** `tugApi`, `useRoomTug`, `refetch.current.tug` (on `tug` and on ready), `presenceView.tug` when the room has a machine. Nothing else.
9. **Demo, screenshots, checks.** Screenshots: busy (five opponents), win, 10 machines at 1x, long names with neighbours, 390 px, reduced motion. Run all Checks and record the busy-room numbers.

**Rules.** R1: scene and geometry are in `lib`; `ui` imports no server code. R2, R3, R6, R7: no server change; the map shows only what the room read returns (no loss, seed or play id). R4: nothing outside the table. D36: words in `copy/tug.ts`.

## Specialist input used
None (no consult files for this ticket).

## Assumptions
- **Defaults Ming should see in the PR (slice 1):**
  1. With the game off nothing shows, also not a play that was running when the Admin switched it off (it still finishes and pays).
  2. A match that runs out without a result frees the machine silently at its end time.
  3. With the live connection down, others see a busy machine up to 30 s late and usually miss the 5 s win.
  4. A player standing near the machine is drawn facing it; a player sitting on a seat is not turned.
  5. Zoomed far out, the name label is left off; the screen art and name tags remain.
  6. An org that uploaded its own picture for the machine would see no opponent on the screen.
- A machine's footprint is 2 x 1 and not rotated (GAM-18).
- **SIM-298 (IN_PROGRESS, another session).** Its plan on `origin/claude/beautiful-maxwell-pskw4c` **could not be read** (the planner has no shell; only the ref is here, and this checkout has just its `ticket.md`). The implementer or orchestrator must run `git show origin/claude/beautiful-maxwell-pskw4c:work/tickets/SIM-298/plan.md` and check the list below before editing.
- **Likely conflicts for whichever merges second** (from SIM-298's ticket, not its plan):
  | File | This ticket | SIM-298 probably | Resolve |
  |---|---|---|---|
  | `RoomMap.tsx` | step 6 (props, draw list options and deps, boxes, `WalkLayer` `own`/`remote`) | scene click, standing pose, pet | Keep both; re-apply the small edits |
  | `CheckinPage.tsx` | step 8 | scene props, "full" text, positions | Keep both |
  | `placement.ts` | `tugScreens` | backdrop order, spots | Keep both; rerun golden tests, never update the snapshot to hide a difference |
  | `dev/roommap-busy/**` | `?tug=1` | possibly | Keep both |
  | Standing pose | facing turns standing characters | scene members face the viewer | A scene spot is a sit-like held spot: `facing` must skip it. Add a test at rebase if a machine is within 2 tiles |
- SIM-303 and SIM-304 edit the same map code later; one map ticket at a time.

## Blocking questions
None.

## Split proposal
Estimate for the whole ticket: about 650 production lines, 250 demo lines, 700 test lines. That is over the guide, so two PRs (as SIM-294 and SIM-294.1):
- **SIM-295 (this plan):** what everyone sees. Criteria 3, 4, 5 and the "who is playing" half of 2. About 420 production lines.
- **SIM-295.1:** **Play** and the sheet. Criteria 1 and the "no button" half of 2. About 230 production lines. SIM-296 must then depend on SIM-295.1 too.

### SIM-295.1, settled now
**Files** (no High path, no server change):
| File | Change |
|---|---|
| `src/lib/tug/map-scene.ts` + test | `playMachine({ tile, machines, state, scene, ownMemberId })` |
| `src/lib/sprites/tug-board.ts` + test | Place of the button |
| `src/ui/roomlayout/TugPlayButton.tsx` + test | Create |
| `src/ui/tug/TugSheet.tsx` + test | Create: `useTug` + `TugHost` + art, `open(target)` through a ref |
| `src/ui/tug/TugHost.tsx` (81-88) | `fallbackFocus={["[data-map-tug]", "[data-map-frame]"]}`; today it falls back to the kiosk button (`LotteryDialog.tsx:57`) |
| `RoomMap.tsx`, `CheckinPage.tsx` | Button mount; chosen machine; `TugSheet` |
| `dev/tug/map` | Play with `createDemoTugApi` (`app/dev/tug/demo-server.ts`) |

**Which machine.** Only when `steer`, not a super admin, the read is for this room, `enabled` and `pointsOn`, and the own member plays on no machine. Candidates are free machines within reach of the own rounded tile (`isNearKiosk`, `lib/lottery/near.ts:16`, the server's rule; near as `kioskNearFor`). Order: smallest tile distance to the footprint, then smallest distance to its centre, then upper row, then left. One button, one DOM element that moves.

**Changes under the button.** When its machine becomes busy it moves to the next free machine in reach, else goes; if it had focus and goes, focus moves to the map frame. A press that loses the race gets 409 `machine_busy` in the sheet, fee not taken. The press captures room and tile; nothing changes the target while the sheet is open.

**Competing for the place.** Kiosk **Buy**, arena **Battle**, xì dách label and button, jukebox art, seat **Move here** tags, name and follow tags. The button (64 x 44, above the machine art) is placed first among machine boxes, avoiding arena, kiosk and jukebox; machine labels, xì dách and tags avoid it. It is a real `<button>` (`aria-haspopup="dialog"`, visible "Play", name "Play tug-of-war", `data-map-tug`), so a press starts no walk. Enter and Space work.

**Mounting `TugHost`.** `<TugSheet key={owner} />` is the **first child in all three returns** of `CheckinPage` (859-873, 877-897, 1007-1186), so React keeps the one instance across them and never moves the dialog. One only. `owner` = `session.orgId` + `session.email`; do **not** use `ownMemberId`, which comes from the chat read and can be null during a room change, remounting the sheet and losing the match. Not keyed by room. Art: `useAtlas` / `useWornSheets` and `useMyCharacter(apiFetch, open)` inside `TugSheet`.

**While the sheet is open.** It is a modal dialog: the map takes no clicks, arrow keys walk only when the map frame has focus (`useKeySteer.ts:47-58`), and Space is captured by `useTug`. A walk already started goes on. The server checks distance and check-in only at the start (`plays.ts:247-248`), so nothing that moves the character afterwards can spoil a match. Xì dách and cookie pop-ups do not open over an open dialog (`useXidach.ts:45`, `CookieCelebrationProvider.tsx:135`); the implementer greps the other `showModal` users for one that opens by itself.

**Walking away, another room, a result on the way.** `tugResultSender` is module-wide, so a result keeps being sent after the sheet closes or the member changes room, and the next **Play** of the same owner shows it first (`play-flow.ts:305-312`). On closing, and when a match starts or ends, call `roomTug.refresh()`.

**Focus after closing.** The Play button that opened it, else the current Play button, else the map frame (arrow keys walk).

**Tests.** Nearest machine: 1, 3 side by side, ties, busy nearest, all busy, out of reach, own match, off, points off; button rendering and focus; `TugSheet` keeps a match when `ownMemberId` and the room change; page wiring read in the diff. Manual: 390 px, keyboard walk-through.

**Defaults for Ming (add to that PR).**
- Ties: the machine whose centre is closest, then upper, then left.
- No **Play** while your own match runs.
- During an event ranking **Play** still shows and the sheet says why it cannot start (GAM-18: "the section and the machine say so").
- A match ends without asking if the browser's Back goes to another page; reload and close already warn. Changing room on the same page keeps it.

**Ming after SIM-296, real devices** (notes of the SIM-294.1 review): Android Back during a match asks and does not end it, also twice; on iOS Safari tapping and holding never zoom or scroll, and an edge swipe is checked; a screen reader reads the button, the busy state and one result.
