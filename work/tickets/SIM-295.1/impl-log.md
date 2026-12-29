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
