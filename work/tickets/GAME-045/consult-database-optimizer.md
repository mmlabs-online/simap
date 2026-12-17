# Consult — database-optimizer (GAME-045, 2026-12-17)

## Findings
- Precedent migration: `db/migrations/20261216120000_wardrobe_pets.sql`. `wardrobe_pets_seed` is at :20-34. It calls `character_options_seed`, then does `update ... set pets_seeded_at = now() where pets_seeded_at is null`. Only if that update finds a row (`if found`) does it insert the 4 pets, with `on conflict do nothing` and sort 0..3. Because of the marker, calling it again adds nothing, so it cannot deliver new keys to already-marked orgs.
- `wardrobe_items_seed` (:37-55) ends with `perform wardrobe_pets_seed`. The members trigger `members_seed_wardrobe_items` (20261204200000:64-71) only calls `wardrobe_items_seed`. Neither the trigger function nor the trigger needs to change.
- Uniqueness: the partial unique index `wardrobe_items_org_builtin_key (org_id, builtin_key) where builtin_key is not null` (20261204200000:40-41) makes any per-key insert with `on conflict do nothing` idempotent.
- Constraints:
  - `builtin_key_check` already accepts `butterfly`, `snake` and `snowman`.
  - `slot_check` already accepts `pet`.
  - `recolour_check` requires `recolourable = false` for pets.
  - `name_check` allows at most 40 characters.
  - There is no unique constraint on `sort`, so ties cannot fail. Admin reordering changes `sort` only, so it cannot conflict.
- App side: `src/lib/sprites/wardrobe.ts:60` has `PET_IDS` at 4. `src/lib/wardrobe/seed.ts:29-51` holds `PET_NAMES` (typed by `PET_IDS`) and `SEED_PET_ITEMS`, which is built from `PET_IDS` with sort = index.
- `seedIfMissing` (`src/server/character-options/character-options.ts:72-83`) is a no-op when both `wardrobe_seeded_at` and `pets_seeded_at` are set. So after the migration no app-side seed code is needed, because the DB does all seeding. Only the parity constants change.
- `scripts/sprites/pets.test.ts:70-79` has a prefix assertion and a comment saying GAME-045 restores equality. Change it to `expect(PET_IDS).toEqual([...LIB_PET_IDS])`.
- Hardcoded 4s:
  - `scripts/schema-check.mjs:6774-6819`, `:6837`, `:6844`, `:6859` and `:6878` (the `petsOk` helper, `wantPets`, `p.length === 4`, and the check labels).
  - `src/server/wardrobe/pets.db.test.ts` (titles at :72, :93, :132, :143, and probably their counts).

## Recommendations
1. **Reaching already-marked orgs: use a per-key insert, with no second marker.**
   - A second marker would mean another column and another `seedIfMissing` clause for every future pet.
   - The per-key insert is naturally idempotent and keeps working for GAME-046 and later pets.
   - The backfill is `insert into wardrobe_items (org_id, slot, builtin_key, name, hair_mode, recolourable, price, sort) select k.org_id, 'pet', v.key, v.name, null, false, 500, v.sort from character_option_catalogs k cross join (values ('butterfly','Butterfly',4), ('snake','Snake',5), ('snowman','Snowman',6)) v(key,name,sort) where k.pets_seeded_at is not null on conflict do nothing`.
   - This never updates existing rows. An Admin-renamed, hidden or re-priced `butterfly` row is skipped through the unique index. The `where` limits it to marked orgs, and the replaced function covers unmarked ones.
   - Keep the precedent's closing `select wardrobe_items_seed(...)` backfill over the same org union. It gives orgs with a null marker all 7 pets.
2. **New orgs.** Yes, use `create or replace function wardrobe_pets_seed`, and do not touch `wardrobe_items_seed` or the trigger.
   - Make the insert a 7-row `values` list, with the first 4 byte for byte as in the precedent.
   - This is R2-safe. It is a function body swap in one transaction, and the previous image only calls the function. The result is more `pet` rows with a known slot, which the previous image (>= v0.4.8) already skips.
   - After the swap, an old-image member insert gets 7 pets, which is the intended result.
   - Order inside the file: replace the function, then the per-key backfill, then the union `wardrobe_items_seed` call.
