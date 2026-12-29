# SIM-295: implementation log

## Attempt 1 — 2026-12-29 (slice 1: what everyone sees; **Play** is SIM-295.1)

### Files touched
| File | Required because |
|---|---|
| `src/lib/tug/map-scene.ts` | New: what the map shows at a server instant (AC 2, 3) |
| `src/lib/sprites/tug-board.ts` | New: machine boxes, screen keys, facing, places of labels and win bubbles |
| `src/lib/sprites/placement.ts` | Optional `tugScreens`: the opponent on the screen, with occluders |
| `src/ui/tug/room-api.ts`, `useRoomTug.ts` | New: the room read, refresh, fallback poll (AC 4) |
| `src/ui/roomlayout/useTugScene.ts`, `TugMachines.tsx` | New: scene on the server's clock; pills, state lines, announcer |
| `src/ui/roomlayout/RoomMap.tsx` | Plan step 6: prop, screens, boxes in the avoid lists, faced motions, mount |
| `src/ui/checkin/useRoomEvents.ts` | `onTug` |
| `src/ui/checkin/CheckinPage.tsx` | Hook, signal and ready refresh, `presenceView.tug` |
| `src/ui/copy/tug.ts` | `tugMapCopy` |
| `src/app/dev/tug/map/{page,TugMapDemo}.tsx` | Dev demo for screenshots and review |
| `src/app/dev/roommap-busy/{page,BusyRoomDemo}.tsx`, `busy-fixture.ts` | `?tug=1` for AC 5 |
| `work/tickets/SIM-295/screenshots/*.png` | PR body |

No change under `src/server`, `src/app/api`, to `TUG_AVAILABLE`, or to the arena, kiosk or xì dách files.

### Where this differs from the plan
1. `CheckinPage` reads only when `TUG_AVAILABLE` is true as well (the constant is read, not changed). Today no client
   sends `GET /api/tug` at all. The plan had one read per room with a machine, answered `enabled: false`.
2. After a `enabled: false` answer there is no fallback poll, and a second such answer sets no state. With the game
   switched on while the stream is down, the map learns it at the next reconnect, tab shown again, or `tug` signal.
3. **Stacked machines** (not in the plan; found in the screenshots). A pill above a machine that has another in the
   row above covered that machine's screen. Such a machine now has its pill on its own cabinet's head from zoom 1.8,
   and none below that zoom (screen, state line and name tag remain). This is a new default for Ming in the PR.
4. The pill width estimate is 8 px a letter + 20 (the first 7 + 18 cut "Lan" to "L...").
5. A win is shown until `at` + 5 s with no lower bound: the server lists only wins that happened, and the client's
   clock estimate can be a little behind `at`.
6. The xì dách `avoid` list is also built when a machine shows something (busy or win), not merely when one is placed.

### SIM-298: its plan, and the corrected conflict expectations
Read from `origin/claude/beautiful-maxwell-pskw4c:work/tickets/SIM-298/plan.md`. The branch holds only work files so
far, so no merge was tried.
- **No conflict** in `placement.ts` (SIM-298 does not change it) or `dev/roommap-busy/**`, `useRoomEvents.ts`,
  `copy/tug.ts`. This plan's table expected one in the first two.
- `RoomMap.tsx`: it adds a scene click before the tile action, an overlay, handle methods and a `spotTaken` branch.
  None of those lines is edited here; expect only neighbouring-line conflicts (imports, the overlay list). Keep both.
- `CheckinPage.tsx`: it adds `onAsk` inside the `move` props and routes answers to the handle. This ticket adds the
  `tug:` line just before `move:`. Keep both.
- Its standing places are a `sit` rest with `pose: "stand"`. `tugFacing` turns only `stand` rests (and a lobby
  character at its spawn tile), so held spots are skipped with no change; the test "returns the same object when
  seated, held on a spot, ..." covers the sit rest. It does not know about `pose`, which does not exist on `main`.
- Its new files (`scene-spots.ts`, `SceneOverlay.tsx`) and its changes to `move.ts`, `remote.ts`, `walk-path.ts`,
  `sit-spots.ts`, `pet-follow.ts`, `depth.ts` are not touched here.

### Tests added / changed
- `map-scene.test.ts`: busy, wins, game off, next end time, key
- `tug-board.test.ts`: boxes, screen key, facing, label and bubble places (rows, adjacent rows, zoom 0.4 to 4)
- `placement.tug.test.ts`: busy frame, neighbour free, occluders, no option, missing frame
- `room-api.test.ts`; `useRoomTug.test.ts` (no machine: no read, timer, listener or extra render; poll; off)
- `useTugScene.test.ts` (fake clocks, server an hour ahead of the device); `TugAnnouncer.test.ts`;
  `TugMachines.test.tsx`
