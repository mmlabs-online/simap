# SIM-280: Xì dách schema, ledger sources and table item (GAM-13, GAM-15, GAM-17)

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P2 |
| Size | M |
| Areas | db, security, architecture |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-29 |
| Claimed by | claude@2026-12-29T01:12:16Z |
| PR | — |

## Goal
The database can store xì dách rounds and their cookies safely, one release before the game uses them.

## Scope reference
`docs/spec-v1.md` §4 (xì dách tables, ledger sources, map item); §6 GAM-13 *Fixture*, GAM-15 *Number size*, GAM-17 *Ledger*; LAY-07; PTS-01, PTS-03, PTS-08. D254, D255.

## Scope
- Settings, round and hand tables; the sources `xidach_hold` and `xidach_return`; the `table.xidach` map item seeded per org.
- The new sources are not earned, not reversible and in no weekly board.

## Out of scope
- Service, API, settings page, art (SIM-281), any UI.

## Acceptance criteria
- [ ] The migration is forward-only and expand-only; the previous image keeps working (R2). `pnpm schema:check` covers it.
- [ ] The database refuses a second open or running round in a room, and a member in two open or running rounds of an org, as banker or player.
- [ ] Every table has `org_id` and org-scoped keys (R6); deleting a room keeps the round record.
- [ ] The ledger accepts the two sources once per member and reference; they never count as earned, in Top Hoa Hậu or in Kẻ hủy diệt cookie, and cannot be reversed.
- [ ] Existing and new orgs get the `table.xidach` item: palette group games, 3 × 2, blocking, fixed size; the AI generator never places it.

## Technical notes
- SIM-280 and SIM-284 must both be live in production one release before SIM-288 (approved 2026-12-29); until then the server refuses to switch the game on, so no xì dách ledger row can exist. An older image would count the new rows as earned.
- Patterns: `db/migrations/20261223120000_pet_battles.sql`, `src/lib/points/sources.ts`. A new map item replaces the whole `map_items_seed` body: check for parallel map item tickets.
- One member in one round, as banker or player, spans two tables: the plan says how the database enforces it (compare `pet_battle_fighters`).
- Check the migration version against `origin/main` and open PRs.

## Test plan
- DB: constraints, seeds, org scope, boards ignoring the new sources, `pnpm schema:check`.

## Notes / answers from Ming
Ming 2026-12-28: "thêm idea làm game xì dách". 2026-12-29 (D254): "1. Làm 2. Cho cho người chọ user làm cái người mở đầu
ván game sẽ làm cái. Tối đa 7 người chơi cho 1 ván bao gồm cái 3. có. ngũ linh ăn gấp đôi 4. không tối đa cược. Rank cược
cho cái quy định". Same day (D255), all defaults accepted and these tickets approved: "Duyệt & tạo 10 ticket".

- 2026-12-29 — Ming: "Duyệt hết, cho merge" (the five plans, both questions with their defaults, merge of SIM-279, SIM-282 and SIM-283).
- Plan approved (2026-12-29, batch 2026-12-29-1)

## Handoff
