# SIM-302: Bigger xì dách table with chairs: item and placement (GAM-13, LAY-07)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | db, ui, ux, security |
| Gate | plan-approval |
| Depends on | SIM-288, SIM-300 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-29 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/629 |

## Goal
The 7 × 5 xì dách table with seven chairs exists as an item that can be placed and played at; its art and the places of cards and names come with SIM-302.1.

## Scope reference
`docs/spec-v1.md`: GAM-13 *Fixture*, *Chairs*, *Room behind the banker*, *Old 3 × 2 tables*; GAM-15 *Where*; LAY-07 *Xì dách table*. D269; OQ-394, OQ-396, OQ-397 (defaults).

## Scope
- New library item `table.xidach.large` with its migration: seed, and the 4 × 4 size check relaxed for this key only.
- Simple placeholder art; the finished art, cards and names are SIM-302.1.
- Placement rule, one table per room of either kind, open floor inside the set, the editor warning, the hint for old tables.
- Every place that looks for the table finds the old and the new one.

## Out of scope
- Anyone sitting on a chair (SIM-303, SIM-304): until then the chairs only block walking.
- Growing or removing tables already placed; Admin-made items above 4 × 4; turning or resizing the table.

## Acceptance criteria
- [ ] The new item is seeded in every org, old and new, by a forward-only migration; other items stay limited to 4 × 4, in the database too.
- [ ] The seven chairs stand where the GAM-13 table says; the table top and the chairs block walking, the other 13 tiles can be walked on and hold no other fixture or seat.
- [ ] A room holds one xì dách table, old or new (422 `xidach_table_limit`); swapping old for new in one save counts as moving it and a running round goes on.
- [ ] A placed 3 × 2 table looks and plays as before and its room can be saved; it is no longer offered in the palette, and the Xì dách section shows the hint to replace it.
- [ ] With no free tile above columns 2 to 4 the editor shows the GAM-13 warning and still saves.
- [ ] A full round can be opened, bet on, played and revealed at the new table from up to 2 tiles away.
- [ ] With the previous image after a rollback the other fixtures of the room still show; what happens to the new table is written in the migration header.

## Technical notes
- Consult (2026-12-29, code reading): size comes from the org's `map_items` row (`src/lib/sprites/item-spec.ts`); the check is in `db/migrations/20261125200000_map_items.sql`, the app limit in `src/lib/map-items/types.ts`; one key is assumed in `src/lib/validate/layout.ts`, `src/lib/sprites/xidach.ts`, `src/lib/xidach/table-art.ts` and the round gate.
- Draw order: an item has one depth line today; upper sitters must be behind the table top and lower sitters in front of it, so draw the chairs as separate parts.
- Rollback: the previous image does not know the key; it drops the table on read and deletes it at that room's next save.
- Keep the new item out of the palette until SIM-304 is merged, or release SIM-302 to SIM-304 together; the plan picks one.
- SIM-300 redefines the same seed function: build on it. Near the upper end of M: the planner may split off the art as SIM-302.1.

## Test plan
- Unit: chair table, open floor, limit with both kinds, warning, card and name boxes, old table unchanged.
- DB: migration, seed for a new org, size check for other keys, layout save and swap during a round.
- Manual: screenshots of the editor and of a seven-person round, desktop and 390 px; Ming reviews the art (D138).

## Notes / answers from Ming
2026-12-29, Ming: "tôi muốn bàn xì dách to hơn để chacter của người tham gia có thể ngồi xung quanh", then "Theo đề xuất, viết spec" (D269), then "Duyệt & tạo 3 ticket": OQ-394 to OQ-397 at their defaults and these tickets approved.

Split at the plan stage (2026-12-29): art, cards and names are SIM-302.1.

2026-12-29, Ming, before the plan was written: "Duyệt hết, cho merge" (batch 2026-12-29-3). Agrees with the split and the defaults named so far. The plan gate (migration) still needs a line dated after plan.md; the PR is High, so Ming merges it.

2026-12-29, Ming, after reading the plans: "Duyệt 2 plan, mặc định". Plan approved (2026-12-29, batch 2026-12-29-3). Choices 1 to 5 at their defaults. High: Ming merges the PR.

## Handoff

### 2026-12-29 — claude — DONE
- Agent calls: 6 (database-optimizer 141k, frontend-developer 155k, planner 190k shared with SIM-302.1, implementer 319k, reviewer 218k, security 138k tokens).
- Done: built, PASS at the first attempt, security review without 🔴 or 🟡.
- Next: Ming runs query 1 of M-302 before the deploy and merges the PR. Then SIM-302.1.
- Gotchas: flipping `OFFERED_XIDACH_TABLE` in SIM-304 breaks five tests that pin today's state, one of them "SIM-282: two xì dách tables in one room" in `layout.db.test.ts`.
