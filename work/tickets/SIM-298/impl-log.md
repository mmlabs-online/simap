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
