# SIM-108: Place seats by seat set in the layout editor

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, api |
| Gate | none |
| Depends on | SIM-105, SIM-106 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/244 |

## Goal
The editor's seat group lists each visible seat set, and a placed seat stores its set.

## Scope reference
`docs/spec-v1.md` LAY-07 phase 2 *Editor*; LAY-02, LAY-03, LAY-05; D107.

## Scope
- Palette seat group: one entry per visible set (default first).
- Draft and place-tool carry the set; layout save stores `seat_set_id` for new seats.

## Out of scope
- Switching a placed seat's set (SIM-112).

## Acceptance criteria
- [ ] Each visible set appears once in the palette with its preview; hidden sets do not.
- [ ] Placing a set creates a seat with a code (ROO-02) and the chosen set, using the set's footprint for overlap and bounds.
- [ ] A chair-only seat is placed, moved, rotated and removed by its chair tile; removal keeps the SEA-01 guard.
- [ ] Save of a hidden set placed anew is refused (422) and shown in the editor warnings.
- [ ] Existing rooms open and save unchanged.

## Technical notes
- Files: `src/lib/layout-editor/{draft,place-tool,palette}.ts`, `src/ui/roomlayout/{LayoutEditor,Palette}.tsx`, `src/server/layout/save.ts`.
- Risks / open questions: none open (OQ-79 to OQ-88 answered, D107).

## Test plan
- Unit: draft/place-tool tests per mode; component test of the palette.
- Manual: check a Standard room is unchanged.

## Notes / answers from Ming
- 2026-12-03 Ming: "duyệt hết; cho merge cả 5; các câu theo mặc định" — Plan approved (2026-12-03, batch 2026-12-03-2). Merge approved (2026-12-03, batch 2026-12-03-2). Answers (defaults): Q13 palette thumbnail from desk and chair item art; Q14 blocking alert at the top of editor warnings + Save disabled; Q15 reuse layout_item_hidden; Q16 "Seats" heading first; Q17 accepted: the seat-create step (seats POST) stores the set, the PUT body is unchanged.
- 2026-12-02: Ming accepted every default of OQ-79 to OQ-88 ("đồng ý tất cả"), D107.

## Handoff
### 2026-12-03 — claude — DONE
- Agent calls: 3 in build (implementer×1 ~154k, reviewer×1 ~97k, security-ai-generated-code-auditor×1 ~60k) + consult/plan in the batch plan phase
- Done: seats POST carries the set (422 for hidden/unknown/other-org), editor palette per set, grouped create, hidden-set warning, literals removed. Review PASS attempt 1, security PASS. PR #244.
- In progress / next: SIM-109 (map draws per mode, "devices here" marker).
- Gotchas: set read is `for key share` (safe only because updateSeatSet locks `for update`); test should-fixes listed in review.md.
