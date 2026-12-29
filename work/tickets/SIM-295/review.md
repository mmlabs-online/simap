# SIM-295: review

## Attempt 1 — 2026-12-29
Verdict: REWORK

One blocker: at the zoom the map opens at, the player's own name tag hides the opponent on the screen. The rest of the
slice is sound.

### Checks (run by reviewer)
- `pnpm format:check` — pass
- `pnpm typecheck && pnpm check:layers` — pass
- `pnpm test` — 1172 files passed, 1 skipped; 12852 tests passed, 7 skipped; one run, no time-out. Matches impl-log.
- `pnpm build` — pass; `check:dev-bundle` clean
- `pnpm test:db` — not run (nothing under `src/server` changes)

### Acceptance criteria
- [x] A busy machine shows who is playing — `map-scene.test.ts`, `TugMachines.test.tsx`; name pill, or the player's name
  tag where the pill is left off (zoomed out).
- [ ] Everyone sees the opponent on the screen and, for a few seconds, a win; a loss is not announced — FAILED for the
  opponent, see Issue 1. Win (5 s, then gone) and loss (nothing said) are met: `map-scene.test.ts`,
  `useTugScene.test.ts`, `TugAnnouncer.test.ts`.
- [x] Changes arrive by the `tug` signal, and by the poll when the stream is down — `useRoomEvents.test.ts`,
  `useRoomTug.test.ts`; `CheckinPage` wiring read in the diff (signal, ready, `live`, `active`, `presenceView.tug`).
- [x] VIS-05 with 10 busy machines — met at 1x. At 2x frame time cannot be judged here, but the machines add no
  measurable work per frame (*Performance* below).

### Issues
#### Issue 1 — 🔴 blocker — acceptance criterion 2 (opponent hidden at the opening zoom)
- **Where**: `src/ui/roomlayout/RoomMap.tsx`, `followStore.current.avoid` (about line 944); `src/lib/sprites/follow.ts`
  `tagBottom`.
- **Expected**: GAM-21: "Everyone viewing the room sees ... the opponent on its screen". The check-in map opens at the fit
  zoom (D91), often below 1.0x: always for a room wider than its frame, so nearly every room at 390 px.
- **Actual**: a player one tile below the machine, the normal place, has a 22 px name tag over the screen. Share of the
  opponent's face covered by tags, measured on `/dev/tug/map` in Chromium:

  | Zoom | 0.5 | 0.6 | 0.7 | 0.8 | 1 | 1.2 and up |
  |---|---|---|---|---|---|---|
  | Covered | 100% | 100% | 100% | 59 to 70% | 10 to 23% | 0% |

  At 1x (`ten-machines-1x.png`) the animal can still be told. At 0.7 and below a colleague sees who plays, not against
  whom, and nothing else visible says it.
- **How `origin/main` treats this**: arena and xì dách put their information in HTML boards of a fixed size at every zoom,
  and tags give way to the xì dách label and button (a lifted tag also clears the cards). The kiosk art gets no such
  protection. The machine is the only game whose sole visible information is small art under the player's tag.
- **Fix instruction**:
  1. Add the screen of each **busy** machine (art x 9 to 33, y 10 to 29; constants in `tug-board.ts`) as a box in
     `followStore.current.avoid.boxes`. Not in `over`, which never lifts a tag by itself. The impl-log expects a lifted
     tag to land on the pill; it does not, because `tagBottom` goes on past every box and ends above the pill. I tried
     this as a temporary edit (reverted): 0% covered at 0.5 to 2x with machines on row 3, in one row and in two adjacent
     rows, and the opponents could be recognised at 0.6.
  2. That alone is not enough for a machine against the top wall. On tile row 1 there is no room to lift, the tag stays,
     and the screen is still 100% covered at 0.6 and 14 to 23% at 1x. When a tag cannot be lifted off a busy screen, put
     it below the character's feet, as `layoutTags` does for the xì dách cards. Limit this to the machine screens so
     xì dách tags behave as today.
  3. Tests: tag clear of the screen at 0.5, 0.7 and 1 for machine rows 1, 2 and 3, with and without a status pill; no
     change without a busy machine. Let `/dev/tug/map` choose the machine row, and retake `ten-machines-1x.png` plus one
     picture at 390 px and the fit zoom.

