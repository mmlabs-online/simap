# SIM-295.1: implementation log

## Attempt 1 — 2026-12-29

SIM-298 (PR 628) merged while this ticket was built: `origin/main` is merged into the branch (no rebase).

### Files touched
| File | Required because |
|---|---|
| `src/lib/tug/map-scene.ts` | `tugViewer`, `playMachine` (AC 1, 2) |
| `src/lib/sprites/tug-board.ts` | `tugButtonAt`; `button` box in `tugPlaces` (C6, C7) |
| `src/ui/roomlayout/TugPlayButton.tsx` | New: the button, focus to the map when it goes (AC 1, 2) |
| `src/ui/tug/TugSheet.tsx` | New: the one sheet of the page (AC 3, 4) |
| `src/ui/tug/TugHost.tsx` | `fallbackFocus` (AC 4) |
| `src/ui/roomlayout/RoomMap.tsx` | Plan step 4: `viewer`, `onPlay`, button box in the avoid lists, mount |
| `src/ui/checkin/CheckinPage.tsx` | Plan step 5: sheet beside `Suspense`, viewer, refresh, pet battle host hidden (C3) |
| `src/ui/copy/tug.ts` | `play`, `playName` |
| `src/app/dev/tug/map/{page,TugMapDemo}.tsx` | `play=1`, `conn`, `take`, `room`, `scene=tet` |
| `work/tickets/SIM-295.1/screenshots/*` | PR body |

No change under `src/server`, `src/app/api`, to `TUG_AVAILABLE`, match rules, timing or `ui/pet-battle` product code.
The name is still shown twice (pill and tag).

### Where this differs from the plan
- Demo: `room=<ms>` (a room change while a match runs) and `scene=tet` (the button beside the Tết corner) added.
- `TugSheet.onOpenChange` is optional (the demo has no pet battle host).

### Merge with `origin/main` (SIM-298)
- `CheckinPage.tsx`, `RoomMap.tsx`: merged without conflict.
- `RoomMap.tug.test.tsx`: both new `describe` blocks kept.
- Overlay order is that of `main`: `TugMachines`, then `SceneOverlay`. The coordinator's note said "SceneOverlay before
  TugMachines", but `main` has the other order and its test requires the scene's message to come later in the page.
- `git merge-tree --write-tree HEAD origin/claude/beautiful-maxwell-pskw4c` after the merge: exit 1 (conflicts in
  `RoomMap.tug.test.tsx` and `work/tickets/SIM-298/ticket.md`). That branch is superseded by the squash merge on `main`;
  nothing to do.

### Tests added / changed
- `map-scene.test.ts`: `tugViewer`, `playMachine`
- `tug-board.test.ts`: `tugButtonAt`, `tugPlaces` with a button
- `TugPlayButton.test.tsx`, `TugSheet.test.tsx`, `CheckinPage.tug.test.tsx` (new)
- `RoomMap.tug.test.tsx`: the button, its box, unchanged markup and inputs without it, the Tết scene
- `PetBattleHost.remount.test.tsx` (new): a host mounted late shows what was asked for
- `dev/tug/map/page.test.tsx`: `play=1` outside development
- `src/test/hook-harness.ts`: `useState` takes a lazy initial value, as React does (`useTug` needs it)

Game off / no machine: `TugSheet` closed renders nothing once, with no request, timer or callback (the art hooks sit in
a child that is then not mounted); `CheckinPage()` renders once; `RoomMap` markup and inputs are equal without a viewer,
a machine to offer or a read.

### Checks (final code, merged with `main`)
- format:check: exit 0; typecheck: exit 0; check:layers: `3003 files, no violations`
- test, alone: `Test Files 1182 passed | 1 skipped (1183)`, `Tests 13041 passed | 7 skipped (13048)`
- test, an earlier run beside build (before the last demo edits): 1 timeout,
  `runner.test.ts > dragon, hold mode, 50 seeds` (5 s limit, file not touched); 13040 passed
- build: exit 0; check:dev-bundle: `no dev-token strings in .next/static`; demo:tug: `.cache/tug-demo.html (1049 KB)`
- test:db: not run (no server or database change)

