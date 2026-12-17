# Consult — database-optimizer — GAME-048

## Findings
- **Latest migration on this checkout:** `db/migrations/20261217170000_lottery_interval_minutes.sql`. The `20261217160000_lottery_any_order.sql` file is also there. GAME-045's migration is `20261217140000_wardrobe_pets_more.sql`. Name the new file later than `20261217170000`, for example `20261217180000_wardrobe_pets_boys.sql`. Re-check `git fetch` and `main` before committing, because other tickets may land first.
- **Current `wardrobe_pets_seed`:** the last replacement is the GAME-045 body, with 7 rows (sort 0..6) inside `if found` after the `pets_seeded_at` marker update. No later migration replaces it. The `wardrobe_items_seed` function and the members trigger need no change.
- **Key constraint:** `wardrobe_items_builtin_key_check` is `^[a-z0-9]+([-_][a-z0-9]+)*$` (20261216120000). It accepts `chibi_boy` and `coat_boy`. No constraint DDL is needed. `slot_check` accepts pet. `recolour_check` needs `recolourable = false`. `name_check` allows up to 40 characters, and the new names fit.
- **Idempotence:** the partial unique index `wardrobe_items_org_builtin_key (org_id, builtin_key)` makes a per-key `on conflict do nothing` insert safe.
- **Atlas:** `public/sprites/office.json` already holds `pet.chibi_boy.*` and `pet.coat_boy.*` (GAME-047/049), so the dependency is met.
- **Style guide:** `docs/art/style-guide.md:426` already lists the 9 ids in the order that matches sort 7 and 8.
- **Lib state:** `PET_IDS` at `src/lib/sprites/wardrobe.ts:60` has 7 entries. `PET_NAMES` and `SEED_PET_ITEMS` are in `src/lib/wardrobe/seed.ts:30-44`. `SEED_PET_ITEMS` is built from `PET_IDS`, with sort set to the array index.
- **Existing tests:** `src/lib/wardrobe/seed.test.ts:40` expects 0..6, so it needs 0..8. `src/lib/sprites/wardrobe.test.ts:73` pins the `PET_IDS` list, so it needs the 2 new ids.
- **Script parity test:** `scripts/sprites/pets.test.ts:80-83` is the prefix test, with a comment saying GAME-048 restores equality. Replace its two `slice` assertions with `expect(PET_IDS).toEqual([...LIB_PET_IDS])`, and fix the title and comment.
- **`seedIfMissing`:** it needs no code change. It is a no-op once both markers are set, and the DB does all the seeding.
- **Hardcoded counts of 7:** these will be in `scripts/schema-check.mjs` (the `petsOk` helper, `wantPets`, `p.length === 7` and the labels, around :6774-6880 after the GAME-045 edit), in `src/server/wardrobe/pets.db.test.ts`, and in the README entries. Grep for them. Use `rg "7 pets|length === 7|butterfly"`.

## Recommendations
1. **Migration (forward-only, re-runnable), same shape as GAME-045:**
   - `set local lock_timeout = '5s';`
   - `create or replace function wardrobe_pets_seed`. Use the GAME-045 body byte for byte, plus `chibi_boy` 'Chibi boy' with sort 7 and `coat_boy` 'Coat boy' with sort 8, all at price 500, `recolourable` false and `hair_mode` null. Keep `on conflict do nothing`.
   - Per-key backfill. Use the same `insert ... select k.org_id ... from character_option_catalogs k cross join (values ('chibi_boy','Chibi boy',7),('coat_boy','Coat boy',8)) v(key,name,sort) where k.pets_seeded_at is not null on conflict do nothing`. It never updates a row, so Admin renames, hides, prices and orders stay.
   - Finish with the unmarked-org `select wardrobe_items_seed(o.org_id) from (union of 8 tables)`, copied from 20261217140000. It gives orgs with a null marker all 9 pets.
   - Add no second marker and no new column.
   - Take the pre-release DB backup first, as the ticket says. This is a High path, so it needs plan approval and Ming merges.
