# SIM-260: Pet battle schema, ledger sources and arena item (GAM-08, GAM-12)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | db, security, architecture |
| Gate | plan-approval |
| Depends on | SIM-255 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-23 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/572 |

## Goal
Add the data model pet battles need, so battles can later start with safe balances and an older image keeps working.

## Scope reference
`docs/spec-v1.md` §4 PetBattleSettings, PetBattle, PetBattleRound, PointsLedger and MapItem; §6 GAM-08, GAM-09 *One at a time*, GAM-12 *Not earned*; LAY-07 *Pet arena*; PTS-01, PTS-03, PTS-08. D236, D161 / R6, R2, D3.

## Scope
- Expand migration: settings, match and round tables; ledger sources `battle_stake` (−), `battle_payout` (+), `battle_refund` (+); `arena.pet` seeded per org (existing and new orgs).
- Server source lists: the three sources are in the balance, but never in earned totals or the two weekly boards.
- `arena.pet` in the sprite registry with a placeholder, so layouts can load it.

## Out of scope
- Settings screen and `arena_limit` refusal (SIM-263), battle service (SIM-264), final art (SIM-262).

## Acceptance criteria
- [ ] The migration is forward-only and expand-only; the previous image keeps working with it applied (R2).
- [ ] The database allows at most one open or running match per (org, room) and per member (as challenger or opponent), and refuses challenger = opponent.
- [ ] The ledger accepts the three sources only with their correct sign, at most one of each per member and match, and refuses a reversal of them (PTS-03).
- [ ] Balance and Top đại gia include the three sources; earned totals, Top Hoa Hậu and Kẻ hủy diệt cookie do not (DB tests).
- [ ] Every org, existing and new, has the `arena.pet` item: group "games", 3 × 2, blocking, fixed size, not directional, not sittable.
- [ ] `pnpm schema:check` and `pnpm test:db` pass; every new table has `org_id` (R6).

## Technical notes
- Files: `db/migrations/<ts>_pet_battles.sql`, `src/server/points/{sources,balance,ranking}.ts`, sprite registry.
- `map_items_seed` and `points_ledger_before_insert()` are full-body replaces: start from the latest copy. SIM-255 probably replaces the first one too, hence the dependency.
- `SPEND_SOURCES` feeds both "not earned" and the spend board; the battle sources need the first without the second.
- Do not reference a layout fixture by foreign key: a layout save deletes and reinserts fixtures.
- Must be live in production one release before SIM-264: an image without these source lists would count payouts as earned after a rollback.

## Test plan
- DB: constraints, source signs, uniqueness, balance and board sums.
- Manual: apply the migration to a seeded local database, then run the previous build against it.

## Notes / answers from Ming
Ming 2026-12-23 (D236): tactical rock-paper-scissors, arena on the map, both sides stake cookies, all pets equally
strong. Same day: OQ-343 to OQ-356 accepted with their defaults and the eight tickets approved ("Duyệt và tạo 8 ticket").

Plan approved (2026-12-23, batch 2026-12-23-1, Ming: "Duyệt hết, cho merge"). AI exclusion here and no one-arena index: accepted.

## Handoff

### 2026-12-23 — claude — DONE
- Agent calls in BUILD: 3 (implementer 179k, reviewer 119k, security 86k), as reported by the agents
- Done: four tables, three ledger sources, arena item with placeholder; review PASS on attempt 1, no security blockers; PR opened
- In progress / next: Ming merges (High); then SIM-262 and SIM-263
- Gotchas: later seed changes copy this 96-row body; live in production one release before SIM-264