### `/dev/tug/map?play=1` in Playwright (`next dev`, Chromium, deviceScaleFactor 2), after the merge
No page or console error. Touch at 390 px, keyboard at 1280 px.
- Win (cat) and loss (dragon): after Done or Escape the focus is on **Play**.
- Leave by keyboard and by touch: focus on the map, arrows walk; no button until the match time is over, then it is back.
- Machine taken under the focused button: it moves to the next one and keeps the focus; with one machine it goes, the
  map takes the focus and the arrows walk.
- Walking out of reach (arrows, tap) removes the button; walking back shows it. Ten machines side by side: one button,
  on the nearest. All busy, game off: none.
- Room change during a match: the match goes on, the result shows, Done focuses the map.
- `lost-start`, `late-start`, `lost-result`, `refused`, `outdated`, `busy`: the expected words and ends.
- `no-result`: closed while sending; **Play** shows the same sending match (no choose list); after the deadline
  "We could not confirm the result."
- Tết scene: the button shows above the machine and opens the sheet.

### Seen on screen, left as is
- With a machine just in front of the Tết corner, **Play** covers the bottom of the corner's art; zoomed out it covers
  more of it (at 0.6 most of the small picture and of its press area). A press there opens the tug sheet, not the walk
  into the corner. The corner's keyboard button is not affected.
- Zoomed out, the own name tag covers part of a machine (existing tag behaviour).

### Not verified
- The real check-in page: `CheckinPageInner` passing `viewer`, `onPlay` and the refresh and hiding `PetBattleHost` has
  no automated or browser test (read it in the diff). No sign-in or database here, and the game is unavailable.
- A real start and result against the server, a real `tug` signal, a real pet battle arriving during a match.
- Organization switch, sign-out and the maintenance screen during a match or a send (plan table; from the code only).
- A scene spot actually taken in the browser (the demo has no server to grant one).
- A real device, iOS Safari, Android Back, a screen reader.

### Pet battle host hidden while the sheet is open
Battle state stays in `usePetBattle`. Two pieces of local state of the host are lost on each open: the typed stake
(reset on close anyway) and the set of lines already announced, so a re-opened running match can announce its last
result again. A pet match that runs meanwhile does not open its sheet until the tug sheet closes.

### Out-of-plan files
- `src/test/hook-harness.ts`: lazy `useState` initial value.
- `src/ui/pet-battle/PetBattleHost.remount.test.tsx`: test only.

### Follow-ups (noticed, not done)
- Decide where **Play** goes when a scene item is directly behind the machine.

### Scope self-check
- Could the diff be smaller? No sensible cut found.
- Diff size against `main`: production +333 / -47, demo +268 / -4, tests +627.

