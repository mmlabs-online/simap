## SIM-298 frontend consult
Paths are relative to `src/` under `/home/user/simap/.claude/worktrees/board/.claude/worktrees/sim-298/`.

### Findings
1. **Standing pose.** `lib/sprites/sit-spots.ts:17-41` gives exactly the front-row, south-facing spots the scene needs; sofas are unaffected if pose is an optional rule field.
2. **Places that assume "sit":** `lib/sprites/move.ts:107` (`seatPose`), `:288` (walk end pose), `:378` (`motionFrame`), `:394-396` (`revalidate`); `remote.ts:101` (fallback); `pet-follow.ts:46-60` (order, keys), `:78` (a standing owner's pet would fall asleep). `walk-path.ts:178` returns `pose:"sit"`.
3. **Depth works for characters.** `placement.ts:950-975` puts the backdrop's depth line on the spot row, and `depth.ts:64` masks only strictly lower lines. `seated-cover.ts` covers static seat sitters only.
4. **Depth fails for the pet.** On the owner's tile, `depth.ts:197` draws the pet before, so behind, the owner.
5. **Clicks are tile-based** (`RoomMap.tsx:892-913`). The backdrop rises 64 px (`keys.json:4078-4095`), 4 tiles above its footprint, so a click there walks behind the picture.
6. **A taken spot cannot be targeted** (`walk-path.ts:177`), and `RoomPositionDto` carries no held time, so the client cannot choose a takeover spot. The server's `updatedAt` is reset on every write (`server/positions/positions.ts:219`).
7. **409 today** steps beside the spot or returns to the seat, with "Seat taken" (`RoomMap.tsx:488-496`).
8. **Displaced member:** `own-entry.ts:43-55` turns the missing entry into a reset, and `ownMove.ts:152-156` jumps to the seat or spawn, silently.

### Recommendations
- **Rule (AC1, AC4):** `[SCENE_TET_KEY]: { dir: "s", pose: "stand" }`, carried on `SitSpot`. Keep `Rest.kind:"sit"` and `sit:true`, meaning "holds a spot", and take the pose from the grid spot at the places in finding 2. `revalidate` must also refresh pose and direction if another item now holds that tile.
- **Pet (AC4):** for stand spots, `offSeatRests` returns the owner's tile with `dx:0` and skips sleeping; `depth.ts` draws it at owner `baseY + 0.5`, also in the walk's final frames. `petBridge` already reaches an adjacent final tile. Butterfly unchanged.
  - Bench: keep the current rest. The middle sitter's pet overlaps by 8 px, the end ones use the free side tile.
- **Hit test (AC1, AC6):** add `list.scene` (footprint plus headroom). Order:
  1. existing DOM controls (seat tags, pets, jukebox, kiosk, xì dách, arena);
  2. a click on a free spot tile: that spot;
  3. anywhere else in the scene rectangle: shortest `pathTo` from `walkStart`, ties leftmost;
  4. otherwise the normal tile action.
  - A taken spot goes to step 3, not "Can't reach". Already on a spot: no-op.
  - Rows below the footprint are outside the rectangle, so things in front keep their clicks.
  - A tug table on the map does not exist yet.
- **409 (AC2):** branch `spotTaken` for scene spots. Try the next spot, excluding those already refused (positions may be stale). When none is left, return to the pre-click rest and show "full", not the step-beside fallback.
- **Keyboard (AC6):** follow `JukeboxOverlay.tsx:18-26` (positioned `<button>`, `aria-label`, focus outline), placed before `SeatOverlay` so tags paint above. Give it `pointer-events-none` so mouse clicks keep their coordinates and reach the stage handler, while Enter and Space still work. Attach the stage `onClick` even without `move`.
- **Messages (AC2, AC6):** new `ui/copy/scene.ts` keyed by scene: label, full, check-in. Show them in a scene-anchored bubble (reuse `MoveCue` if the long label fits) plus a `role="status"` line.
  - Tết corner: the spec strings.
  - Bench proposal: "Sit on the Tết bamboo bench", "The Tết bamboo bench is full", "Check in to this room to sit down".
- **Takeover (AC3):** ask backend for a separate `heldSince`, kept across same-spot rewrites, and an additive `heldMs` on scene entries. The client adds the time since the read, picks the longest-held spot over 10 minutes, and lets that one intent bypass `takenSitSpots`. The server still decides. This adds a wire field, though not for pose.
- **Reduced motion, lobby, phone:** `go()` already jumps to the end state, and `atHome` already means the spawn. No special code; verify a tap after panning at 390 px.
- **Tests:**
  - spot choice and tie;
  - pose for own and remote characters, sofa unchanged;
  - arrow step onto a spot;
  - pet tile, order, no sleep;
  - 409 retry and full;
  - hit precedence;
  - button and not-checked-in text in `RoomMap.test.tsx`;
  - takeover either side of 10 minutes;
  - layout move or removal.
- **Dev page:** extend `app/dev/tet-scene/TetSceneDemo.tsx` with three standing members and pets (as `BenchDemo.tsx:120-127`), a lobby, and a clickable case with `move`.

### Risks
- A centred pet may hide much of the owner's legs and outfit; check screenshots early.
- The scene rectangle makes floor behind the backdrop unclickable (arrows still reach it).
- The client walks before the server answers, so a refused member is briefly seen walking in, contrary to "does not move" when its data is stale.
- **SIM-295** edits `placement.ts`, `RoomMap.tsx` and `CheckinPage.tsx`: do not build at the same time.
- **SIM-301** touches only tug art and `TugStage.tsx`: I see no overlap.
- **SIM-299** will need an "own character at rest on a scene spot" signal; expose it cleanly.

### Open questions
1. Should the displaced member see a message? The spec defines none, and today they just jump home. I suggest a short status line.
2. Are the bench wordings above acceptable? "Read stands as sits" does not fix them.
3. Do the texts use the fixed names or the Admin-editable catalog name?
