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

## Attempt 2 — 2026-12-29
Verdict: PASS

Commit 6e05cf32. Both issues of Attempt 1 are closed; no blocker remains.

### Checks (run by reviewer, one run)
- `pnpm format:check` — pass
- `pnpm typecheck && pnpm check:layers` — pass
- `pnpm test` — 1173 files passed, 1 skipped; 12907 tests passed, 7 skipped; matches impl-log
- `pnpm build` — pass; `check:dev-bundle` clean
- `pnpm test:db` — not run (nothing under `src/server` changes)

### Acceptance criteria
- [x] A busy machine shows who is playing — name pill, or the player's name tag where the pill is left off.
- [x] Everyone sees the opponent on the screen and, for a few seconds, a win; a loss is not announced — Issue 1 below;
  win and loss as in Attempt 1.
- [x] Changes arrive by the `tug` signal, and by the poll when the stream is down — as in Attempt 1; Issue 2 below.
- [x] VIS-05 with 10 busy machines — the machines add no measurable work per frame (*Performance*). Frame time at 2x still
  needs a computer with a GPU.

### Issue 1 (tags over the opponent) — closed
Share of the opponent's face covered by name tags, status pills, name pills and win bubbles, measured with my own script
on `/dev/tug/map` in Chromium. A tag placed over a screen on purpose measured 92%, so the script does see a cover.

| Case | Zoom | Machine rows | Worst machine |
|---|---|---|---|
| 390 px, fit; player below, two side by side, beside; with and without a status | 0.5 (the fit) | 0, 1, 2, 3 | 0% |
| Desktop, ten machines, long names, status, two people below each | 0.6, 0.8, 1, 1.5 | 0, 1, 2, 3 | 0% |
| Desktop, fit (small demo room) | 1.9 | 1, 3 | 0% |
| Two adjacent rows of five | 0.5 to 2, seven levels | 1 and 3 (upper row) | 0% |
| 390 px, win, long names | 1 | 1 | 0% |
| Walking past four machines, every frame (812 per run) | 0.5, 0.7 with status, 0.8, 1 | 1, 3 | 0% in every frame |

- While walking, the tag changed height at most twice in 13.5 s, at least 98 frames apart: no flicker. I did not meet the
  single frames of 4 to 8% the implementer saw with other paths; a player would not notice one frame.
- The fit zoom of a real room depends on its size; 0.5 to 1.9 covers the usual range.

### Issue 2 (two reads) — closed
Counted with the hook harness: first room 1, room change 1, later layout change 1, machine removed 0, machine placed
again 1, back to an earlier room 1.

### Same positions as `origin/main` without a busy machine
- `applyFollow` and `followPoints` against a copy of `origin/main`'s `follow.ts`: 60,000 random characters with random
  avoid boxes and card areas, tag, status pill, chat bubble and emote: all equal. 3,468 of them were lifted by a box, so
  that path was exercised too.
- What `RoomMap` passes in is equal without a read, with the game off, another room's read or free machines
  (`RoomMap.tug.test.tsx`, a room with a kiosk and a round on the xì dách table). The arena reaches only seat tags,
  through `boardRects`, and that line is unchanged.

### Performance
- `/dev/roommap-busy`, three alternating runs. The machine was slower than in Attempt 1, on both pages alike.

  | | script ms per frame | main-thread task ms per frame | draw calls per frame |
  |---|---|---|---|
  | 1x base | 3.92, 3.90, 4.20 | 16.2, 15.7, 16.7 | 1034 to 1038 |
  | 1x tug | 4.13, 3.91, 4.10 | 16.6, 15.8, 16.5 | 1028 to 1034 |
  | 2x base | 5.16, 5.21, 4.68 | 47.8, 48.3, 46.2 | 1036 to 1050 |
  | 2x tug | 5.16, 4.54, 4.44 | 46.8, 44.2, 43.5 | 1035 to 1046 |

- That page has no follow tags, so it does not run the new code. Timed on its own (Node, 40 characters moving at once,
  three runs), placing all tags takes 0.18 to 0.20 ms per frame on `origin/main`, 0.18 to 0.23 without a machine and 0.19
  to 0.20 with ten busy: the difference is within the noise. The head and feet positions are worked out only in a room
  with a machine.

### Changes beyond the review, and known leftovers
- **Pill left off on the top row below zoom 0.7** — right. The player's tag below the feet still names them.
- **Seat tags keep off the screens** — justified: same criterion, existing go-below rule. Checked by test and in code, not
  in a browser.
- **Chat bubble over the screen** — only on the top row, when the tag went below the feet, and while the bubble shows. The
  player has the match dialog open, so this is a bystander chatting right there. Not blocking.
- **Tags in a row covering each other** — what a player would notice most, with several players side by side at the phone's
  fit zoom: some names are partly hidden. `origin/main` does the same with people standing side by side. Not blocking.
- **Short names cut at 0.7** ("Mi...", "H...") — looks untidy, but the full name is on the tag right above unless a
  neighbour covers it. Not blocking.

### Rules (CLAUDE.md)
No violations found. `follow.ts` and `follow.tug.test.ts` are outside the plan's list and justified by Issue 1.

### Blockers from review agents
None (no review trigger matches).

### Nits (do not block)
- A pill with room for only one or two letters says little; a higher `TUG_LABEL.min` would leave it off.

### Follow-ups (out of scope)
- For Ming: with the tag moved off the screen, the player's name usually shows twice (tag and pill).
- Follow tags of people standing side by side cover each other (also on `origin/main`).
- Check 2x on a computer with a GPU, and phones and a screen reader, once the game is available.