## Attempt 2 (rework of review attempt 1) — 2026-12-29

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/tug-board.ts` | Issues 1, 2: `tugButtonAt` tries other places; `soft` boxes; `under` flag |
| `src/ui/roomlayout/RoomMap.tsx` | Issue 2: the scene's box as `soft`, to `tugButtonAt` only |
| `src/ui/roomlayout/TugPlayButton.tsx` | A button under its machine points up at it |
| `src/app/dev/tug/map/{page,TugMapDemo}.tsx` | `beside=kiosk-above\|kiosk\|arena\|table\|tet` (replaces `scene=tet`), to measure |
| `screenshots/phone-kiosk-beside.png` | New: the kiosk next to a machine on a phone |

### How the place is chosen
The usual place while it is free of everything. Else the first free one of: lifted, on the cabinet (also just under a
box while still on the machine's art), under the art, under a box, beside a box. A place must touch its machine's
column, be at most one button above the usual place or half a button below the place under the art, and be nearer its
machine than any other. With none free: the one that covers least of the buttons, then of the press areas.

### Where this differs from the review's text
- **The arena's picture is not kept clear by Play** (it is still in the shared `avoid` for the table and the words). It is
  not a button, and keeping off a few px of it put Play about 24 px below its machine at the phone's fit zoom, with the
  member in between.
- The kiosk's own art (a button that opens the panel) is given to `tugButtonAt` as `soft` too, with the scene's box.
- Cabinet places under the Tết corner come before the floor under the art.
- The distance limit and the upward pointer are additions, so that the button reads as its machine's.

### Tests added / changed
- `tug-board.test.ts`: usual place kept; cabinet and under for a press area; a button wins over a press area; stays at
  its own machine; not nearer a neighbour; `under`; a box creeping past (1 px steps, zoom 0.6, 1, 2) makes it leave the
  usual place once and return once.
- `RoomMap.tug.test.tsx`: the review's three layouts, plus the table and the Tết corner, each at zoom 0.6, 1 and 2
  through the real `RoomMap`: nothing of Buy, the kiosk, Battle, the table button or the corner is covered, the button is
  inside the map and over its machine's column.
- `TugPlayButton.test.tsx`: the pointer's direction.

### Checks (final code)
- format:check: exit 0; typecheck: exit 0; check:layers: `3003 files, no violations`
- test (alone): `Test Files 1182 passed | 1 skipped (1183)`, `Tests 13066 passed | 7 skipped (13073)`
- build: exit 0; check:dev-bundle: `no dev-token strings in .next/static`
- demo:tug and test:db: not run again (no change to what they cover)

### Playwright (`/dev/tug/map?play=1&n=1&beside=…`)
390 px (touch) at the fit zoom (0.7 for these 16 x 9 rooms), 1280 px at the fit zoom (1.9) and at 1.6, five layouts
each. Overlap of Play with Buy, the kiosk, Battle, the table button and the corner: 0 % in all. A press in the middle of
Buy, Battle, the table button and the corner opened that one; on Play, the tug sheet. Arrow steps right, left and down
and back: the place did not change. No page or console error. Pictures looked at: at 390 px Play is on or directly
under its machine.

The four earlier screenshots are kept: retaken, they differ only in the time-of-day tint.

### Not verified
As in Attempt 1. Also:
- Zoom 0.6 exactly was checked in the unit tests, not in the browser (a 16-wide room fits at 0.7).
- The corner and the table were not combined with other buttons in one room, nor a draw moment or an arena board.
- With Play under its machine on a phone it lies close to or over the member's own character.

### Scope self-check
- Could the diff be smaller? No sensible cut found.

## Attempt 2b (review attempt 2, Issue 3) — 2026-12-29

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/tug-board.ts` | Issue 3: rows first, columns inside them; the comment says so (its long line reflowed) |
| `src/lib/sprites/tug-board.test.ts` | The changed expectation the review names: the creeping box sees up to 4 places |
| `src/ui/roomlayout/RoomMap.tug.test.tsx` | The layout: kiosk beside the machine, rows 4 and 5, zoom 0.6 (fails without the fix) |
| `screenshots/phone-kiosk-beside.png` | Retaken: Play is now beside the machine at its usual height |

### Checks
- format:check, typecheck, build: exit 0; check:layers: `3003 files, no violations`; check:dev-bundle: `no dev-token strings`
- test (alone): `Test Files 1182 passed | 1 skipped (1183)`, `Tests 13112 passed | 7 skipped (13119)`

### Playwright (390 px, touch, zoom 0.6, 16 x 10 room, zoom control in the corner as on the check-in page)
The demo draws no zoom control, so for this run it was given `onZoom` and `zoomPlacement="corner"`, and 16 x 10 tiles
in place of 16 x 9; reverted afterwards, not committed.
- Kiosk beside the machine, rows 4 and 5: Play reachable at 176 of 176 points; a tap in its middle opens the sheet.
- Kiosk above, kiosk (row 1), arena, table, Tet corner: 0 % of every neighbour; Buy, Battle, the table button, the
  corner and Play each open their own thing. Play reachable 176 of 176, except kiosk above: 161.
- No page or console error.

### Left as it is
In a 16 x 9 room (the demo's own height) the kiosk-above layout has Play under the art, half behind the zoom control
(86 of 176 points; a tap in its middle misses). There is no free place beside the usual one there, so this change does
not move it. Zooming in shows the button.
