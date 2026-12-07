# SIM-140.6: AI layout (LAY-08) offers Admin-created items

| Field | Value |
|---|---|
| State | PLANNING |
| Priority | P3 |
| Size | S |
| Areas | architecture |
| Gate | none |
| Depends on | SIM-140.3 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-06 |
| Claimed by | claude@2026-12-07T09:29:00Z |
| PR | — |

## Goal
The LAY-08 AI layout generator offers new item kinds shown in palette to the model by name, group, size and kind, like library items (D151, OQ-116 default).

## Scope reference
- `docs/spec-v1.md` LAY-07 "Phase 3: New item kinds"; OQ-109 to OQ-117 (answered at their defaults).
- `work/decisions.md` D151 (amends D66 (1)); D66, D67 (catalog rows, placed fixtures keep `sprite_key`), R2, R6, R7.

## Scope
- Catalog prompt and compiler include custom rows shown in palette; the compiler places them through the SIM-140.1 lookup.

## Out of scope
- Changes to how library items are offered.

## Acceptance criteria
- [ ] A generated layout may contain a shown custom item and passes the validator; hidden custom items are never offered.
- [ ] Unit tests for the prompt catalog and the compiler with a custom row.
- [ ] All checks pass.

## Technical notes
- Architect note (2026-12-06): the model does not know what a custom item is for; consider offering only its name/group/size/kind as planned.

## Test plan
- Unit / DB tests as in the acceptance criteria.
- Manual: Ming checks after merge where the ticket changes what Admins or members see.

## Notes / answers from Ming

## Handoff
