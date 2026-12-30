Status: READY

# Plan — SIM-308: Allow several scenes in one room (LAY-07, PRE-17)

## For Ming to approve
| # | Choice | Default | Alternative |
|---|---|---|---|
| G1 | How many scenes in one room or lobby? | No maximum. Only overlap, room bounds and the 2,000 fixtures apply. | A fixed maximum, such as 4. |
| G2 | Names of two scenes of the same kind, for keyboard and screen reader | A number at the end: "Step into the Tết corner 1", "Step into the Tết corner 2". Only when a kind appears twice or more. Nothing is drawn on the map. | "(1 of 2)": tells the total, but every name changes when a scene is added. |
| G3 | Order of the numbers and of the Tab key | Top to bottom, then left to right, by where the scenes stand. Moving a scene can change its number. | Order of placing: keeps numbers, but does not match the screen. |
| G4 | A member stands in scene A, has clicked scene B and the server has not answered yet, then clicks A again | The last click wins: the member stays in A and the request for B is dropped. | Ignore the click: the character still walks to B. |
| G5 | A scene placed close behind another | Allowed, no warning. The front picture covers the 2 rows above its footprint, so fewer than 2 empty rows between them hides people in the rear scene. The spec says so. | An editor warning, as a follow-up ticket. |
| G6 | Size | One PR, although it is over the 400-line guide (about 170 lines of product code; the rest is tests and a demo page). | Split it; but removing the limit before the map can tell scenes apart would ship wrong behaviour. |

Approving also accepts the spec wording under *Spec wording*. The "full" text never points to another scene (acceptance criterion 3).

## Scope summary
- Ming, 2026-12-30: "Tạo ticket cho phép đặt cả nhiều cảnh".
- LAY-07 (spec 930-931), **to change**: "At most **one scene per room**, lobbies included: a layout save that places a second is refused (422 `scene_limit`); an org may have many."
- LAY-07 (936), **to change**: "the same one-scene-per-room limit and AI exclusion".
- OQ-392 (6339), **to change**: "at most one scene per room, no limit per org. Alternative: several per room".
- Replaces the one-per-room part of D262, D263 (G2) and D264.
- PRE-17, **kept, now per scene**: "walks to the free standing spot with the shortest path"; "No free spot: the character does not move and the text "The Tết corner is full" shows"; "when no spot is free, the next member takes the longest-held such spot"; "The scene and every character standing on its spots at the flash".

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Several scenes, of any kinds, save in a room and a lobby; only the existing rules apply | `layout.test.ts`, `place-tool.test.ts`, `route.test.ts`; `layout.db.test.ts` (CI). `scene_limit` is left only in the two applied migrations' comments and `work/`. |
| 2 | A click leads only to a place of the scene clicked; a place wins, then the scene in front | `scene-spots.test.ts › sceneAt`, `sceneMove.test.ts › stageTarget` |
| 3 | A full scene shows its own text, no redirect; takeover only inside the scene, on the server too | `sceneMove.test.ts` (two scenes); `positions.db.test.ts` (CI), both sides of 10 minutes |
| 4 | From one scene to another; the old place is freed | `scene-spots.test.ts › sceneAsk`, `position-flow.test.ts`, `positions.db.test.ts` |
| 5 | One labelled control per scene; same kind gives different labels | `copy/scene.test.ts`, `RoomMap.test.tsx`; Tab through the demo |
| 6 | The picture has only the member's scene, people, pets and name; a scene change stops the countdown | `useSceneCast.test.ts`, `cast.test.ts`; the existing `flow.ts:42-46` rule |
| 7 | No scene or one scene as before; changing one scene does not clear another | Existing one-scene tests keep their expected results (only call shapes change); `positions.db.test.ts` |

Local run: `/dev/tet-scene` in `next dev`, the new "several scenes" room, at desktop width and 390 px.

## Ming verification after merge
- Two scenes in one real room with two accounts, also on a phone: walk from one to the other, fill one, take a picture in each.

