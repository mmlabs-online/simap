# SIM-105: Layout rules and placement take desk and chair from the seat's set

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | architecture, api |
| Gate | none |
| Depends on | SIM-104 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/241 |

## Goal
Replace the hardcoded `desk.single` / implied `chair.office` with the seat's set, so desk-only and chair-only seats validate, resolve and place correctly; the Standard set gives exactly today's output.

## Scope reference
`docs/spec-v1.md` LAY-07 phase 2 *Desk-only seat*, *Chair-only seat*, *Chair position*, *Editor* (validation); LAY-02; D107 (2)–(5).

## Scope
- A lib helper (e.g. `seatParts(seat, set)`) returning desk, chair, sit/standing tile, seat box and direction; used by the validator, resolve-layout, placement, walk-path and item-art instead of `SEAT_SPRITES` / direct `chairFor` calls.
- Layout read (`src/server/layout/layout.ts`) returns each seat's set and the catalog rows its items need; save (`save.ts`) checks hidden sets instead of the literal `desk.single`.

## Out of scope
- Editor palette and Map items UI (SIM-108, SIM-107).
- Drawing the "devices here" marker and presence visuals (SIM-109, SIM-110).

## Acceptance criteria
- [ ] For Standard seats, the validator, resolved layout, draw list, walk paths and art entries are identical to before (snapshot / existing tests unchanged).
- [ ] A desk-only seat reserves the near-side chair tile (bounds and overlap) and draws no chair.
- [ ] A chair-only seat's footprint and seat box are the 1 × 1 chair tile, facing its rotation; no desk is drawn or reserved.
- [ ] Placing a hidden set anew is refused with 422; placed seats of a hidden set still save.
- [ ] No `"desk.single"` / `"chair.office"` literals remain outside the default set seed and the library.

## Technical notes
- Files: `src/lib/validate/layout.ts`, `src/lib/sprites/{placement,resolve-layout,walk-path,walk,item-art}.ts`, `src/server/layout/{layout,save}.ts`. Call sites listed in the architect consult (spec D107 work).
- Risks / open questions: none open (OQ-79 to OQ-88 answered, D107).

## Test plan
- Unit: validator and placement cases for all three modes; regression on existing fixtures.
- Manual: check a Standard room is unchanged.

## Notes / answers from Ming
- 2026-12-03 Ming: "duyệt hết; cho merge cả 5; các câu theo mặc định" — Plan approved (2026-12-03, batch 2026-12-03-2). Merge approved (2026-12-03, batch 2026-12-03-2). Answers (defaults): Q1 yes (non-blocking fixture may sit on a chair-only seat's tile); Q2 yes (an unplaced seat of a hidden set blocks the save with 422 until removed).
- 2026-12-02: Ming accepted every default of OQ-79 to OQ-88 ("đồng ý tất cả"), D107.

## Handoff
### 2026-12-03 — claude — DONE
- Agent calls: 7 (consult software-architect×1, api-platform-engineer×1, planner×1 [plan phase, batch]; implementer×1 ~141k; reviewer×1 ~82k; security-ai-generated-code-auditor×1 ~55k)
- Done: seat-shape model (`shape.ts`, `seat-parts.ts`, `frame-key.ts`); validator/resolve/default-layout/walk/draw/art use the seat's shape; layout GET `seatShapes`; save refuses an unplaced seat of a hidden set (422 `layout_item_hidden`). Review PASS attempt 1, security PASS. PR #241.
- In progress / next: SIM-106 (keep lock order: seats before seat_sets); SIM-108 reads the set `for share` in the seats POST; SIM-109 wires seatShapes into the map.
- Gotchas: UI passes no shapes until SIM-108/109, so every seat draws Standard; flaky `members/manage.db.test.ts:504` when test:db overlaps a build.
