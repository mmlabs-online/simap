# SIM-308 frontend consult (read-only; nothing changed, no tests run)

## Findings
- **The scene assumption is narrow:** `sceneOf` returns the first scene (`src/lib/sprites/scene-spots.ts:17-27`), `scenePlaces` returns every scene place (`:33-37`), and places carry only `scene?: true` (`src/lib/sprites/sit-spots.ts:19,56`).
- **Server:** `src/server/positions/positions.ts:290-294` hands all scene places to `decideSceneSpot`. `decideSceneSpot` itself (`src/lib/realtime/scene-hold.ts:15-40`) is already correct for whatever places it gets.
- **Switching scene would not work today.** `sceneAsk` returns `none` for a member already on any scene place who clicks a place that is not offered (`scene-spots.ts:78-84`). With per-scene places, "on" must mean "on this scene", or AC4 fails.
- **The old place is already freed on accept.** The store holds one entry per member (`positions.ts:303-310`), and a refusal returns before the write (`:293`).
- **The countdown already stops on a scene change.** `ownPlaceKey` is null while walking and differs per scene and place (`src/lib/scene-picture/cast.ts:43-52`), and the reducer cancels on it (`src/lib/scene-picture/flow.ts:42-46`, plus the check at `useScenePicture.ts:119`).
- **Picture:** `readSceneCast` takes the first scene fixture (`src/ui/roomlayout/useSceneCast.ts:84-87`), while `sceneCast` collects people from all scene places.
- **Layout-save clearing** is per position (`positions.ts:87-95`, `:371-386`), so an unchanged second scene keeps its people. No server change is needed for AC7.

## Recommendations

**1. Identity of a placed scene (AC2, AC3, AC5)**
- In `sit-spots.ts`, change `scene?: true` to `scene?: string`, holding the footprint origin `"x,y"`. `sitSpotsOf` already receives x and y, so no signature or `walkGrid` change is needed. Origins are unique because footprints cannot overlap, and two scenes of the same kind are told apart.
- In `scene-spots.ts`:
  - `Scene` gains `id` (the same string).
  - `sceneOf` becomes `scenesOf(): Scene[]`, sorted by bottom edge (`y + h`), then x.
  - `scenePlaces(grid, id)` takes a required id, so the compiler finds both callers.
  - `isScenePlace` tests `!== undefined`.

**2. Server (AC3)**
- One change at `positions.ts:291`: pass the scene id of `probe` (the tile sent) to `scenePlaces`. An old page sending `anySpot` then stays in that tile's scene, and the takeover is limited to it.
- No protocol or `PositionWrite` change and no migration.

**3. Click resolution (AC2)**
Add a pure helper and use it in `stageTarget` (`sceneMove.ts:29-37`), returning the scene instead of the string `"scene"`:
1. If `grid.sitSpots[tile].scene` is set, take that scene (a place wins).
2. Otherwise take, among the scenes where `inScene` is true, the one with the largest `y + h` (drawn in front).

There are no ties: overlapping areas overlap in x, so non-overlapping footprints must have different bottom rows. The front row is also the depth line (`placement.ts:973-998`), so this matches drawing order. Keep today's rule that a control keeps its click.

**4. Ask, accept, refuse (AC3, AC4)**
- `sceneAsk` takes `scene: string`. `places = scenePlaces(grid, scene)`, and `on` is set only when the member's spot belongs to that scene. The rest of the function is unchanged.
- `sceneMove.activate(sceneId, clicked)`. Keep the "stay here" branch (`:80-85`) as it is.
- `spotTaken` (`:97`) and `sceneRefused` (`:110-115`) derive the id from `grid.sitSpots[spot]`. If it is gone (layout changed), do not ask or say anything.
- `SceneWorld.text` (`:25`) becomes `scenes`, with texts looked up by key in `sceneCopy`. `say(sceneId, text)` carries the id so the bubble shows on the right scene.
- `position-answers.ts`, `position-queue.ts` and `enter()` (`ownMove.ts:335`) need no change.

