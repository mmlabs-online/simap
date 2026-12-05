# SIM-109: Draw desk-only and chair-only seats on the room map

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui |
| Gate | none |
| Depends on | SIM-105 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/246 |

## Goal
Room maps show each seat with its set's desk and chair, and a chair-only seat with devices shows a "devices here" marker.

## Scope reference
`docs/spec-v1.md` LAY-06 (D107 bullet), LAY-07 phase 2 *Chair-only seat*; D107 (5).

## Scope
- Draw list per mode; seat state overlays anchored to the seat box.
- "Devices here" marker for chair-only seats with devices.

## Out of scope
- Presence visuals (SIM-110).

## Acceptance criteria
- [ ] Desk-only seats draw only the desk; chair-only seats draw only the chair; Standard seats are unchanged.
- [ ] Seat state overlays (empty, occupied, mine, cannot seat) show on every mode.
- [ ] A chair-only seat with devices draws no device sprites and one marker that is not colour alone; without devices, no marker.
- [ ] Click and keyboard focus open the seat detail on all modes.

## Technical notes
- Files: `src/lib/sprites/{placement,overlay}.ts`, `src/ui/roomlayout/**`.
- Risks / open questions: none open (OQ-79 to OQ-88 answered, D107).

## Test plan
- Unit: placement draw-list tests per mode.
- Manual: check a Standard room is unchanged.

## Notes / answers from Ming
- 2026-12-03 Ming: "duyệt hết; cho merge cả 5; các câu theo mặc định" — Plan approved (2026-12-03, batch 2026-12-03-2). Merge approved (2026-12-03, batch 2026-12-03-2). Answers (defaults): Q18 HTML badge (glyph + "Devices here") in the seat button; Q19 glyph + text at all zooms.
- 2026-12-02: Ming accepted every default of OQ-79 to OQ-88 ("đồng ý tất cả"), D107.

## Handoff
### 2026-12-03 — claude — DONE
- Agent calls: 2 in build (implementer×1 ~61k, reviewer×1 ~49k) + consult/plan in the batch plan phase
- Done: map and check-in pass seatShapes; "Devices here" marker on chair-only seats with devices; overlays per mode. Review PASS attempt 1. PR #246.
- In progress / next: SIM-110 (presence at desk-only and chair-only seats); add the skipped RoomMap spy and chair-only avatar tests there.
- Gotchas: check-tokens guard rejects `gap-0.5`.
