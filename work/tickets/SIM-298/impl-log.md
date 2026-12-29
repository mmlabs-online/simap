# Implementation log — SIM-298

## Attempt 1 — 2026-12-29

### Early look (plan Approach 2)
Three standing members side by side, walled room and lobby, 1x and 2x, pets `cat_orange`, `shiba`, `dino`, `magician`,
`butterfly`, headwear `khan-man` / `khan-dong`, one member at a desk behind the backdrop. Screenshots opened and judged.
- `dx: 0`: a small pet sits over its owner's legs and outfit, and the big Dino is almost fully hidden behind its owner.
- `dx: 8` (**chosen**): faces and outfits are clear, each pet reads as its owner's, no pet covers a neighbour's face.
  Dino and the magician stand half a step aside, partly behind their owner. Everyone is in front of the backdrop.
- The seated member behind the scene is fully hidden by it (only the name tag shows), as PRE-09 *Drawing* says.

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/{sit-spots,walk-path,move,remote}.ts` | standing pose on a scene spot; `currentTile` |
| `src/lib/sprites/{pet,pet-follow,depth}.ts` | pet at the owner's feet; small in front, big behind (G3) |
| `src/lib/sprites/scene-spots.ts` (new) | scene area, places, which place to ask for, `sceneSpotOf` |
| `src/lib/realtime/scene-hold.ts` (new) | 10-minute takeover decision |
| `src/lib/validate/position.ts` | `anySpot` |
| `src/server/positions/positions.ts`, `src/server/realtime/positions.ts` | `heldSince`, `anySpot` branch |
| `src/lib/realtime/position-queue.ts`, `src/ui/checkin/{positions-api,usePositions}.ts` | ask before walking |
| `src/ui/checkin/CheckinPage.tsx`, `src/lib/sprites/move-input.ts`, `src/ui/roomlayout/{RoomMap.tsx,ownMove.ts}` | wiring, click, handle methods |
| `src/ui/roomlayout/SceneOverlay.tsx` (new), `src/ui/copy/scene.ts` (new) | keyboard control and texts |
| `src/app/dev/tet-scene/{StandDemo.tsx (new),TetSceneDemo.tsx}` | early look, screenshots |
| `docs/spec-v1.md` | PRE-17 bench texts and big pets (D268), one changelog row |
| `work/tickets/SIM-298/screenshots/*` | UI PR rule |

### Tests added / changed
- New: `scene-spots.test.ts`, `scene-hold.test.ts` (600,000 / 600,001 ms), `SceneOverlay.test.tsx`.
- Added cases: `sit-spots`, `walk-path`, `move`, `remote`, `pet-follow`, `depth`, `validate/position`, `position/route`,
  `positions-api`, `usePositions`, `ownMove`, `RoomMap` (control present or absent), `positions.db` (both scenes).
- Changed expectations: two `sit-spots` cases (new rule, `scene` flag).
- Not as planned: `RoomMap.test.tsx` has no click / Enter / Space cases. The repo has no DOM test environment
  (node, static markup). The choice logic is covered by `scene-spots.test.ts`; the wiring was exercised once in the dev
  demo with Playwright: Tab reaches the control first, Enter (bench) and Space (full) activate it, a click and a tap
  show the check-in text, a click in "free" and "refused-once" mode walks the character in. Not asserted: exactly one
  request per activation, and no walk before the answer.

### Checks (actual output summary)
- format:check: exit 0, "All matched files use the correct format."
- typecheck: exit 0. check:layers: exit 0, "2973 files, no violations".
- test: exit 0, "Tests 12820 passed | 7 skipped (12827)". One earlier run had a 5 s timeout in
  `src/lib/tug/runner.test.ts` under load (not touched by this ticket); it passed on re-runs.
- build: exit 0.
- schema:check (throwaway local PostgreSQL 16, stopped and deleted afterwards): exit 0, "schema check ok".
- test:db (same server): exit 0, "Test Files 117 passed (117), Tests 2077 passed (2077)". The first run had one failure
  caused by wrong presence ids in the new test helper; fixed.

### Out-of-plan files
- `src/ui/copy/no-literals.test.ts`: the spec and G1 texts contain "Tết", which the copy rule refuses. Added a
  per-string exemption for `scene.ts` (like the xì dách one, D255) and a "cannot go stale" test. No decision row covers
  this exemption by name; the reviewer should confirm it.
- `src/server/lottery/buy.db.test.ts`, `src/server/presence/move-room.db.test.ts`,
  `src/server/realtime/positions.test.ts`, `src/test/db/pet-battle.ts`: they build a `PositionEntry`, which now needs
  `heldSince`.

### Notes
- `decideSceneSpot` has no separate "requester already in the scene" branch: their own entry is left out, so their place
  counts as free and they can never take over anybody. A member in a full scene who asks for a held place with `anySpot`
  gets their own place back.
- No real sign-in or two-browser run; say so in the PR. The GIF and screenshots come from the dev demo with a fake server.
- The keyboard control's label is its accessible name, not visible text; the focus screenshot shows the ring and the
  bench's text after Enter.

### Follow-ups (noticed, not done)
- Name tags of members on adjacent tiles overlap and cut each other's names (scene and bench; visible at 390 px).
- On the bench a small pet may take a free floor tile well outside the bench (existing VIS-08 behaviour).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: +1,639 / -68 lines in all (54 files); source without tests and the dev demo +540 / -58 (G4 accepted).

## Attempt 2 — 2026-12-29 (rework: review attempt 1, issues 1 to 4)

### Failed before the fix
The four new cases in `usePositions.test.ts` were run on the attempt 1 code: 4 failed, 18 passed.
- Issue 1: "a queued walk / a queued reset / a queued ask for another place survives a refused ask"
  (`expected [ 'spot_taken' ] to deeply equal []`).
- Issue 3: "the second ask fails on the network: the character still goes to the given place" (`expected [] to deeply
  equal [ { kind: 'move', x: 3, y: 5, … } ]`).

### The ask flow now
- A refusal of an older write never reaches the map (no second ask, cue or text); the pet battle still hears of it.
- Fallbacks when the newest ask fails, newest first: the destination it replaced; a refused walk the map was not told
  of; a place an earlier ask was given.
- A move that changes nothing ("back to my seat" while at it, a click where the character stands, the own scene place)
  replaces a waiting ask (`stay`). A held arrow key repeating does not.
- A presence change (check-out, check-in, another seat) writes "back at home" after anything still pending (`interrupt`).
- A walk held by a 429 behind an ask is kept, and sent if the ask fails.
- A walk that fails while the server holds a place the map never showed is sent once more; if that fails too, the map
  goes to the server's place.
- Found by the new tests while writing, beyond the review: the walk queued behind an ask surviving a seat change, the
  429 walk being lost, and an accepted ask clearing the destination a later ask had replaced.

### Files touched
| File | Required because |
|---|---|
| `src/ui/checkin/usePositions.ts` | issues 1 and 3 and the orders above |
| `src/ui/checkin/position-answers.ts` (new) | answer routing out of the page, so the tests run what the page runs |
| `src/ui/checkin/CheckinPage.tsx` | uses it; `onStay`; `interrupt` on a presence change |
| `src/ui/roomlayout/sceneMove.ts` (new) | issue 2: ask flow and click order out of the component |
| `src/ui/roomlayout/{RoomMap.tsx,ownMove.ts}` | wiring; `onStay` |

### Tests added / changed
- `usePositions.test.ts`: the four cases above and the queue rules; its `onRefused` asks again as the page does.
- `position-flow.test.ts` (new): real queue, own-character store, scene controller and answer routing against a fake
  server; every order of ask, second ask, walk, seat, step, presence change and answer timing, with answers ok,
  refused, 429, failed and lost, up to three actions after the first ask. Ends with map equal to server and the newest
  action kept. Not judged: a walk that fails when the server holds nothing or a place the map has shown (see
  *Follow-ups*), and "newest action" in runs with a failed walk or a refused step.
- `sceneMove.test.ts` (new): every case of issue 2, the click order, `stay`.
- `positions.db.test.ts`: sofa and `chair.public` never taken over; takeover in a lobby (issue 4).
- The plan's `RoomMap.test.tsx` cases live in `sceneMove.test.ts`. Enter and Space are native button clicks; click,
  Enter and Space were run again in the dev demo (free, refused once, full; no page errors). The page's `interrupt`
  effect itself has no test.

### Checks (actual output summary)
- format:check: exit 0. typecheck: exit 0. check:layers: exit 0, "2977 files, no violations".
- test: first run exit 1, 1 failed: `src/server/identity/verify.test.ts` "happy path" (compares `exp` with a later
  `now()`, flaky at a second boundary; not touched; passed 3 times alone). Second full run exit 0, "Tests 12865 passed
  | 7 skipped (12872)". `tug/runner.test.ts` did not time out this time.
- build: exit 0.
- schema:check (throwaway PostgreSQL 16, C.UTF-8, stopped and deleted afterwards): exit 0, "schema check ok".
- test:db (same server): exit 0, "Test Files 117 passed (117), Tests 2079 passed (2079)".

### Screenshots
Not refreshed: nothing visible changed.

### Out-of-plan files
None beyond the new modules and tests above (`position-answers.ts`, `sceneMove.ts`).

### Follow-ups (noticed, not done)
- Any walk whose write fails (network) leaves the map and the server apart until the next move; older behaviour
  (GAME-035), unchanged.
- `src/server/identity/verify.test.ts` "happy path" is flaky at a second boundary.

### Scope self-check
- Could the diff be smaller? No: each rule in the queue is held by a test.
- Diff size: 1149 insertions, 143 deletions, mostly tests.

## Merge of main (SIM-295) — 2026-12-29

### Resolution
- One textual conflict, `RoomMap.tsx`: each side added an overlay before `SeatOverlay`. Both are kept: `TugMachines`,
  then `SceneOverlay`, so the scene's short message is not painted under a machine's name pill. Main's other changes
  sit on the ticket's version unchanged; the scene flow stays in `sceneMove.ts`.
- Click order: main has no control on the machine yet. Its name pill and win bubble let the pointer through, so a click
  on them or on the machine art follows the scene rule (inside the scene's area) or is a normal tile click.
- Keyboard: `TugMachines` has nothing focusable, so the focus order is as before.
- Queue: main has no walk-to-machine action yet. A walk to a machine is an ordinary walk, which already replaces a
  waiting ask; tests now cover it. `usePositions.ts` is unchanged by the merge.
- The Play button and walking to a machine are SIM-295.1 (BACKLOG): it has to check click order and focus order against
  the scene when it adds them.

### Files touched beyond main's
| File | Required because |
|---|---|
| `src/ui/roomlayout/RoomMap.tsx` | the conflict |
| `src/ui/roomlayout/RoomMap.tug.test.tsx` | machine beside a scene: both drawn, no added control, message order, no turning on a scene place |
| `src/ui/checkin/position-flow.test.ts` | walking to a machine cancels a scene ask; debug `console.log` removed (review nit) |

### Checks (actual output summary)
- format:check: exit 0. typecheck: exit 0. check:layers: exit 0, "2997 files, no violations".
- test: exit 0, "Test Files 1178 passed | 1 skipped (1179), Tests 13000 passed | 7 skipped (13007)".
- build: exit 0.
- schema:check and test:db (throwaway PostgreSQL 16, C.UTF-8, run as `postgres`, stopped and deleted afterwards; the
  scripts run with `node` and `DATABASE_URL` set, no env file): "schema check ok"; "Test Files 117 passed (117), Tests
  2079 passed (2079)".