3. **Sort:** 4, 5, 6 (butterfly, snake, snowman), matching the `PET_IDS` order in `pets.ts`. The ticket says "after the 4 starters".
   - `PET_IDS` must be `[cat_orange, cat_black, shiba, corgi, butterfly, snake, snowman]`.
   - `PET_NAMES` needs "Butterfly", "Snake" and "Snowman".
   - A lib test (seed parity) should compare `SEED_PET_ITEMS` with the SQL rows.
4. **Cost and locking.**
   - There are no DDL locks and no new index. Row locks are short, and writes go through the existing partial unique index.
   - The volume is orgs x 3 rows, which is tiny. Keep `set local lock_timeout = '5s'` as the precedent does.
   - The only lock is the function replace, which is a catalog row.
   - Take the DB backup first, as the ticket says.
5. **DB tests** (`pets.db.test.ts`):
   - A new org gets 7 pets with the exact names, keys, sort, price 500, `recolourable` false and `hidden` false.
   - Simulate a pre-GAME-045 org: delete the 3 rows but keep the marker, then run the backfill `insert` statement. This needs the SQL to be reusable, so either test it by reading the migration file or expose a helper function. It must give exactly 7 rows, with the 4 existing ones untouched.
   - A second run adds nothing.
   - An org with an Admin-renamed, hidden or re-priced `snake` keeps those edits, and there is no duplicate.
   - A marker reset gives 7.
   - R6: org A's backfill and edits never change org B's rows, and org B's pet list does not contain A's rows. Use the existing org-scoped helpers.
   - Update the existing "4" tests to 7.
6. **`schema:check`:**
   - Make `wantPets` 7 entries, `p.length === 7`, and update the labels.
   - Change the "pre-existing org" check (:6817) to expect 7 pets for every org.
   - Add an old-state-then-backfill check: delete the 3 new rows and re-apply the statement, either by re-running the SQL or via `wardrobe_pets_seed` with a marker reset.
   - Add a check that an Admin-edited `snake` survives.
   - Keep the previous-image member insert check at "7 clothing + 7 pets".
7. **Docs:**
   - Add a `db/migrations/README.md` entry after :448.
   - Update spec VIS-08 *Starter set* and OQ-256.

## Risks
- **Admin-deleted rows:** Pets are never deleted (`wardrobe_unlocks` may reference them). If an Admin-deleted row ever existed, the backfill would re-add it. Currently no delete path appears to exist. Confirm this.
- **Row-level `on conflict do nothing`:** The existing `hidden` flag covers the "Admin hid it" case. `on conflict` does not cover Admin-renamed pets that took another pet's key, which is impossible because keys are immutable.
- **Ordering with GAME-044:** If the atlas does not contain the 3 keys, the app would show missing sprites. The migration must ship in the same release as or after GAME-044's art. GAME-044 is merged.
- **Name collisions:** Names are not unique, so an Admin-uploaded pet-slot item called "Snake" does not conflict. The pet slot refuses uploads in phase 1 anyway.
- **Migration timestamp:** It must sort after `20261217120000_lobby_expand.sql`, which is the latest I saw. Verify the next name.

## R6 and security
- No new tables or columns. Every insert carries `org_id` from `character_option_catalogs`, so no cross-org read or write is introduced.
- The backfill runs as the migrator role over all orgs, as GAME-037's did. That is acceptable for a migration.
- No route or auth change, so R7 is untouched.
- Pet prices are cookie data under R6 and stay per org.

## Open questions
- Should a future pet-adding ticket generalise the per-key insert into a helper, such as `wardrobe_pets_seed_missing`? This is optional and out of scope for GAME-045.
- Will `seedIfMissing`'s tests need a change? Probably not.
