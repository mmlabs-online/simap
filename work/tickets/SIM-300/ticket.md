# SIM-300: Tết bamboo bench scene for the room map (LAY-07)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | M |
| Areas | db, ui, security |
| Gate | plan-approval |
| Depends on | SIM-297 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-29 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/624 |

## Goal
An Admin can place a second Tết scene, a bamboo bench where up to three checked-in members sit together.

## Scope reference
`docs/spec-v1.md`: LAY-07 *Scene items: Tết bamboo bench*, *Sittable items*; PRE-17 *Second scene*; PRE-09. D264, D263 (G2), D262.

## Scope
- Library key `scene.tet.bench`, original code-drawn art, seed migration, three sit spots on the front row.

## Out of scope
- Clicking anywhere on the scene, the "full" text and the 10-minute takeover (SIM-298); the picture (SIM-299); changes to `scene.tet`.

## Acceptance criteria
- [ ] An expand-only migration seeds `scene.tet.bench` ("Tết bamboo bench", group "decor", 3 × 2, blocking, not directional, fixed size) for every existing and new org.
- [ ] The item shows in the layout palette with its preview and can be placed in rooms and lobbies.
- [ ] Three checked-in members can sit on it at once, one per front-row tile, facing the viewer; the other tiles stay blocking.
- [ ] A room with either scene refuses another scene of any kind (422 `scene_limit`).
- [ ] The art shows a yellow wall, round mirror, red couplet scrolls, a mai tree with red lanterns, a bamboo bench with a mat and bánh chưng, and three sitters look seated on the bench and stay clearly visible; Ming approves the review sheet in the PR.
- [ ] The LAY-08 AI generator never places it.

## Technical notes
- Pattern: SIM-297 (art script, seed migration, `SCENE_KEYS`, name override, dev demo). Copy the seed body from the newest migration at that time.
- Sit spots: a `SIT_RULES` entry with a fixed `dir: "s"` in `src/lib/sprites/sit-spots.ts`; the rule already takes the front row.
- Draw the sitters with the real seated frames before fixing the bench height; keep goods at the two ends, clear of faces.
- Re-packs the sprite atlas: do not build at the same time as another ticket that does.
- BUG-046 (seated people painted over a tall item) also shows behind this backdrop.
- Release: an older image drops an unknown placed item, so Admins place it only after rollout.

## Test plan
- Unit: library, sit spots, limit with both scenes, AI exclusion, seed sync. DB: seed for old and new orgs, positions on the three spots.
- Manual: screenshots of the review sheet and of three sitters, in a room and a lobby.

## Notes / answers from Ming
Ming 2026-12-29 (D264): "thêm loại này" with a picture (yellow wall, red couplet scrolls, mai tree with red lanterns, round mirror, bamboo bench with a mat and bánh chưng), then, to the proposal of a second scene where three people sit: "Thêm cảnh chõng tre".

Plan approved (2026-12-29, Ming: "Duyệt plan SIM-300", D267; defaults G1–G3).

## Handoff
### 2026-12-29 — claude — DONE
- Agent calls: 6 in total, about 871k tokens (database-optimizer ×1 107k, frontend-developer ×1 170k, planner ×1 147k, implementer ×1 257k, reviewer ×1 100k, security-ai-generated-code-auditor ×1 90k; default models)
- Done: attempt 1, review PASS, security review without 🔴/🟡, all checks green; PR https://github.com/mmlabs-online/simap/pull/624.
- In progress / next: Ming approves the art and merges. Then SIM-298 (both scenes).
- Gotchas: run the name-clash query before the production deploy; place the bench only after the rollout; keep the row in front of it free.

### 2026-12-29 — claude — BLOCKED (plan approval)
- Agent calls: 3 (database-optimizer ×1 107k tokens, frontend-developer ×1 170k, planner ×1, not reported when this was written; default models)
- Done: consult (db, ui) and plan.md, READY, no blocking questions; no code written, no checks run.
- In progress / next: Ming approves the plan (G1–G3), then `/run SIM-300` implements it.
- Gotchas: BUG-046 is merged, so the technical note about it is stale. Do not build beside another ticket that re-packs the atlas or replaces `map_items_seed`.
