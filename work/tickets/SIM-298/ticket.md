# SIM-298: Standing spots: step into the Tết corner (PRE-17)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | M |
| Areas | api, ui, ux, security |
| Gate | plan-approval |
| Depends on | SIM-297 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-29 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/628 |

## Goal
A checked-in member steps into the Tết corner and stands there facing the viewer, with their pet, next to colleagues.

## Scope reference
`docs/spec-v1.md`: PRE-17 *Stepping in*, PRE-09, PRE-16, VIS-08 *Resting*. OQ-393. D262, D170.

## Scope
- Three standing spots, walking to the best free one, server arbitration with the 10-minute takeover, leaving, the pet at the feet.
- Both Tết scenes (PRE-17 *Second scene*, D264): clicking anywhere on the scene, the labelled keyboard control, the "full" text and the 10-minute takeover also apply to the bamboo bench (SIM-300), where members sit.

## Out of scope
- The picture (SIM-299), extra poses.

## Acceptance criteria
- [ ] Clicking the scene walks the character to the free spot with the shortest path, where it stands facing the viewer; clicking a free spot goes to that spot.
- [ ] A spot holds one member (409 `spot_taken`, then the next free spot); when all are held under 10 minutes, "The Tết corner is full" shows and nobody moves.
- [ ] When the scene is full, a spot held more than 10 minutes goes to the next member (the longest-held first); never under 10 minutes.
- [ ] Characters and pets draw in front of the backdrop; the pet sits at its owner's feet.
- [ ] Check-out, walking away, and removing or moving the scene free the spot; members return to their seat, or the spawn tile in a lobby.
- [ ] The scene works by keyboard; a member not checked in to the room only sees "Check in to this room to step in".

## Technical notes
- Consult finding: the position wire has only `sit`, no pose; keep `sit:true` as "holds a fixed spot" and derive the standing pose from the library rule, so no wire change. `walk-path.ts`, `move.ts` and `pet-follow.ts` hardcode the sit pose.
- The takeover is new server logic in `src/server` positions; positions live in server memory.
- Edits the same map code as SIM-287 and SIM-295: do not build them at once.

## Test plan
- Unit: spot choice, takeover on both sides of 10 minutes, clearing on layout save, standing pose, pet. Manual: screenshots, two members, a lobby, a phone.

## Notes / answers from Ming
Ming 2026-12-29 (D262): "Làm góc Tết trước", then all defaults accepted and these tickets approved: "Duyệt & tạo ticket".

Plan approved (2026-12-29, Ming: "Duyệt plan SIM-298", D268; defaults G1–G4).

## Handoff
### 2026-12-29 — claude — DONE
- Agent calls: 9 in total, about 1351k tokens (api-platform-engineer ×1 99k, frontend-developer ×1 156k, planner ×1 217k, implementer ×2 467k, reviewer ×2 260k, security-ai-generated-code-auditor ×2 152k; default models)
- Done: attempt 2, review PASS after one rework, security review without 🔴/🟡, all checks green; PR https://github.com/mmlabs-online/simap/pull/628.
- In progress / next: Ming merges and checks with real accounts. Then SIM-299 (the picture, both scenes).
- Gotchas: SIM-295 edits the same map files; whichever merges second needs `main` merged in and its checks run again.

### 2026-12-29 — claude — BLOCKED (plan approval)
- Agent calls: 3 (api-platform-engineer ×1 99k tokens, frontend-developer ×1 156k, planner ×1, not reported when this was written; default models)
- Done: consult (api, ui) and plan.md, READY, no blocking questions; no code written, no checks run.
- In progress / next: Ming approves the plan (G1–G4), then `/run SIM-298` implements it.
- Gotchas: do not build beside SIM-295 (same map files).