**5. Controls in `RoomMap.tsx` (AC5, AC7)**
- Replace `place`/`sceneText` (`:384-389`) with the list, and render one `SceneOverlay` per scene at `:1477-1485`, keyed by id. Pass `message` only to the matching one. `SceneOverlay.tsx` needs no change.
- Spread all scenes into the soft avoid list for **Play** (`:1046`).
- Number labels only when a kind appears more than once, in the sorted order, for example "Step into the Tết corner (2 of 2)". Put the formatter in `src/ui/copy/scene.ts` (D36). A single scene keeps today's label.

**6. Picture (AC6)**
- In `readSceneCast`, derive the scene id from the own motion's spot and return null without one.
- Then filter `sceneCast(...)` to that id and pick the fixture whose `x,y` equals it.
- `SceneCastInput.scene` becomes `scenes`, and `placeOf` passes the member's scene to `ownPlaceKey`.
- `cast.ts`, the flow reducer and the compose code stay unchanged.
- A viewer who is not checked in but has an own spot still gets `place: null`, as `useSceneCast.test.ts:81` expects.

**7. Removing the limit and docs (AC1)**
- Delete `validate/layout.ts:54,189`, `lib/api/error.ts:37`, `compile-gate.ts:74`, `save-errors.ts:21`, `copy/api.ts:41`, `copy/roomlayout.ts:126` and the lines at `dev/arena-limit/page.tsx:27-28`.
- Fix the "one per room" comments in `lib/sprites/scene.ts:2,11`.
- Spec: lines 149, 930-931, 936, 6339, plus PRE-17 near 2715-2728 ("full", takeover and picture are per scene). Add the entry in `work/decisions.md`.

**8. Tests**
- **Flip the existing refusal tests:**
  - `validate/layout.test.ts:1120-1170`
  - `place-tool.test.ts:294-322`
  - `rooms/[id]/layout/route.test.ts:267-283`
  - `layout.db.test.ts:862-890`
  - `compile.test.ts:473`
  - `save-errors.test.ts:74`
- **Adapt to the new shapes:** `sit-spots.test.ts:74,82`, `scene-spots.test.ts`, `sceneMove.test.ts`, `useSceneCast.test.ts`, `cast.test.ts`, `position-flow.test.ts`.
- **New unit tests:**
  - Resolution with two vertically overlapping scenes: rear place, shared backdrop tile, each place, same kind.
  - `sceneAsk` from scene A to B, including B full: `any: true`, never an A tile.
  - `spotTaken` and `sceneRefused` stay in the refused spot's scene and speak that scene's text.
  - Picture cast with both scenes occupied.
  - Own place key changes between scenes and cancels a countdown.
  - Labels for two of a kind, and unchanged for one.
- **New DB tests in `positions.db.test.ts`:**
  - A full scene A with B empty gives 409 under 10 minutes.
  - Past 10 minutes it takes over only in A, even if a B holder is older.
  - Switching clears the old place.
  - Saving a move or removal of A keeps the B holders.
- **Screenshots:** add a second, overlapping scene to `src/app/dev/tet-scene/TetSceneDemo.tsx`.

## Risks
- **Old page during deploy:** its client still lists all scene places, so it may ask for a tile in another scene than the one clicked. The server change keeps it within the tile's scene. This is brief and acceptable.
- **Stacked scenes:** the front backdrop hides people in the rear scene, whose places can still be clicked.
- **No maximum:** each scene adds a tab stop, and many same-kind labels get tedious.
- **Adjacent scenes:** arrow keys can step from one scene's place to the next one's. This is normal movement, not a click, and the refusal retry then stays in the stepped-to scene.
- **Bench pets:** a pet may rest inside a neighbouring scene's area. The picture still shows only the member's scene, its people and their pets, but may crop wider.
- **Identical titles:** two scenes of one kind give the same picture title and file name. I think this is fine.

## Open questions
- Is the "(1 of 2)" label wording acceptable? A position word such as "left" or "right" is unreliable with more than two.
- Should clicking the backdrop of your own scene cancel a still-pending ask for another scene? Today it returns `none`, so the character may still walk away. Only a click on your own place cancels it (`sceneMove.ts:82`). I recommend leaving it.
- No maximum number: confirm at plan approval, as the ticket already assumes.
