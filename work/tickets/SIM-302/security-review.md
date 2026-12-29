# Security review: SIM-302

## Attempt 1

**SIM-302 security review: no 🔴, no 🟡, three 💭.**

I read the current files only. I had no shell, so I did not view the `origin/main` diff or run any tests.

## Findings

**💭 1. An org created during the migration can miss the new row**
- **Where:** `/home/user/simap/db/migrations/20261229140000_map_items_xidach_large.sql:153-163`
- **Scenario:** A first-member insert is already running the old seed body and has an uncommitted `map_item_catalogs` row. The backfill cannot see that row, and the old body then inserts only 105 items. The org is marked as seeded, so it never gets `table.xidach.large`. After SIM-304, placing the table there gives 422 `layout_unknown_sprite`, and the old table is retired too. No data or cookies are lost. Earlier seed migrations share this pattern.
- **Fix:** Run this after the deploy and before SIM-304. Re-run the backfill insert in a new migration if it returns rows:
  `select c.org_id from map_item_catalogs c where not exists (select 1 from map_items m where m.org_id = c.org_id and m.builtin_key = 'table.xidach.large');`

**💭 2. The table lookup has no order**
- **Where:** `/home/user/simap/src/server/pet-battle/arena.ts:35-36`
- **Scenario:** `any(...) limit 1` picks arbitrarily if a room holds both tables. The save rule prevents that, so only a manual DB edit could cause it. The effect would be inconsistent reach checks, not wrong payment.
- **Fix (optional):** add `order by f.sprite_key, f.id`.

**💭 3. The name-clash pre-check has not been run on production** (impl-log, "Not checked")
- **Scenario:** Two clashing names in one org raise 23505 and abort the migration.
- **Fix:** run the header query (lines 15-17) before deploying.

## Checked, no finding

- **Migration:**
  - The migrator wraps it in a transaction, so `set local lock_timeout` applies. The exclusive lock lasts until commit, on a small table.
  - `builtin_key`, `w` and `h` are `not null`, so the `case` check has no NULL gap. The large key must be 7 x 5; every other key, custom included, stays within 4 x 4.
  - The seed function keeps its signature and invoker rights. It sets no `search_path`, as before, so there is no new escalation. The seed list matches SIM-300 plus one row.
  - No existing row is updated or deleted.
- **Org scoping (R6):** The changed queries in `arena.ts`, `settle.ts`, `settings.ts` and `save.ts` keep `org_id = $1`, with org-matched joins. Keys are server constants or bound parameters. Pet battles still pass only `ARENA_KEY`; tug has its own lookup.
- **Placing the table while it is not offered:** The PUT route never passes `offered`. `refuseNewHidden` (`save.ts:302`) compares against the stored count under the room lock and answers 422 `layout_item_hidden`. This is the only non-test code that inserts fixtures.
- **Oversize items and custom art:** The fixed size gives 422 `item_fixed_size`. Setting a sprite, uploading an image or removing one gives 422 `not_allowed`, before any Drive call. The 7 x 5 frame fits no other item.
- **Layout rules:** Both keys count toward the limit. Rules run again on the server with catalog sizes, so skipping the client check gains nothing.
- **Cookies:**
  - **Swap:** delete and insert share one transaction, and each table check is a single statement, so no reader sees a gap. Rounds store no table key.
  - **Removal:** only a round without bets closes, returning its bank once under the round lock. Rounds with bets still settle, and `pay` requires holds and returns to sum to 0.
  - **Stale tab:** an outdated `baseVersion` gives 409 `layout_stale`. Open and bet re-check the table and reach on the server.
- **R7:** The refusals on the changed paths are 404, 409 or 422. I found no new 401 or 403, and refusals inside a save roll back.
- **`small`:** It appears only for rooms already listed for that tier (`visibleRoomSql`). It shows which table is placed, which room viewers already see.

## Follow-ups

- SIM-304 flips `OFFERED_XIDACH_TABLE`; run the finding 1 query first.
- After that flip, rolling back to the pre-SIM-302 image deletes a placed large table at that room's next save. The migration header documents this.
