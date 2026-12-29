# SIM-290: Tug-of-war schema, ledger sources and machine item (GAM-18, GAM-20, GAM-22)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | db, security, architecture |
| Gate | plan-approval |
| Depends on | SIM-280 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-29 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/607 |

## Goal
The database can store plays safely and pays at most one win per member, opponent and week.

## Scope reference
`docs/spec-v1.md`: §4 TugSettings, TugPlay, MapItem, PointsLedger; GAM-18 *Fixture*, GAM-20 *Reward*, GAM-22 *Ledger*; LAY-07 *Tug-of-war machine*. OQ-377, OQ-380; R2, R6, D168. D256, D257.

## Scope
- Expand-only migration: settings and plays tables, ledger sources `tug_play` and `tug_reward`, `machine.tug` seeded for existing and new orgs.
- The two sources in `src/lib/points/sources.ts` and the boards; their history labels, because every source needs one.

## Out of scope
- Service, API, settings page, art, showing the game.

## Acceptance criteria
- [x] The database refuses a second paid win for the same member, opponent and week, and a second running play of one member.
- [x] `tug_play` rows are negative and `tug_reward` rows positive; neither can be reversed.
- [x] Neither source counts as earned or in Top Hoa Hậu; the fee counts in Kẻ hủy diệt cookie and the reward is not subtracted.
- [x] The xì dách sources and map item from SIM-280 still work after the migration.
- [x] `machine.tug` is 2 × 1, blocking, group "games", in every org, and the AI generator never places it.
- [x] The previous image keeps working on the new schema (R2).

## Technical notes
- **Never build in parallel with SIM-280.** Both replace the ledger checks, the reversal trigger and the whole `map_items_seed` body; this migration must contain the values of both.
- SIM-290 and SIM-293 must both be live in production one release before SIM-296 (D258): an older image counts unknown sources as earned.
- A layout save deletes and re-inserts fixtures (`src/server/layout/save.ts`), so a play stores room and tile, not a fixture id.
- Before planning, check how the migrator treats migrations that arrive out of order.
- From SIM-289: the play row also stores the rules version (small integer) and the seed as `bigint` (it is a uint32).

## Test plan
- Unit: source lists in sync with SQL. DB: `pnpm schema:check`, both unique rules, signs, reversal refused, seed for old and new orgs, boards.

## Notes / answers from Ming
Ming 2026-12-29 (D256): "ý tôi là game 1 người chơi với máy chứ k phải 2 đội chơi"; "làm luôn không thử, các mức thưởng sẽ
lần luọc là 50 100 200 300 500 cookie, 1 lượt chơi tốn 50 cookie. Có thể đặt nhiều máy trong sảnh". Same day (D257), all
defaults accepted and these tickets approved: "Duyệt & tạo 8 ticket".

Plan approved (2026-12-29): Ming "Duyệt plan SIM-290", all four defaults (D258).

## Handoff

### 2026-12-29 — claude — BLOCKED (plan approval)
- Agent calls: 3 (database-optimizer×1 137k tokens, software-architect×1 157k, planner×1 182k)
- Done: consults and plan (`Status: READY`, four questions with defaults, no blocking question).
- In progress / next: Ming approves the plan (M-274), then `/run SIM-290` implements it.
- Gotchas: do not build in parallel with SIM-281 (same sprite atlas); check the migration version against `main` and open PRs; after approval apply the ticket edits listed in the plan.

### 2026-12-29 — claude — DONE
- Agent calls: 7 with the plan run, tokens as reported (last total of each resumed agent): consults 137k + 157k, planner 182k, implementer×2 185k, reviewer×2 138k, security×2 112k
- Done: migration, ledger sources, machine item, placeholder; review PASS on attempt 1. Attempt 1b is not a rework: it closes security finding 1 (no delete or truncate) before the migration is applied; reviewed again, PASS.
- In progress / next: Ming merges (High). Then SIM-291.
- Gotchas: re-pack the atlas if SIM-281 (PR 606) merges first; rename the migration if a newer one lands first; checks ran on Postgres 16, CI runs 17.