## Files to create / modify
No file matches a High path. `src/server/` triggers the security review.

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/validate/layout.ts` | Delete lines 54 and 189 and the unused `isSceneKey` import (27) | AC1 | no |
| `src/lib/api/error.ts` (37), `src/lib/layout-editor/save-errors.ts` (21), `src/lib/layout-ai/compile-gate.ts` (74), `src/ui/copy/api.ts` (41), `src/ui/copy/roomlayout.ts` (126) | Delete the `scene_limit` entry | AC1, dead code | no |
| `src/app/dev/arena-limit/page.tsx` | Delete lines 27-28; fix the comment at 3-4 | The code is gone | no |
| `src/lib/sprites/scene.ts` | Comments at 2 and 11: no "one per room" | Wrong after this ticket | no |
| `src/lib/sprites/sit-spots.ts` | `scene?: string` = footprint origin `"x,y"` (19, 56, doc comment) | A place knows its placed scene | no |
| `src/lib/sprites/scene-spots.ts` | Scene ids, list, `sceneAt`, per-scene places and ask | AC2-AC4 | no |
| `src/server/positions/positions.ts` | Lines 290-291: only the places of the scene of the tile sent; doc comment at 154 | AC3 on the server, old pages | no |
| `src/ui/roomlayout/sceneMove.ts` | Scene id in ask, refusal, text and "stay" | AC2-AC4, G4 | no |
| `src/ui/roomlayout/useSceneCast.ts` | Input `scenes`; the cast of the own scene only | AC6 | no |
| `src/ui/copy/scene.ts` | `sceneLabels` | AC5, D36 | no |
| `src/ui/roomlayout/RoomMap.tsx` | About 25 lines at 115, 383-389, 544-548, 567, 751, 1046, 1236-1237, 1339, 1477-1485 | Wiring. **Hotspot** | no |
| `src/app/dev/tet-scene/SeveralScenesDemo.tsx` (new), `TetSceneDemo.tsx` | Demo room: two corners stacked with 2 empty rows, a bench beside them, a small fake server | Screenshots | no |
| Test files under *Tests to write* | Adapt, flip, add | R5 | no |
| `docs/spec-v1.md` | *Spec wording* below | Scope | no |
| `work/decisions.md` | *Decision row* below. The orchestrator writes it on `main` after approval; the implementer does not edit it. | Ticket scope | no |

Not changed: `cast.ts`, `flow.ts`, `scene-hold.ts`, `SceneOverlay.tsx`, `ownMove.ts`, `usePositions.ts`, `position-answers.ts`, `CheckinPage.tsx`, applied migrations.

## Data model / migration
None. Positions are in server memory only.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| PUT | `/api/rooms/[id]/layout` | unchanged | unchanged | 422 `scene_limit` is no longer returned | unchanged (Admin) |
| own position write (`setOwnPosition`) | unchanged | unchanged | unchanged | With `anySpot`, the place given is always in the scene of the tile sent; if that scene is full, 409 `spot_taken` | unchanged |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `validate/layout.test.ts` 1120, 1160 › flipped: corner + corner, corner + bench, bench + bench are ok; two overlapping scenes give `layout_overlap` | AC1 |
| `layout-editor/place-tool.test.ts` 296, 312 › flipped: a second scene of either kind can be placed | AC1 |
| `api/rooms/[id]/layout/route.test.ts` 267, 276 › flipped: `saveRoomLayout` is called | AC1 |
| `layout.db.test.ts` 862, 877 › flipped: several scenes save in a room and in a lobby | AC1 |
| `compile.test.ts` 473, `save-errors.test.ts` 74 › deleted with the code | AC1 |
| `sit-spots.test.ts` 74, 82 › the spots carry `scene: "3,4"` | Identity |
| `scene-spots.test.ts › scenesOf` | Order by row then column whatever the fixture order; ids differ for scenes at rows 0 and 2, whose picture areas start at the same clipped point |
| `scene-spots.test.ts › sceneAt` | Two overlapping areas, same kind: each rear place, each front place, a shared backdrop tile (front wins), a tile outside both |
| `scene-spots.test.ts › sceneAsk` | On A, click B's backdrop, place or keyboard: a place of B; B looks full: `any: true` and a tile of B; on A, click A's backdrop: `none` |
| `sceneMove.test.ts` | B refused twice: B's text over B, never an A tile, the member stays on A; `spotTaken` asks in the refused spot's scene; not checked in: the text of the scene clicked; spot no longer in a scene: no ask, no text |
| `sceneMove.test.ts › the last click wins` (G4) | On A with B asked last: A's backdrop, keyboard control or a taken place of A says "stay" once; with the last ask for A itself, nothing (as today) |
| `position-flow.test.ts › two scenes` | A to B for every server answer; A, ask B, back to A for every server answer: map and server agree on A |
| `useSceneCast.test.ts` | Both scenes occupied: only the own scene's art, people, pets and name; two of the same kind too |
| `cast.test.ts` | The place key differs between two scenes of the same kind |
| `copy/scene.test.ts` (new) | One of a kind: today's label, also beside another kind; two of a kind: "… 1", "… 2" in list order |
| `RoomMap.test.tsx › scene control` | Two corners and a bench: three controls, right labels, top-to-bottom order |
| `positions.db.test.ts` (scene block at 468) | A full, B empty: `anySpot` on A is 409 at exactly 10 minutes; past it, A's oldest is taken over although a B holder is older; A to B frees A's place; moving, then removing A keeps B's holder and held time |

In `positions.db.test.ts`, `sceneWorld` fits at most 5 seats: 3 members in A, 1 in B, 1 asking. With A at (3,4) and B at (6,4), the `post` helper (y = 5) reaches both.

## Approach
1. **Identity.** In `sitSpotsOf`, set `scene` to `` `${x},${y}` `` for scene keys. Footprints cannot overlap, so it is unique in a layout.
2. **`scene-spots.ts`.**
   - `Scene` gains `id`. `scenesOf(fixtures, specs): Scene[]` replaces `sceneOf`, sorted by the fixture's `y`, then `x` (G3; not the clipped picture `y`).
   - `sceneIdAt(grid, tile): string | null`; `isScenePlace` uses it. `scenePlaces(grid, id)`: `id` is required, so the compiler finds every caller.
   - `sceneAt(scenes, grid, tile): Scene | null`: the scene of the place on that tile, else among the areas containing it the one with the largest `y + h`. This is the drawing order (`placement.ts:998`); two overlapping areas cannot tie.
   - `sceneAsk` takes `scene: string`; `on` counts only when the own spot is in that scene. The rest stays.
3. **Server.** `const scene = sceneIdAt(g.grid, probe)`; when `input.anySpot && scene !== null`, call `decideSceneSpot` with `scenePlaces(g.grid, scene)`. No other server change. R6 and R7 are untouched: the same org-scoped store and the same 409.
4. **`sceneMove.ts`.**
   - `stageTarget` takes `scenes` and `grid` and returns the `Scene`, `"tile"` or `"none"`. A real control still keeps its click.
   - `activate(scene, clicked)`, `say(scene, text)`; `SceneWorld.text` becomes `textOf?: (scene: string) => { full; checkIn } | undefined`.
   - `spotTaken` and `sceneRefused` take the scene from the refused spot in the current grid. No scene there: no new ask and no "full" text; other cues stay.
   - **G4.** Remember the scene last asked for, also on a re-ask. When `sceneAsk` gives `none`, the member's place is in the clicked scene and the last ask was for another scene, call `onStay` with the own place. `positions.stay` only writes while an ask waits (`usePositions.ts:263`), so it does nothing otherwise. The existing "own place" branch stays. If the server had already given B, the "stay" write moves the member back to A; if A's place was taken in between, the normal refusal follows.
5. **Picture.** `SceneCastInput.scene` becomes `scenes`. The own scene is `sceneIdAt` of `sceneSpotOf(own, grid)`; without one, `readSceneCast` returns null. Filter `sceneCast(...)` to that id, take the fixture whose origin is the id, and pass that scene to `ownPlaceKey`. The key already holds the place tile, so it differs between scenes.
6. **Copy.** `sceneLabels(scenes): Record<id, string>` gives `label`, or `${label} ${n}` when the kind appears more than once.
7. **`RoomMap.tsx`.** Memoised `scenes`; `sceneMessage` gains `scene`; one `SceneOverlay` per scene, `key={scene.id}`, at the same spot in the DOM, with `message` only on the matching one, so it is announced once. Spread the scenes into the list for `playSoft`. Do not move or reformat other code.
8. **Limit, dev page, demo, spec.** Remove the limit last, so no commit allows several scenes before the map handles them.
9. **Checks and screenshots.** All Checks in `loop.config.md`; `pnpm test:db` locally or in CI. Screenshots into `work/tickets/SIM-308/screenshots/`: the room, a full scene with its text, the keyboard focus on "… 2", a picture, 390 px.

### Spec wording
**Line 149 (MapItem), last sentence.** Replace "and at most one scene is placed per room (proposed, OQ-392)." with:
> and several scenes may be placed per room (OQ-392, D274).

**Lines 930-931 (Tết corner).** Replace "At most **one scene per room**, lobbies included: a layout save that places a second is refused (422 `scene_limit`); an org may have many." with:
> A room or lobby may hold **several scenes**, of different kinds or the same kind, with no maximum of their own (D274): only the normal layout rules apply (overlap, bounds, 2,000 fixtures). PRE-17 *Several scenes in one room* says how they work together.

**Line 936 (bamboo bench).** Replace "the same one-scene-per-room limit and AI exclusion" with:
> the same AI exclusion

**PRE-17, new paragraph after *Second scene (D264)* (after line 2703).**
> *Several scenes in one room (D274).* Each placed scene works on its own, also beside one of the same kind: its spots, texts, 10-minute rule and picture.
> - [ ] A click on a spot goes to that spot's scene. Any other click where the pictures of two scenes overlap goes to the one drawn in front. A taken spot leads to the next free spot of the same scene only.
> - [ ] A full scene shows its own "full" text over itself and never sends the member to another scene; the 10-minute rule looks only at the spots of the scene asked for.
> - [ ] A member in one scene who clicks another walks there once the server gives a spot; only then is the old spot freed. The last click wins: a click on the own scene while the other one is still being asked for keeps the member where they are.
> - [ ] Each scene has its own keyboard control, ordered top to bottom, then left to right. When a kind appears more than once, its controls are numbered in that order ("Step into the Tết corner 1", "Step into the Tết corner 2"); moving a scene can change its number.
> - [ ] A picture shows only the scene the member is in. Changing scene stops a countdown.
> - [ ] Moving or removing one scene does not clear the people in another scene that did not change.
>
> A scene's picture covers the 2 rows above its footprint. With fewer than 2 empty rows between two scenes, one behind the other, the front one hides people in the rear one. The editor allows it.

**Lines 6339-6340 (OQ-392).** Replace with:
> - **OQ-392 Where, and how many?** Any room or lobby, several scenes per room, no limit per org (D274, Ming 2026-12-30: "Tạo ticket cho phép đặt cả nhiều cảnh"). The first default, at most one scene per room (D262), is replaced. *Closed.*

**Change log, new top row.**
> | 2026-12-30 | D274 (Ming: "Tạo ticket cho phép đặt cả nhiều cảnh"): several scenes per room. LAY-07 *Scene items*, §4 MapItem and OQ-392 amended, new PRE-17 *Several scenes in one room*; the code `scene_limit` is gone. Ticket SIM-308. |

### Decision row
> | D274 | 2026-12-30 | A room or lobby may hold several scenes, of any kind, each working on its own (LAY-07, PRE-17). Replaces the one-scene-per-room part of OQ-392 (D262), D263 (G2) and D264. SIM-308 plan approved with G1 to G6: <as answered>. | Ming 2026-12-30: "Tạo ticket cho phép đặt cả nhiều cảnh"; <approval quote> |

D274 is the next free number on this checkout (D272 is reserved for SIM-305). If it is taken on `main`, use the next one here and in the spec.

## Specialist input used
Claims were checked by reading the code; no test was run.

- **Adopted from both:** id from the footprint origin; a place wins, then the front scene; server scene from the tile sent; texts from the refused spot; message only on the matching overlay; no redirect.
- **Label:** UX's "… 1" over the frontend's "(1 of 2)" (G2).
- **Order:** UX's footprint row then column over the frontend's bottom edge then column (G3). Both give the same order today because both scenes are 2 tiles high; the top row does not depend on an item's height. The bottom edge is used only for clicks.
- **Click on the own scene while another is asked for:** the frontend advised leaving it. Rejected: the character would walk away after the member's newest click, while PRE-09 writes and the SIM-298 flow tests follow "a newer action of the member must win". Limited to an ask for *another* scene, so one-scene rooms do not change.
- **Corrected (UX finding 5):** the clipped picture area is indeed not unique, but `ownPlaceKey` also holds the place tile, so keys do not collide today. `cast.ts` stays as it is.
- **Confirmed (frontend):** clearing after a layout save is per position (`positions.ts:87-95`), so AC7 needs tests, not code.
- **Not taken:** UX's follow-ups (hint to another scene, editor warning, occupancy in the label, Admin-set names).

## Assumptions
- **Hotspot.** SIM-306 (IN_PROGRESS) changes the xì dách panel and `CheckinPage.tsx`, possibly `RoomMap.tsx`. This plan does not touch `CheckinPage.tsx` or xì dách code. Expect a rebase for whichever merges second. Its plan is on another branch and was not read. The spec change log is a likely small conflict too.
- **During a deploy.** An old page may ask for a place in another scene than the one clicked; the new server keeps it in the scene of the tile sent. A new editor against an old server still gets 422 `scene_limit`, shown as a general save error, until the server is updated.
- **Rolling back** the image after an Admin has placed several scenes: those rooms still load with all scenes (`resolve-layout.ts` checks fixtures one by one), but the old code handles only one scene correctly and refuses a layout save or a room resize until the extra scenes are removed.
- A bench sitter's pet may rest beside the bench inside a neighbouring scene's area. The picture still shows only the member's scene, its people and their pets.
- Two scenes of one kind give the same picture title and file name (the item's catalog name, as today).

## Blocking questions
None.

## Split proposal
None. Over the size guide mostly through tests and the demo; the parts are not safe to release separately (G6).
