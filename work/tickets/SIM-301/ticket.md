# SIM-301: Lay the slack rope on the floor when a tug-of-war match ends (GAM-19, GAM-21)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui |
| Gate | none |
| Depends on | SIM-294 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-29 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/626 |

## Goal
When a match ends, the rope lies slack on the floor between the member and the opponent instead of rising in a hump.

## Scope reference
`docs/spec-v1.md`: GAM-19 *Five opponents*, GAM-21 *Sheet*. Corrects art approved in D259 (SIM-291), as seen on the SIM-294 result screen.

## Scope
- The rope in the win and lose frames of the five opponents, and the rope that the sheet draws to meet them.

## Out of scope
- Pull, warning and nap poses, the animals themselves, the slope of the rope during a match, rules, timing and difficulty (D265).

## Acceptance criteria
- [x] On the result, won or lost, against each of the five opponents, the rope lies on the floor between the two sides with no hump and no gap where the sheet's rope meets the frame.
- [x] Only the win and lose frames in `public/sprites/tug.png` change; every other frame and the office atlas stay pixel-identical.
- [x] The generator output stays pinned by its test, and the browser fetches the new sheet instead of a cached one.
- [x] The PR shows the result screen, won and lost, for all five opponents at 390 px.

## Technical notes
- Cause: the win and lose frames draw their rope from rope height at the left edge (`TUG_ROPE_ROWS` in `src/lib/sprites/tug.ts`), so the sheet's rope must climb from the floor to meet them (`src/ui/tug/TugStage.tsx`).
- Generator: `scripts/sprites/tug.mjs`, `pnpm sprites:tug --export`. `TugStage.tsx` is also open to SIM-294.1: do not build both at once.
- Must be merged before SIM-296 shows the switch.

## Test plan
- Unit: pinned generator output, unchanged frames compared with the previous sheet. Manual: `/dev/tug` or `pnpm demo:tug`, screenshots of ten results.

## Notes / answers from Ming
Ming 2026-12-29: "Tạo ticket sợi dây".

## Handoff

### 2026-12-29 — claude — DONE
- Agent calls: 3, tokens as reported: planner×1 sonnet 126k, implementer×1 102k, reviewer×1 96k
- Done: rope redrawn in the ten win and lose frames, straight rope on a decided result, other frames pinned; review PASS on attempt 1.
- In progress / next: Ming merges; SIM-295 is next.
- Gotchas: an unconfirmed or refused result keeps the curved rope (plan default 2).
