# Implementation log — SIM-308

## Attempt 1 — 2026-12-30

### Files touched
| File | Required because |
|---|---|
| `src/lib/validate/layout.ts`, `src/lib/api/error.ts`, `src/lib/layout-editor/save-errors.ts`, `src/lib/layout-ai/compile-gate.ts`, `src/ui/copy/api.ts`, `src/ui/copy/roomlayout.ts`, `src/app/dev/arena-limit/page.tsx` | AC1: `scene_limit` is gone |
| `src/lib/sprites/scene.ts`, `sit-spots.ts`, `scene-spots.ts` | A place knows its placed scene; click target and ask per scene (AC2-AC4) |
| `src/server/positions/positions.ts` | `anySpot` stays in the scene of the tile sent (AC3) |
| `src/ui/roomlayout/sceneMove.ts`, `RoomMap.tsx` | Scene id in ask, refusal and text; one control per scene; G4 |
| `src/ui/roomlayout/useSceneCast.ts` | Picture of the own scene only (AC6) |
| `src/ui/copy/scene.ts` | `sceneLabels` (AC5, G2, G3) |
| `src/app/dev/tet-scene/SeveralScenesDemo.tsx` (new), `TetSceneDemo.tsx` | Demo room for the screenshots |
| `docs/spec-v1.md` | Approved spec wording |

### Tests added / changed
- `validate/layout.test.ts`, `place-tool.test.ts`, `layout/route.test.ts`, `layout.db.test.ts`: the limit tests now expect several scenes to pass.
- `compile.test.ts`, `save-errors.test.ts`: the `scene_limit` cases are deleted.
- `sit-spots.test.ts`, `scene-spots.test.ts`, `cast.test.ts`, `sceneMove.test.ts`, `useSceneCast.test.ts`, `RoomMap.test.tsx`: two or more scenes.
- `copy/scene.test.ts` (new): labels.
- `position-flow.test.ts › two scenes`: A to B, and A, ask B, back to A, for every pair of answers.
- `positions.db.test.ts › with two scenes`: takeover per scene on both sides of 10 minutes; A to B; moving and removing A keeps B.

### Checks (actual output summary)
- typecheck (with check:layers): exit 0; `check-layers: 3050 files, no violations`
- format:check: `All matched files use the correct format.`
- test: `Test Files 1202 passed | 1 skipped (1203)`, `Tests 13435 passed | 7 skipped (13442)`
- build: exit 0, `Compiled successfully`
- test:db (throwaway PostgreSQL 16, C.UTF-8): `Test Files 119 passed (119)`, `Tests 2121 passed (2121)`
- schema:check: `schema check ok`
- Screenshots (`next dev`, `/dev/tet-scene`, desktop and 390 px, scale 2, no page errors): `screenshots/`; the Next dev badge is hidden.

### Deviations from the plan
- `useSceneCast.ts`: when the own character is in no scene and the room has exactly one, that scene is still read
  (the plan says null). This keeps one-scene rooms as before (AC7) and the composed pictures of `PictureDemo.tsx`,
  which have no own character. With two or more scenes it is null, as planned.
- "On A, ask B, back to A": if the ask for B is applied but its answer is lost and the "stay" write then fails, the
  server holds B and the map follows it. This takes two network failures in a row; the flow test states it. A member
  in a one-scene room has the same outcome today between two places.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- On a 390 px map the name tags of three neighbouring members cover each other (existing tag layout).

### Scope self-check
- Could the diff be smaller? no
- Diff size: see `git diff --stat` of the commit; product code is +161 / -101 lines, the rest is tests, the demo, the spec and screenshots.
