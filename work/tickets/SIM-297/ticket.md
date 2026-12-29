# SIM-297: Tết corner scene item for the room map (LAY-07)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | M |
| Areas | db, ui, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-29 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/616 |

## Goal
An Admin can place a Tết corner in a room or lobby; it works as decor even before members can step in.

## Scope reference
`docs/spec-v1.md`: LAY-07 *Scene items: Tết corner*, PRE-17 *Stepping in* (drawing). OQ-391, OQ-392. D262, D229.

## Scope
- Library key `scene.tet`, original code-drawn art, seed migration, one scene per room in the editor and the server.

## Out of scope
- Standing spots (SIM-298), the picture (SIM-299), other scenes, the six decor items (§10).

## Acceptance criteria
- [ ] An expand-only migration seeds `scene.tet` ("Tết corner", group "decor", 3 × 2, blocking, not directional, fixed size) for every existing and new org.
- [ ] The item shows in the layout palette with its preview and can be placed in rooms and lobbies.
- [ ] A layout save that places a second scene in a room is refused with 422 `scene_limit`; the editor says so before saving.
- [ ] The art has a tiled roof, mai and đào, lanterns and lì xì envelopes, with an open front row for three people; Ming approves the review sheet in the PR.
- [ ] The LAY-08 AI generator never places it.

## Technical notes
- Pattern: SIM-255 `plan.md` (art and lists) and `db/migrations/20261229110000_tug.sql` (seed function and backfill, without the ledger part).
- `AI_EXCLUDED_PREFIXES` in `src/lib/layout-ai/brief.ts` does not cover `scene.`: add it.
- `src/ui/no-photo-on-map.test.ts` fails on "photo" in roomlayout and sprites code.
- Release: per the tug migration header, an older image drops an unknown placed item, so Admins place it only after rollout.
- BUG-046 (seated people painted over a tall item) will show behind this backdrop; best fixed first.

## Test plan
- Unit: library, limit, AI exclusion, seed sync. DB: seed for old and new orgs. Manual: screenshots of the editor and map.

## Notes / answers from Ming
Ming 2026-12-29 (D262): "Làm góc Tết trước", then all defaults accepted and these tickets approved: "Duyệt & tạo ticket".

Plan approved (2026-12-29, Ming: "Duyệt plan SIM-297", D263; defaults G1–G5).

## Handoff
### 2026-12-29 — claude — BLOCKED (plan approval)
- Agent calls: 3, tokens about 374k total (database-optimizer ×1 91k, frontend-developer ×1 138k, planner ×1 145k; default models, in/out split not reported)
- Done: consult (db, ui) and plan.md, READY, no blocking questions; no code written, no checks run.
- In progress / next: Ming approves the plan (G1–G5), then `/run SIM-297` implements it.
- Gotchas: branch is claude/beautiful-maxwell-pskw4c. The sprite atlas and snapshots conflict with any ticket that re-packs first: regenerate, never hand-merge.

### 2026-12-29 — claude — DONE
- Agent calls: 3, tokens about 434k total (implementer ×1 236k, reviewer ×1 102k, security-ai-generated-code-auditor ×1 96k; default models, in/out split not reported)
- Done: attempt 1 PASS, no security blockers, all checks green, PR opened.
- In progress / next: Ming approves the art and merges; then SIM-298. BUG-046 before Admins place the scene.
- Gotchas: see the release steps in the PR; people on the front row stand fully below the backdrop.