- `RoomMap.tug.test.tsx`: same markup, tag obstacles, table avoid list and motion object without a read, with the
  game off, another room's read; screen, facing, pill and avoid with a play
- `useRoomEvents.test.ts` › tug; `dev/tug/map/page.test.tsx`
- `src/test/hook-harness.ts`: a small hook runner (the repo has no DOM renderer)

### `/dev/tug/map` in Playwright (`next dev`, Chromium headless, deviceScaleFactor 2)
Looked at: busy, free, win (bubble gone after 5 s), loss, off, 10 in a row at zoom 0.4, 1, 2, 4, 10 in two adjacent
rows, long Vietnamese names, players far away, 390 px, reduced motion. No page or console error; no two name pills
overlapped; `document.getAnimations()` was 0; the win line was set once. The win and reduced-motion pictures are
byte-identical. Zoom 0.4 draws no pill, as intended.

### Performance (AC 5): `/dev/roommap-busy` with and without `?tug=1`
Headless Chromium (software rendering), 4 CPUs, load average 0.8 to 1.3, only my dev server running, 1400 x 900, the
page's own 10 s window, ten machines in view at both zooms. Five runs of each:

| | p95 per run (ms) | frames per run | over 20 ms per run |
|---|---|---|---|
| 1x, base | 16.7 16.7 16.8 16.7 16.8 | 601 601 601 601 601 | 0% |
| 1x, tug | 16.7 16.7 16.7 16.8 16.8 | 601 601 601 601 601 | 0% |
| 2x, base | 33.4 33.4 33.4 **50.0** 33.4 | 361 335 320 294 309 | 66 to 97% |
| 2x, tug | 33.4 **50.0** 33.4 33.4 33.4 | 350 278 338 313 309 | 71 to 95% |

- 1x: within 1 ms in every run.
- 2x: **not conclusive.** This machine runs the busy room at about 30 fps with or without machines, and p95 flips to
  50 ms now and then on both sides. The middle run is 33.4 on both; single pairs differ by 16.6 ms either way.
  It needs a check on a real GPU before the bar is called met at 2x.
- An earlier set of three runs had the row below the fold at 2x (not counted for the machines): 2x p95 base
  33.5 33.4 33.4, tug 50.0 33.5 33.4.

### Checks (actual output summary, final code)
- format:check: pass ("All matched files use the correct format", 3151 files)
- typecheck: pass
- check:layers: 2984 files, no violations
- test: first run 1 failed, 12851 passed, 7 skipped (`no-literals.test.ts` read `=> i < first` in the demo as JSX
  text; rewritten). Second run: 1172 files passed, 1 skipped; 12852 tests passed, 7 skipped. No timeout.
- build: pass
- check:dev-bundle: "no dev-token strings in .next/static"
- test:db: not run (no server or database change)

The screenshots and timings were taken before that one demo rewrite, which places the machines the same way.

### Not verified
- A real read, a real `tug` signal over the stream, or a real start and win: the game is unavailable and there is no
  database or sign-in here. The `CheckinPage` wiring has no automated test; read it in the diff.
- A real browser or device (GPU, Safari, Firefox, touch) and a screen reader.
- The `visibilitychange` behaviour in a browser.
- An org's own uploaded machine picture (by design it shows no opponent).
- A merge with SIM-298.

### Out-of-plan files
- `src/test/hook-harness.ts`, `src/ui/roomlayout/TugAnnouncer.test.ts`: the hook and announcer tests need effects
  without a DOM.

### Follow-ups (noticed, not done)
- A player standing just below a machine has a follow name tag that covers the screen at zoom 1 and lower, also at
  390 px (`ten-machines-1x.png`). Lifting tags off the screen would move them onto the pill; needs a decision.
- At 390 px a win bubble covers the neighbour's name pill for its 5 s (bubbles are drawn over pills, per plan).
- Follow name tags of neighbours cover each other (existing behaviour).

### Scope self-check
- Could the diff be smaller? No sensible cut found. Production code is larger than the plan's estimate (about 420).
- Diff size: production +589 / -6, demo +255 / -6, tests +1035.

## Attempt 2 — 2026-12-29 (rework: the two issues of review Attempt 1)

