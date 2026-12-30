# SIM-308: Allow several scenes in one room (LAY-07, PRE-17)

| Field | Value |
|---|---|
| State | DONE |
| Priority | P1 |
| Size | M |
| Areas | ui, ux, api, security |
| Gate | plan-approval |
| Depends on | SIM-298, SIM-299, SIM-300 |
| Needs Ming | M-308 |
| Attempts | 0 |
| Created | 2026-12-30 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/647 |

## Goal
An Admin can place several scenes, such as the Tết corner and the Tết bamboo bench, in one room or lobby. Each scene works on its own: its places, its texts, its takeover and its picture.

## Scope reference
- `docs/spec-v1.md` LAY-07 *Scene items* and PRE-17; OQ-392 names "several per room" as the alternative.
- Ming, 2026-12-30: "Tạo ticket cho phép đặt cả nhiều cảnh". This replaces the one-scene-per-room part of OQ-392 (D262), D263 (G2) and D264. The spec still says one per room: this ticket changes it.
- D170, D262 to D270 otherwise unchanged.

## Scope
- Remove the `scene_limit` rule from the editor, the layout save and the AI layout code.
- Make the server, the map and the picture tell the scenes of a room apart, also two of the same kind.
- Update LAY-07, PRE-17 and OQ-392 in the spec, and record the decision in `work/decisions.md`.

## Out of scope
- New scenes, changes to the art, a limit an Admin can set.
- The limits of other items (jukebox, kiosk, arena, xì dách table, tug-of-war machines).
- The LAY-08 AI generator still never places a scene.

## Acceptance criteria
- [ ] A layout with several scenes, of different kinds or the same kind, saves in a room and in a lobby. Only the existing rules apply (overlap, bounds, 2,000 fixtures).
- [ ] A click on a scene, or on a place in it, only ever leads to a place of that scene. Where the picture areas of two scenes overlap, a click on a place goes to that place, and any other click to the scene drawn in front.
- [ ] When one scene is full, its own "full" text shows, and the member is not sent to another scene. The 10-minute takeover only considers the places of the scene asked for, on the server too.
- [ ] A member who stands in one scene can click another scene and walks there; the old place is freed.
- [ ] Every scene has its own labelled keyboard control; two scenes of the same kind have different labels.
- [ ] A picture shows only the scene the member is in, its people and their pets, and that scene's name. A countdown stops when the member changes scene.
- [ ] Rooms with no scene or one scene behave as before. Moving or removing one scene does not clear the people in another scene that did not change.

## Technical notes
- The limit: `src/lib/validate/layout.ts:189`; also `src/lib/api/error.ts`, `src/lib/layout-editor/save-errors.ts`, `src/lib/layout-ai/compile-gate.ts`, `src/ui/copy/api.ts`, `src/ui/copy/roomlayout.ts`, `src/app/dev/arena-limit/page.tsx`. No migration expected.
- Code that assumes one scene:
  - `src/lib/sprites/scene-spots.ts`: `sceneOf` returns the first scene; `scenePlaces` returns the places of the whole room; `sceneAsk` picks from all of them.
  - `src/server/positions/positions.ts:289-294`: `decideSceneSpot` gets every scene place in the room.
  - `src/lib/scene-picture/cast.ts` (`sceneCast`) and `src/ui/roomlayout/useSceneCast.ts` (`readSceneCast` takes the first scene fixture).
  - `src/ui/roomlayout/sceneMove.ts` and `RoomMap.tsx` (one `place`, one text, one `SceneOverlay`).
- Places need to know which placed scene they belong to, not only its kind.
- Risks: a page still open with the old code during a deploy asks for "any place"; the server must keep it in the scene of the tile it sent. A scene's backdrop reaches 2 tiles above its footprint and can hide the people in a scene right behind it; the Admin sees this in the editor.
- Assumption to confirm at plan approval: no maximum number, because Ming asked for several without a limit.

## Test plan
- Unit: layout validation; click target with two scenes, same kind included; full and takeover per scene (both sides of 10 minutes); picture cast with two occupied scenes; own place key when changing scene.
- DB: a layout with several scenes saves in a room and a lobby; positions stay in the scene that did not change.
- Manual: two scenes in one room with two accounts, on a phone too; screenshots in the PR.

## Notes / answers from Ming
Plan approved (2026-12-30, Ming: "Duyệt plan SIM-308"), with the defaults G1 to G6 and the spec wording. Decision: D274.

## Handoff
### 2026-12-30 — claude — BLOCKED (plan approval)
- Agent calls: 3, about 399k tokens (ux-architect ×1 80k, frontend-developer ×1 123k, planner ×1 196k; default models)
- Done: consult and plan (READY); six choices with defaults, G1 to G6.
- In progress / next: Ming approves the plan; then write the decision row on `main` and implement.
- Gotchas: SIM-306 is in progress and may also change `RoomMap.tsx`; after a rollback the old image refuses layout saves in rooms with several scenes.

### 2026-12-30 — claude — DONE
- Agent calls: 3, about 401k tokens (implementer ×1 158k, reviewer ×1 129k, security ×1 114k; default models)
- Done: attempt 1, review PASS, security without blockers, checks green after merging SIM-306; PR https://github.com/mmlabs-online/simap/pull/647.
- In progress / next: Ming merges, then tries two scenes with two accounts.
- Gotchas: after a rollback the old image refuses layout saves in rooms with several scenes.
