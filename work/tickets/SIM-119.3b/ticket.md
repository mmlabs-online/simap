# SIM-119.3b: AI layout compiler and repair step (pure lib)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | architecture |
| Gate | plan-approval |
| Depends on | SIM-119.3 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-11 |
| Claimed by | claude@2026-12-11T05:13Z |
| PR | https://github.com/mmlabs-online/simap/pull/438 |

## Goal
Turn a validated AI layout plan into a real, saveable draft layout, and drive up to two repair rounds when items fail.
Split from SIM-119.3 (slice B of its plan, batch 2026-12-11-1).

## Scope reference
`docs/spec-v1.md` LAY-08; D110, D113, D115; SIM-119.3 `plan.md` → `## Split proposal` and `## Exported interfaces`.

## Scope
- `src/lib/layout-ai/walls.ts`: the wall ring and openings (doors, windows), with a golden test.
- `src/lib/layout-ai/desks.ts`: desk-group expansion into `DeskSlot[]` and placements.
- `src/lib/layout-ai/compile.ts`: `compilePlan(plan, ctx): CompileResult`. Places items incrementally and reserves aisles and door space. Failing items are left out. The final result also passes `validateLayoutSaveSpec`.
- `src/lib/layout-ai/repair.ts`: `startRepair`, `repairStep`, `formatErrorsForModel` and `AI_REPAIR_LIMIT = 2`. It also offers an early-finish path (for example `repairStep(..., { canRepair: false })` or `finishRepair(state)`), so SIM-119.4 can stop on its deadline without another model call.
- The output DTO `AiLayoutResult`.

## Out of scope
- Provider calls and prompt prose (SIM-119.2, SIM-119.4).
- Editor UI (SIM-119.5).

## Acceptance criteria
- [ ] SIM-119.3 AC1, AC3 and AC5, plus the overlap and fixture-on-desk part of AC2, as the SIM-119.3 plan assigns them to slice B.
- [ ] Pure lib (R1). Deterministic. Tests cover each module.

## Technical notes
- Interfaces are fixed in the SIM-119.3 plan (`## Exported interfaces`). Too few desks after the last repair: leftover protected seats go to the tray with a `too_few_desks` warning (proposal, to be confirmed by Ming).
- Size estimate: about 800 product lines and 700 test lines.

## Test plan
- Unit: golden walls, desk expansion, compile placement and gate, repair rounds and early finish.

## Notes / answers from Ming
- Plan approved (2026-12-11, batch 2026-12-11-1); questions answered with the defaults (D191). Merge approved (2026-12-11, batch 2026-12-11-1).

## Handoff
- 2026-12-11 — claude — BACKLOG; created from the SIM-119.3 split proposal (batch 2026-12-11-1).
- 2026-12-11 — claude (batch 2026-12-11-1) — DONE. Compiler, walls, desks, repair implemented; review PASS (3 🟢 nits). Agent calls: planner 1 (reused SIM-119.3 consult), implementer 1, reviewer 1. Next: PR, auto-merge (medium, Merge approved). Follow-ups: too_few_desks counts as a ModelError field; hidden-set unplaced seats vs layout_item_hidden (SIM-119.4/119.5); wall-hung items on the ring; direct test for the gate drop-and-retry path.