### Fixed
1. **Tags over the opponent (blocker).**
   - `tugKeepOut` gives one box per busy machine: its screen and, in the same box, its name pill, so a tag passing a
     row is moved to one height, not two.
   - `follow.ts`: `FollowAvoid.screens`. A tag at such a box is lifted above it; with no room to lift it goes below
     the feet (walking down past anything else there). The bubble of a tag moved below stays above the head. The test
     "am I at a screen" ignores the step bob, so the tag cannot toggle while walking.
   - Seat tags get the same boxes through the xì dách `table` list of `layoutTags`, which already has a go-below case.
     With no busy machine that list is what it was.
   - Found while measuring: on the top row **my own name pill**, held at the map's edge, covered 21 to 53% of the
     screen at zoom 0.6 and 0.5. It is now left off when it cannot clear the screen (top row: drawn from zoom 0.7,
     tile row 0 from 1.8). Elsewhere the pill is placed as before.
2. **Two reads.** `useRoomTug` refreshes on a layout change only if it was already active. One read on entering a
   room with a machine and on a room change.

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/follow.ts` | Issue 1: screens, the below-the-feet case, bob-free decision (not a SIM-298 file) |
| `src/lib/sprites/tug-board.ts` | `TUG_SCREEN`, `tugKeepOut`, top-row pill |
| `src/ui/roomlayout/RoomMap.tsx` (+10 / -3) | Pass the boxes to seat and follow tags; ask `followPoints` for feet; comment nit |
| `src/ui/tug/useRoomTug.ts` | Issue 2 |
| `src/app/dev/tug/map/{page,TugMapDemo}.tsx` | `row`, `near=side\|pair\|walk`, `status`, `zoom=fit` |
| `screenshots/` | `ten-machines-1x`, `phone-390-win` replaced; `phone-390-fit`, `ten-machines-07`, `top-row-zoom-06`, `top-row-zoom-1` new |

### Tests added
- `follow.tug.test.ts` (new; out of the plan's list): tag and pill clear of the screen at zoom 0.5 to 2 on machine
  rows 1, 2, 3, with and without a status pill, player below, two next to each other, and beside; below the feet;
  lifted above the pill; no change of height with the step bob; placement unchanged with no or a far-away busy machine.
- `tug-board.test.ts`: top-row pill, `tugKeepOut`.
- `RoomMap.tug.test.tsx`: follow-tag and seat-tag inputs equal without a read, game off, other room, free machines;
  with a play, the screen box reaches both and the table's own boxes are unchanged.
- `useRoomTug.test.ts`: `active` and `layoutVersion` change together (one read; also on a room change).

### Placement compared with `origin/main`
One-off test (not kept): `applyFollow` here against a copy of `origin/main`'s `follow.ts`, 100,000 random tags,
boxes and `over` rects, with an empty screen list: every element's transform and visibility equal. Passed.

### Share of the opponent's face covered (`/dev/tug/map`, Chromium, tags, status pills and name pills counted)
Worst of five machines, at zoom 0.5, 0.6, 0.7, 0.8, 1, 1.2 and 2:

| Machine row | Player below | Below, two next to each other | Beside |
|---|---|---|---|
| 3 (middle) | 0% at all | 0% at all | 0% at all |
| 1 (top) | 0% at all | 0% at all | 0% at all |

The same with a status pill. (Before the top-row pill fix, "beside" on row 1 was 53% at 0.5 and 21% at 0.6.)

**Walking player** (one crossing under one and under three machines, every frame, rows 1 and 3, all seven zooms):
each crossing moved the tag at most once, and no move was undone within 8 frames, so no flicker. At zoom 0.5 and 0.6,
some crossings had a single frame with 4 to 8% covered; all others 0%.

### Checks (final code)
- format:check: pass; typecheck: pass; check:layers: 2985 files, no violations
- test: 1173 files passed, 1 skipped; 12907 tests passed, 7 skipped; one run, no timeout
- build: pass; check:dev-bundle: clean

The dev server was stopped. Frame times were not measured again: the change adds no work per frame in a room without
a machine, and in one with machines a few rectangle tests per tag.

### Not verified
As in Attempt 1. Also: tags over a screen with chat bubbles, emotes or a seated member's tag were not measured in a
browser (seat tags: covered by the `RoomMap` test that the boxes are passed; `layoutTags` is best effort and can
still overlap in a crowded place).

### Noticed, not done
- A chat bubble of a tag moved below the feet sits above the head and can cover the screen while it shows.
- Tags lifted or moved below side by side cover each other more than before in a row of machines (as neighbours' tags
  already do on `origin/main`).
- At zoom 0.7 the pills of side-by-side machines cut short names ("Mi...", "H..."): 43 px of room.

### Scope self-check
- Could the diff be smaller? No sensible cut found.