#### Issue 2 — 🟡 should-fix — duplicate request
- **Where**: `src/ui/tug/useRoomTug.ts`, the `layoutVersion` effect.
- **Expected**: one read when a room with a machine is opened, as the comment says ("After `start`, which reads already").
- **Actual**: two. The version and `active` change in the same render, so `start()` reads and the effect then queues a
  second read. Measured with the hook harness: 2 reads on the first room and 2 on a room change. The `ready` refresh
  comes on top.
- **Fix instruction**: remember `active` in `seen` and refresh only when the hook was already active for the same `sync`
  and the version changed. Add a test where `active` and `layoutVersion` change together.

### What was checked without finding a fault
- **No machine or game off**: `presenceView.tug` is undefined, or the scene is empty. No request without a machine; with
  the game off, no poll, timer or state change after the first answer. Draw list, tags, avoid list, table placement and
  motion objects equal those without the prop (`RoomMap.tug.test.tsx`, `useRoomTug.test.ts`).
- **SIM-296**: `CheckinPage` has one gate, `tugHere`, so flipping `TUG_AVAILABLE` is enough here.
- **Signals and end times**: start, win, loss, time-out without a signal, stream down, late answer of another room, layout
  change, hidden tab (re-read and recomputed when shown), device clock an hour wrong, and a win plus a new player on one
  machine. Read in code; the timing cases also have tests. No real stream was available.
- **Facing**: derived per viewer from the player's own machine, so two near machines are not mixed up. Seated, held spot
  and walking are unchanged; the own character is handled like the others. Stores and server are not written.
- **Reduced motion, announcements**: nothing animates; each win is said once, wins present at first load are not.
- **Out-of-plan files**: `src/test/hook-harness.ts` and `TugAnnouncer.test.ts` are justified. The harness is test-only and
  imported only by three tests; it is not React (effect order is simplified), so it does not replace a browser check.

### Performance (`/dev/roommap-busy`, headless Chromium, software rendering, 10 s windows, my own script)
Three runs of each, alternating; a fourth was dropped because it overlapped other work.

| | script ms per frame | main-thread task ms per frame | draw calls per frame | p95 (ms) |
|---|---|---|---|---|
| 1x base | 3.67, 2.58, 2.72 | 15.0, 12.0, 12.5 | 1034 to 1037 | 16.7 to 16.8 |
| 1x tug | 3.59, 2.74, 2.50 | 14.8, 12.4, 11.6 | 1032 to 1036 | 16.7 to 16.8 |
| 2x base | 4.53, 3.36, 2.97 | 43.0, 38.3, 35.9 | 1037 to 1044 | 50.1 |
| 2x tug | 4.88, 2.87, 2.91 | 44.9, 34.7, 35.2 | 1036 to 1040 | 50.0 to 66.6 |

- **Shows**: the bar holds at 1x. At both zooms script time and draw calls differ less between the pages than between runs
  of one page: the machines are on the static canvas and their labels are still HTML.
- **Does not show**: that 2x is smooth on a real GPU (neither page is here), or the cost of the one redraw of the map at
  each start and end. The demo has its own wiring, so it does not run `RoomMap` or the end timers.

### Rules (CLAUDE.md)
No violations found (R1, R3, R4, R5, R6, R7, D36 checked; R2 not concerned).

### Blockers from review agents
None (no review trigger matches).

### Nits (do not block)
- `RoomMap.tsx`: the new memos split the comment "A character walking behind the table is cut at the cards too." from
  `occluders`, which it describes.
- With the tag lifted, the player's name shows twice, one above the other. Leaving the pill off while the player's tag is
  at the machine would be calmer; a choice for Ming.
- At 390 px a win bubble covers the neighbour's pill for 5 s. Acceptable: the neighbour's tag still carries the name.
- Long Vietnamese names are cut to "Nguyễn ..." in the bubble; the screen-reader line has the full name.

### Follow-ups (out of scope)
- Name tags of players side by side cover each other (as on `origin/main`); ten machines in a row make it common.
- Check 2x on a computer with a GPU once the game is available.
