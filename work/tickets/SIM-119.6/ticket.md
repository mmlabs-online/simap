# SIM-119.6: AI layout generation from an uploaded floor-plan image (later phase)

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P3 |
| Size | M |
| Areas | api, ui, security |
| Gate | none |
| Depends on | SIM-119.5b |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | — |

## Goal
An Admin can upload a floor plan or sketch image for a room: it shows as a reference background under the tiles in the
layout editor (adjustable opacity) and is also input to the AI layout steps (D121, merged from SIM-096).

## Scope reference
- `docs/spec-v1.md` LAY-08 AI layout generation (Admin); §4 OrgAiSetting / AiLayoutRun; §8 Config.
- `work/decisions.md` D110–D117; R1, R3, R6, R7, R2.
- LAY-08 "Later phase: image upload"; D121 (floor-plan background merged from SIM-096).

## Scope
- To be scoped when phase 1 has shipped (image limits, formats, whether the image is stored, size inference).

## Out of scope
- Everything in phase 1 (SIM-119.1–.5).

## Acceptance criteria
- [ ] To be written from the spec when this phase is scoped (re-run `/idea` first).

## Technical notes
- Likely needs a spec update before planning.

## Test plan
- To be written with the plan.

## Notes / answers from Ming
- 2026-12-03 Ming: "hạ ưu tiên có thể làm sau" — moved to the end of the board, priority lowered to P3.
- 2026-12-01 user (brainstorm session): scope of LAY-08 settled (D110–D117). Image input is a later phase (D110).

## Handoff
