# SIM-112: Switch a placed seat to another seat set in the editor

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, api |
| Gate | none |
| Depends on | SIM-108 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/254 |

## Goal
Let an Admin change a placed seat's set without losing its code, occupant or devices.

## Scope reference
`docs/spec-v1.md` LAY-07 phase 2 *Switching a placed seat's set*; D107 (7).

## Scope
- Editor control on a selected seat to pick another visible set; save keeps the seat record.

## Out of scope
- Bulk switching.

## Acceptance criteria
- [ ] Selecting a seat offers the other visible sets.
- [ ] When the new set's footprint fits without overlap, save keeps the seat id, code, occupant and devices and stores the new set.
- [ ] When it does not fit, the editor warns and the save is refused (422).
- [ ] The change is audited.

## Technical notes
- Files: `src/ui/roomlayout/**`, `src/lib/layout-editor/**`, `src/server/layout/save.ts`.
- Risks / open questions: none open (OQ-79 to OQ-88 answered, D107).

## Test plan
- Unit: draft swap tests; DB test that the seat record is kept.
- Manual: check a Standard room is unchanged.

## Notes / answers from Ming
- 2026-12-03 Ming: "duyệt hết; cho merge 110, 112; các câu theo mặc định" — Plan approved (2026-12-03, batch 2026-12-03-3). Merge approved (2026-12-03, batch 2026-12-03-3). Answers (defaults): Q13 keep the person's spot and facing; Q14 unsupported rotation falls back to 0; Q15 seatSetId only on changed seats; Q16 one seat.set_change audit row per switched seat; Q17 same set is a no-op; Q18 single selection; Q19 one PR.
- 2026-12-02: Ming accepted every default of OQ-79 to OQ-88 ("đồng ý tất cả"), D107.

## Handoff
### 2026-12-03 — claude — DONE
- Agent calls: 6 (consult frontend-developer×1 ~61k, api-platform-engineer×1 ~50k, planner×1 ~140k, implementer×1 ~140k, reviewer×1 ~76k, security-ai-generated-code-auditor×1 ~64k)
- Done: switch a placed seat's set (inspector select, draft op, optional seatSetId on PUT, server checks, audit). Review PASS attempt 1, security PASS. PR #254.
- In progress / next: batch done after merge; next SIM-111.2, SIM-111.3, SIM-121.
- Gotchas: new client → old server gives 400 only for a save that switches a set (deploy window).
