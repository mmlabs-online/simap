# SIM-119.3: AI layout plan schema, compiler and repair loop (pure lib)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | architecture |
| Gate | plan-approval |
| Depends on | SIM-105 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | claude@2026-12-11T04:52Z |
| PR | https://github.com/mmlabs-online/simap/pull/436 |

## Goal
Turn the semantic room plan an AI model returns into a valid tile layout deterministically, so the model never has to
place tiles one by one.

## Scope reference
- `docs/spec-v1.md` LAY-08 AI layout generation (Admin); §4 OrgAiSetting / AiLayoutRun; §8 Config.
- `work/decisions.md` D110–D117; R1, R3, R6, R7, R2.
- LAY-01/02/03/07 (footprints from the org catalog, `checkLayoutRules`); LAY-07 phase 2 seat sets (D107).

## Scope
- `src/lib/layout-ai/`: JSON schema and validator for the plan (walls, doors, windows, floor zones, desk groups,
  furniture, decor, summary) and for the size suggestion (`w`, `h`, reason, prompt valid/invalid + reason).
- Compiler: plan + room size + org catalog (only items shown in palette) → `RoomLayout` (perimeter walls, floors per
  zone, desk grids with aisles (each desk group names a visible seat set, default "Standard", and uses its footprints), doors/windows on walls, furniture and decor), footprints from the catalog.
- Validation with `checkLayoutRules`; failures turned into a compact error list for the model; after the repair
  limit, failing items are dropped and listed as warnings.
- Seat reuse mapping (D113): existing seats in sequence order onto new desks; extra desks = new seats; surplus seats
  only if no device and no pending request; otherwise report the minimum desk count.

## Out of scope
- Provider calls and prompts sent over the network (SIM-119.2/.4); UI.

## Acceptance criteria
- [ ] A valid plan compiles to a layout that passes `checkLayoutRules` for the org's catalog.
- [ ] Plan items not in the palette, or outside the room, are rejected with an error the repair loop can send back.
- [ ] Doors and windows sit on walls; desk groups keep their aisle; nothing overlaps where the catalog blocks.
- [ ] Seat mapping keeps existing seat ids/codes, never deletes a seat with a device or pending request, and reports
      the minimum desk count when the plan has too few desks.
- [ ] After the repair limit, the compiler returns the layout without failing items plus a warning list.

## Technical notes
- Pure code in `src/lib/` (R1); no server imports. Can be built before M-127.
- Needs SIM-105 (layout rules take desk and chair footprints from the seat's set). A reused seat keeps its set; the
  compiler never switches a seat's set (that is SIM-112).

## Test plan
- Unit (Vitest): schema validation, each compiler rule, rotated footprints, overlap, seat mapping edge cases.

## Notes / answers from Ming
- Plan approved (2026-12-11, batch 2026-12-11-1); questions answered with the defaults (D191). Merge approved (2026-12-11, batch 2026-12-11-1).
- 2026-12-03 Ming: "hạ ưu tiên có thể làm sau" — moved to the end of the board, priority lowered to P3.
- 2026-12-01 user (brainstorm session): scope of LAY-08 settled (D110–D117). This ticket does not depend on D111/D112.

## Handoff
- 2026-12-11 — claude (batch 2026-12-11-1) — DONE. Slice A implemented (13 new files, 44 tests); review PASS, no 🔴/🟡. Agent calls: consult 1, planner 1, implementer 1, reviewer 1. Next: PR, auto-merge (medium, Merge approved). Follow-ups for SIM-119.3b: perimeter source of truth (frame vs plan), wall-hung registry items on the wall ring, zero-width/bidi chars in cleanText.