2. **Lib:**
   - Append `chibi_boy` and `coat_boy` to `PET_IDS`.
   - Add `chibi_boy: "Chibi boy"` and `coat_boy: "Coat boy"` to `PET_NAMES`.
   - Update the `PET_IDS` doc comment (GAME-048, D223/D224).
   - Update `seed.test.ts` to 0..8, and `wardrobe.test.ts` to the 9 ids.
   - Restore the equality test in `pets.test.ts`.
3. **`pets.db.test.ts`:**
   - A new org gets 9 pets, with exact keys, names, sort 0..8, price 500, visible and non-recolourable.
   - Simulate a pre-GAME-048 org: delete the 2 rows but keep the marker, then run the backfill SQL. Read the migration file and extract the statement, or re-apply it. This must give exactly 9 rows, with the other 7 untouched.
   - A second run adds nothing, and an unmarked org also gets 9.
   - An Admin-renamed, hidden or re-priced `coat_boy` keeps its edits, with no duplicate.
   - R6: org A's backfill and edits do not change org B's rows, and org B's list does not contain A's rows.
   - Update the existing 7 counts to 9.
4. **`schema:check`:**
   - Change `wantPets` to 9, `length === 9`, and the labels.
   - Pre-existing org: expect 9 for every org.
   - Add an old-state-then-backfill check, and a check that an Admin-edited `coat_boy` survives.
   - Keep the previous-image member-insert check, now at 7 clothing and 9 pets.
5. **Docs:**
   - Add a `db/migrations/README.md` entry after the GAME-045 one (~:461).
   - Update spec VIS-08 *Starter set* and OQ-256 to the 9 pets (D223, D224), plus `docs/spec-v1.md`.
   - Add a decision-log note.
6. **Checks to run:** `pnpm schema:check`, `pnpm migrate:smoke`, `pnpm test:db`, `pnpm test`, `pnpm typecheck` and `pnpm format:check`.

## Risks
- **R2 and the previous image:** safe. The function body is swapped in one transaction. The old image calls the same function and lists pet rows by slot. An old image given a `chibi_boy` row that its `PET_IDS` lacks must skip it or draw nothing. GAME-045 relied on this for the same reason, but confirm that the old-image code path ignores unknown keys. If it does not, the order of image deploy and migration matters. The usual fix is to deploy the image that knows the keys first, since the atlas and `PET_IDS` ship in the same image.
- **Ordering:** the migration must ship in or after the release that carries the atlas frames and the lib `PET_IDS` change. Both are in this repo already, but the PR must not ship ahead of them.
- **Admin-deleted rows:** if a delete path ever exists, the backfill would re-add the row. I saw no delete path in the GAME-045 consult, so confirm that still holds.
- **Timestamp collision:** other open tickets (lottery) are adding migrations around 20261217. Re-sort against `main` at merge, and never rename an applied migration.
- **Sort ties:** there is no unique constraint on `sort`. Admin-reordered orgs keep their own order, and the new rows land at 7 and 8, which may tie with an Admin's custom values. This is harmless.
- **Volume and locks:** about orgs x 2 rows, with no DDL and no new index. The only lock is the function replace (a catalog row).

## R6 and security
No new tables or columns. Every insert takes `org_id` from `character_option_catalogs`. The backfill runs as the migrator role over all orgs, as GAME-037 and GAME-045 did. There is no route or auth change, so R7 is untouched. Pet prices stay per-org cookie data.

## Open questions
- Is a helper such as `wardrobe_pets_seed_missing` worth adding now, since this is the second repeat of the pattern? I suggest not, to keep R4 scope. A follow-up could cover it.
- Should the plan record that the old image ignores unknown pet keys? That means checking that code path (a Grep on the pets listing in `src/server/wardrobe`) before approval.
- Confirm the final filename and timestamp after fetching `main`.
