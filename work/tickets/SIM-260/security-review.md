## Attempt 1

# Security review: SIM-260, attempt 1

**Result: no 🔴 blockers and no 🟡 should-fix items. There are three 💭 notes, all for SIM-264.**

I reviewed by reading only. I did not run any SQL or tests. Check results, including the previous-build check, are taken from `impl-log.md`.

## Findings

### 💭 1. `stake` and both pet ids can still change while a match is running
- **Where:** `/home/user/simap/db/migrations/20261223120000_pet_battles.sql:128-133`
- **Risk:** The guard fixes `org_id`, `id`, the fighters and ended rows. It does not fix `stake`, `challenger_pet_id` or `opponent_pet_id` once `status = 'running'`. If later code changed `stake` after both stakes were debited, `battle_payout` (2 x stake) or `battle_refund` would no longer match the debits, so cookies would be created or lost (CWE-840). Nothing writes to this table yet, so it cannot be exploited today. The approved plan chose the fighter-only guard.
- **Fix (SIM-264):** Never put `stake` in an UPDATE, set the pets only in the acceptance UPDATE, and take payout amounts from the locked match row. For a database backstop, a later migration can add this to the guard: `or (old.status = 'running' and (new.stake <> old.stake or new.challenger_pet_id <> old.challenger_pet_id or new.opponent_pet_id is distinct from old.opponent_pet_id))`. `challenger_pet_id` must stay writable while the row is open.

### 💭 2. The ledger key does not stop a payout and a refund for the same match
- **Where:** `/home/user/simap/db/migrations/20261223120000_pet_battles.sql:270-284`
- **Risk:** `points_ledger_org_member_source_ref_key` includes `source`. It stops two payouts to one member for one match. It does not stop one payout plus one refund, or a payout to each fighter. The sign check covers direction only, not the amount or that `ref` is a real match in the org. The plan already rejected an extra index and gave this rule to SIM-264.
- **Fix (SIM-264):** Settle in one transaction: lock the match row (`for update`, by `org_id` and `id`), check it is still `running`, write the ledger rows and set `finished`. Test concurrent settlement, and test that each finished match sums to 0. Use the server-generated `pet_battles.id` as `ref`, never a request value.

### 💭 3. The pet foreign keys prove the org, not the slot or the owner
- **Where:** `/home/user/simap/db/migrations/20261223120000_pet_battles.sql:56-59`
- **Risk:** The keys accept any `wardrobe_items` row of the org, including a hat or a pet the member has not unlocked. There is no cross-org exposure.
- **Fix (SIM-264):** Read the pet from the member's saved look on the server, or check `slot = 'pet'` and the unlock. Do not trust a pet id from the request body.

## Checked, no issue

**Org scoping (R6)**
- All four new tables have `org_id uuid not null`, and it leads every primary key, unique key and index.
- Every foreign key is composite on `org_id`: members, wardrobe items and matches. The referenced unique keys exist.
- `room_id` has no foreign key, so the database does not prove the room belongs to the org. The spec requires this (plain value). SIM-264 must check the room by `org_id` before opening a challenge.
- The trigger function filters its delete and fills its inserts from the row's own `org_id`.
- `map_items_seed` writes only `p_org`. The backfill takes `org_id` from `map_item_catalogs`, and its clash test is scoped to the same org.
- No migration in this repo uses row-level security. Access is enforced in the server layer, so its absence on the new tables is consistent.

**One live match**
- The partial unique index covers the room, and `pet_battle_fighters_pkey` covers the member in either role. There is no `on conflict`, so parallel requests fail with 23505.
- `challenger_id <> opponent_id` is null while a challenge is open. It is enforced at acceptance, because `pet_battles_state_check` then requires an opponent.
- I found no null loophole in the state, ended, outcome, winner or resolved checks.

**Expand-only (R2)**
- The file adds new tables, a new function and trigger, inserted catalog rows, wider checks and two same-signature function replacements. It updates and deletes no existing row, and it is the newest migration.

**Ledger compared with `20261221100000_cookie_gifts.sql`**
- That file is the latest earlier definition of all three objects.
- Source check: all 17 earlier sources are kept, plus the three new ones.
- Sign check: `battle_stake` is in both negative lists. The other two sources must be positive.
- `points_ledger_before_insert()`: the body is the same and all nine earlier refused sources are kept, plus the three new ones. `gift_received` stays reversible, as before.

**Seed compared with `20261223110000_map_items_tet.sql`**
- That file is the latest earlier seed body. All 95 rows are kept with the same names, groups and sizes. The only addition is `arena.pet` (games, 3 x 2), for 96 rows.

**`/home/user/simap/src/lib/points/sources.ts`**
- The list matches the database check in content and order.
- Balance (`src/server/points/balance.ts:34`) and Top đại gia (`src/server/points/ranking.ts:30`) sum all rows, so they include the three sources.
- Earned totals exclude them through `NOT_EARNED_SOURCES`.
- Top Hoa Hậu uses an explicit list (`kudos`, `gift_received` and their reversals), so it excludes them.
- Kẻ hủy diệt cookie uses `SPEND_SOURCES` plus `music_refund`, so it excludes them.
- Reversals are refused with 422 before any write (`src/server/points/reversals.ts:61`), and the trigger is the backstop.
- The SQL lists are built from constants, so there is no injection path.

**`/home/user/simap/src/lib/layout-ai/brief.ts:31`**
- `arena.pet` is left out of the brief. The schema, `src/lib/validate/layout-ai.ts:355` and the visible-item set in `src/lib/layout-ai/compile-gate.ts:154` are all built from the brief's items, so the exclusion is not only a prompt instruction.
- The change adds no new untrusted input to the prompt.

**Secrets**
- I found none in the files I read.

## Follow-ups (out of scope)
- **SIM-264:** apply the three fixes above and check the room's org.
- **SIM-264:** never return or log an opponent's move from an unresolved `pet_battle_rounds` row (the warning is at migration lines 89-90). Select explicit columns, and test that the answer contains no opponent move before `resolved_at` is set.
- **Release order:** this must be in production one release before SIM-264. Otherwise a rollback counts payouts as earned.
- **Before the production deploy:** run the name-clash query at migration lines 11-13 and take the backup.
- **Later seed changes (SIM-255 slice 2):** start from this 96-row body.
