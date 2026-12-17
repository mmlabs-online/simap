Status: READY

# Plan — GAME-048: Seed the Chibi boy and Coat boy pets for every org

## Decisions for Ming
Ming approves this plan (gate: plan-approval, High path `db/migrations`). Each item has a recommended default, and the
plan uses that default unless Ming says otherwise. None of them blocks the plan.

| # | Decision | Recommended default | Why |
|---|---|---|---|
| DM-1 | **How the two pets reach orgs that are already marked** (`pets_seeded_at` set). | Same as GAME-045: a per-key `insert … select` over `character_option_catalogs where pets_seeded_at is not null`, with `on conflict do nothing`. No second marker column. | The unique index `wardrobe_items_org_builtin_key` makes the insert idempotent, and it never updates a row (consult rec. 1). |
| DM-2 | **Sort 7 (chibi_boy) and 8 (coat_boy).** In an org where the Admin reordered pets, they may tie with the Admin's values. | Accept this. The Admin can reorder. | D223: "after the D218 pets". D224: "after the Chibi boy". `sort` has no unique constraint. |
| DM-3 | **Visible on arrival.** An Admin who does not want them hides them. | Accept this. | D223 and D224 both say "visible". |
| DM-4 | **Admin-deleted rows** (consult risk). | No action. There is still **no delete path**. | Checked again: `src/app/api/wardrobe-items/**` and `src/server/wardrobe/*.ts` have no `DELETE` export and no `delete from wardrobe_items` outside db tests. VIS-08 says pets are "hidden, never deleted". |
| DM-5 | **Release order with the art.** | No constraint. GAME-047 and GAME-049 are MERGED (`work/backlog.md:327-328`), and `public/sprites/office.json` already holds `pet.chibi_boy.*` and `pet.coat_boy.*`. The previous image ignores no pet rows. It lists and draws them (see *Previous image*). | Consult risks *R2* and *Ordering*. |
| DM-6 | **A generic `wardrobe_pets_seed_missing` helper** (consult open question). | Do not add one now. This is the second copy of the pattern. A follow-up can generalise it if a third pet ticket comes. | R4. |

## Scope summary
- D223 (`work/decisions.md:230`): "Chibi boy (key `chibi_boy`) joins the VIS-08 bundled pets for every org (existing and new), visible, 500 cookies, never recolourable, after the D218 pets. … Tickets GAME-047 (art) and GAME-048 (seed migration). Amends VIS-08 *Starter set* and OQ-256."
- D224 (`work/decisions.md:231`): "Coat boy (key `coat_boy`) joins the VIS-08 bundled pets for every org (existing and new), visible, 500 cookies, never recolourable, after the Chibi boy. … Seeded in the same migration as the Chibi boy (GAME-048, scope widened)."
- Spec VIS-08 *Starter set* (`docs/spec-v1.md:2740-2743`): "seeds, per org, 7 bundled pets (names: OQ-256; …), visible, each priced 500 cookies (D208). Existing orgs and new orgs get the same set … The Admin renames, reorders, hides, shows, reprices or clears the price …"
- OQ-256 (`docs/spec-v1.md:4888-4889`): lists the 7 names and keys "in that order, visible, 500 cookies each (D208)".
- Ticket scope: keys `chibi_boy` and `coat_boy`, names "Chibi boy" and "Coat boy", visible, price 500, `recolourable = false`, idempotent per org, and Admin edits are never overwritten. The ticket's decision ids (D223, D224) match `work/decisions.md`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Runs only after GAME-047 and GAME-049 are merged (the keys are in the atlas). | `work/backlog.md:327-328` shows both MERGED. `scripts/sprites/pets.test.ts` checks that the lib `PET_IDS` **equals** the script `PET_IDS` (restored equality), and the `PET_KEYS` test covers 9 pets × 16 + shadow = 145 keys. |
| 2 | Every existing and new org has exactly one Chibi boy and one Coat boy, each priced 500, visible and not recolourable. | `pnpm schema:check`: section 46 now checks 9 pets for every union org and every stage org. New section 46c checks the stage 13 backfill. `pnpm test:db src/server/wardrobe/pets.db.test.ts`: the new-org and previous-image member insert tests run against `SEED_PET_ITEMS` (9 rows), plus `› GAME-048 backfill …`. |
| 3 | Re-running the seed, or an org that already has a key, adds nothing and keeps Admin edits. | `pets.db.test.ts › GAME-048 re-running …`, `› GAME-048 an org with an Admin-edited coat_boy …`, and the existing idempotence test at 9 rows. Schema-check 46c: `coatOrg` keeps its edited `coat_boy` (one row), and there are no duplicate `(org_id, builtin_key)` rows. |
| 4 | Another org's pet rows are never visible or editable (R6). | `pets.db.test.ts › GAME-048 R6 backfill …`: after the backfill, B gets only its own two rows, A's edited `coat_boy` survives, B's list has none of A's ids, B's PATCH of A's `chibi_boy` gives 404 `not_found`, and B's reorder with A's ids gives 422 `invalid_order`. |
| 5 | The migration is forward-only and the previous image keeps working with the new rows (R2). | Migration header and README entry. `pnpm migrate:smoke`. Schema-check: a previous-image member insert after the migration gives 7 clothing items and 9 pets, and stage 13 rows survive. The only function change is a body swap of `wardrobe_pets_seed`, with the same name and signature. The code-path check is under *Previous image* below. |

## Ming verification after merge
- Before the release: take the pre-release DB backup (ticket *Technical notes*). The orchestrator adds this to `work/ming-todo.md`.
- After the release, in a real org: Configurations → Characters → Items → Pets shows Chibi boy and Coat boy after Snowman, at 500 cookies each. The shop shows the same. Buy one, equip it, and see it on the map. Rename or hide one, then reload.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261217180000_wardrobe_pets_boys.sql` | **New.** See *Data model*. It sorts after the newest file `20261217170000_lottery_interval_minutes.sql`, checked with a Glob of `db/migrations/202612171*.sql`. Re-check `main` before committing. | Scope, AC 2, 3, 5 | **High** |
| `db/migrations/README.md` | New entry directly after the GAME-045 entry (:460-468). It covers the replaced function (9 rows), the per-key backfill and the reason for no marker (DM-1), sort 7..8, the previous image and a rollback note. | Ticket scope, R2 | **High** |
| `src/lib/sprites/wardrobe.ts` | :59-68: append `"chibi_boy", "coat_boy"` to `PET_IDS`. Doc comment: "… GAME-044/045 the D218 three, GAME-047/049/048 the Chibi boy and Coat boy (D223, D224)". | Seed parity | no |
| `src/lib/sprites/wardrobe.test.ts` | :73-81: the expected `PET_IDS` gains the 2 ids. | Existing test | no |
| `src/lib/wardrobe/seed.ts` | :30-38: `PET_NAMES` gains `chibi_boy: "Chibi boy"` and `coat_boy: "Coat boy"`. This is required by its `Record<PET_IDS[number]>` type. Update the :29 comment (OQ-256, D218, D223, D224) and the :43 comment (it names 20261216120000, 20261217140000 and 20261217180000). | Seed parity | no |
| `src/lib/wardrobe/seed.test.ts` | :40-50: title "OQ-256/D218/D223/D224 names, sort 0..8"; the names list gains "Chibi boy" and "Coat boy". | R5 | no |
| `scripts/sprites/pets.test.ts` | :80-83: the title becomes "… lib PET_IDS equals script PET_IDS". Drop the GAME-048 comment and the two `slice` assertions, and add `expect(PET_IDS).toEqual([...LIB_PET_IDS])`. | Ticket scope, consult | no |
| `scripts/sprites/pets.mjs` | :11, comment only: "The lib PET_IDS in src/lib/sprites/wardrobe.ts equals this list (a test keeps them equal)." | Stale comment | no |
| `scripts/schema-check.mjs` | New stage 13 after stage 12 (:559-581), plus `stage13Lines` in `laterOnly` (:583-594), plus a "later run applies wardrobe_pets_boys" check near :633. Section 46 (:6932-7066) goes to 9 pets, 46b (:7067-7097) gets updated counts and filters, and a new 46c is added. See *Tests*. | AC 2, 3, 5 | no |
| `src/server/wardrobe/pets.db.test.ts` | Replay the migration chain instead of one file. Update the GAME-045 tests for 9 rows, change "7" in titles to "9", and add the GAME-048 cases. See *Tests*. | AC 2, 3, 4 | no |
| `docs/spec-v1.md` | VIS-08 *Starter set* :2740-2741: "9 bundled pets (… Butterfly, Snake and Snowman added by D218; Chibi boy and Coat boy added by D223, D224)". OQ-256 :4889: after Snowman, add `"Chibi boy" (\`pet.chibi_boy\`) (D223) and "Coat boy" (\`pet.coat_boy\`) (D224)`. | Ticket scope | no |

**Not changed, on purpose:**
- `wardrobe_items_seed`, the members trigger and the constraints. The consult checked `builtin_key_check`, `slot_check`, `recolour_check` and `name_check`.
- `seedIfMissing` (`src/server/character-options/character-options.ts`). It is a no-op once both markers are set, and the DB does the seeding (consult).
- `BUNDLED_ITEMS`. These are clothing items, not pets, and the ticket lists them only for the parity check, which `seed.test.ts` keeps. The routes, `unlock.ts` and the UI are also unchanged: pet rows flow through by slot.
- `BusyRoomDemo` and `busy-fixture`. They cycle `PET_IDS`, so they pick up the boys, and no test pins their pet keys.
- `work/decisions.md`. The consult rec. 5 "decision-log note" is not needed, because D223 and D224 already record this.

## Previous image (consult open question, resolved)
The previous image is current `main`. Its lib `PET_IDS` has 7 ids, and its atlas already holds the boys' frames from
GAME-047 and GAME-049. Checked: **no runtime path filters pets by `PET_IDS`.**
- Server: `listWardrobeItems` (`src/server/wardrobe/wardrobe.ts:57-73`) filters only unknown *slots* (:69-70). It passes `builtin_key` through unchanged (`itemToDto`, :29-39). `PET_IDS` is not imported anywhere under `src/server/**` or `src/ui/**`. Its only users are `src/app/dev/roommap-busy/*` and tests.
- Look refs: `refusedKey` / `rowOf` (`src/lib/character-look/refs.ts:61-77`) check only "an org row of slot `pet`". `isPetDrawKey` (`resolve.ts:142-144`) accepts any `pet.<key>` that matches the segment rule. `petOfStored` (`resolve.ts:150-158`) maps any `builtinKey` to `pet.<key>`.
- Drawing: `petOps` / `petPoseOps` (`src/lib/sprites/pet.ts:153-158`, `:182-199`) look the frame up in the manifest. A missing frame draws nothing. The frames carry their own `w`, `h` and `anchor`. The Characters preview uses the same `itemKeyPrefix` (`src/ui/characters/characters-state.ts:224`).

So the previous image lists, sells, equips and draws the new rows with no error, and the deploy order does not matter.

## Data model / migration
No new table, column, index or constraint. File `db/migrations/20261217180000_wardrobe_pets_boys.sql`, run as one
transaction by the migrator:

```sql
-- GAME-048 (VIS-08, D223, D224, OQ-256): Chibi boy and Coat boy join the bundled pets, sort 7..8, visible, 500, not
-- recolourable. `create or replace` of wardrobe_pets_seed (the GAME-045 body, 7 rows byte for byte + 2), then a per-key
-- backfill of marked orgs (`on conflict do nothing` on wardrobe_items_org_builtin_key: never updates a row, so Admin
-- renames, hides, prices and orders stay), then the GAME-037 union for unmarked orgs. No second marker. Re-runnable.
-- Previous image: calls the same function, lists pet rows by slot and builtin key without a PET_IDS filter, and its
-- atlas already holds these frames (GAME-047, GAME-049); a missing frame draws nothing.
-- Rollback: forward-only; a later migration may hide the two pets or restore the GAME-045 body; rows are never deleted.
set local lock_timeout = '5s';

create or replace function wardrobe_pets_seed(p_org uuid) returns void language plpgsql as $$
  … GAME-045 body (20261217140000:10-25) unchanged; the `values` list gains, after snowman:
      (p_org, 'pet', 'chibi_boy',  'Chibi boy',  null, false, 500, 7),
      (p_org, 'pet', 'coat_boy',   'Coat boy',   null, false, 500, 8)
$$;

insert into wardrobe_items (org_id, slot, builtin_key, name, hair_mode, recolourable, price, sort)
select k.org_id, 'pet', v.key, v.name, null, false, 500, v.sort
  from character_option_catalogs k
 cross join (values ('chibi_boy', 'Chibi boy', 7), ('coat_boy', 'Coat boy', 8)) v(key, name, sort)
 where k.pets_seeded_at is not null
on conflict do nothing;

-- Unmarked orgs: same org union as 20261217140000:36-46.
select wardrobe_items_seed(o.org_id) from ( …same 8-table union… ) o;
```

- The defaults give `hidden` false, `image_version` 0 and `image_drive_file_id` null.
- Locks: the function replace locks one catalog row. The backfill is about orgs × 2 inserts through the existing index, with no DDL. `lock_timeout` aborts the file cleanly and the migrator retries.
- Downgrade: none (R2, forward-only).

## API contract
None. `GET /api/wardrobe-items` returns 2 more items under `items.pet`, with the same shape.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/wardrobe/seed.test.ts › SEED_PET_ITEMS equals PET_IDS in order with OQ-256/D218/D223/D224 names, sort 0..8, price 500, hairMode null, not recolourable` | parity |
| `src/lib/sprites/wardrobe.test.ts` (:73): `PET_IDS` has the 9 ids | parity |
| `scripts/sprites/pets.test.ts › PET_KEYS equals PET_IDS.flatMap(itemKeys) + pet.shadow; lib PET_IDS equals script PET_IDS` | AC 1 |
| `pets.db.test.ts` **harness change** (:47-59): replace `MIGRATION` with `PET_MIGRATIONS = ["20261217140000_wardrobe_pets_more.sql", "20261217180000_wardrobe_pets_boys.sql"]`, read with `readFileSync`. `runMigrations()` runs each file in order, each in its own `begin; … commit;`. Generalise `dropNew` to `dropKeys(org, keys)` with `KEYS_045 = ["butterfly","snake","snowman"]` and `BOYS = ["chibi_boy","coat_boy"]`. **Why:** re-running only the GAME-045 file now replaces `wardrobe_pets_seed` with the 7-row body for the rest of the throwaway DB. Later tests and files would then seed 7 pets. Every replay must end with the newest file. | harness |
| `pets.db.test.ts` existing tests: titles "7" → "9" (:86, 97, 107, 124, 146, 157, 168). Counts already use `N = SEED_PET_ITEMS.length`. | AC 2 |
| `pets.db.test.ts` GAME-045 tests (:218-287), updated for the boys being present. The `backfill` test: after `dropKeys(KEYS_045)` the org has 6 rows (not 4). After `runMigrations()` the non-`KEYS_045` rows deep-equal the snapshot, and the `KEYS_045` rows' `shape` equals `SEED_PET_ITEMS` filtered to those keys. The `re-running`, `Admin-edited snake` and `R6 backfill` tests swap in `runMigrations`, and their assertions are unchanged (they count by `N`). | regression |
| `pets.db.test.ts › GAME-048 backfill: an org in the pre-GAME-048 state (7 pets, marker set, a renamed and hidden shiba) gets exactly chibi_boy and coat_boy at sort 7..8, price 500, visible, not recolourable; the other 7 pets and clothing unchanged`. Setup: `dropKeys(BOYS)`, snapshot, then `runMigrations()`. | AC 2, 3 |
| `pets.db.test.ts › GAME-048 re-running the migrations adds nothing: pet rows deep-equal before and after` | AC 3 |
| `pets.db.test.ts › GAME-048 an org with an Admin-edited coat_boy (renamed 'Trench', hidden, price 50, sort 9) and no chibi_boy: the migration adds chibi_boy only; coat_boy keeps every edit; one coat_boy row` | AC 3 |
| `pets.db.test.ts › GAME-048 an unmarked org (pets deleted, marker null) gets all 9 from the migration's union and its marker set` | AC 2 |
| `pets.db.test.ts › GAME-048 R6 backfill: A's edited coat_boy survives, B gets its own 2 rows, B cannot see or PATCH A's chibi_boy or reorder with A's ids` (same shape as :264-287) | AC 4 |
| `schema-check.mjs` **stage 13** (GAME-048, files `< 20261217180000`), after stage 12. Create `boyOrg` via a member insert (7 pets) and rename/hide its shiba. Create `coatOrg` via a member insert, plus a hand-inserted `coat_boy` row ('Trench', hidden, price 50, sort 9). Create `unmarkedOrg2`: pets deleted, marker null. Snapshot `boyOrg` pets, `coatOrg`'s `coat_boy` and `coatOrg`'s other pets. Add `stage13Lines` to `laterOnly`, plus the check "1 later run applies wardrobe_pets_boys". | AC 3, 5 |
| `schema-check.mjs` **46** updated: `wantPets` gains `["chibi_boy","Chibi boy",7]` and `["coat_boy","Coat boy",8]`, `p.length === 9`, and the labels say 9 (:6982, 7002, 7008, 7018, 7024, 7037, 7043). The union loop also excludes `boyOrg` and `coatOrg` (:6980). The previous-image member insert gives 7 clothing + 9 pets. | AC 2, 5 |
| `schema-check.mjs` **46b** updated: `pmRows.length === 9`, and the snapshot filter also excludes `chibi_boy` and `coat_boy` (:7079-7084). `snakeOrg`: length 9, and the "other" filter also excludes the boys (:7089-7094). Label :7097 "9 pets". | AC 2 |
| `schema-check.mjs` **46c** (new, GAME-048): `wardrobe_pets_seed`'s body contains `coat_boy`. `boyOrg`'s non-boy rows equal the snapshot, and it has exactly 2 boy rows at sort 7, 8, price 500, visible. `coatOrg` has one `coat_boy` equal to its snapshot, one new `chibi_boy`, and its other rows equal their snapshot. `petsOk(unmarkedOrg2)` holds. The existing global no-duplicate check (:7098-7105) still covers every org. | AC 2, 3, 5 |

Commands: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm migrate:smoke`,
`pnpm schema:check` and `pnpm test:db` (local Postgres).

## Approach
1. Migration: copy the GAME-045 function body (`20261217140000:9-26`) and the union (`:36-46`) exactly, then add the 2 rows and the per-key backfill.
2. Lib: extend `PET_IDS` and `PET_NAMES` and update the comments. Then update `wardrobe.test.ts`, `seed.test.ts`, `pets.test.ts` (equality) and the `pets.mjs` comment.
3. DB tests: the chain-replay harness, the GAME-045 test updates, and the new GAME-048 cases.
4. Schema-check: stage 13, section 46 to 9, the 46b filters, and the new 46c.
5. Docs: the README entry, then spec VIS-08 *Starter set* and OQ-256.

Rules:
- R2: forward-only, the applied GAME-045 file is untouched, and the previous image is safe (see *Previous image*).
- R6: every inserted row takes `org_id` from its own catalog row, and nothing reads across orgs at runtime. The backfill runs as the migrator over all orgs, as GAME-037's and GAME-045's did. The R6 db test covers it.
- R1: lib stays pure. Only the `*.db.test.ts` reads migration files with `node:fs`.
- R5: the tests above.
- R7 and R3 are not touched.

## Specialist input used
- database-optimizer, adopted:
  - Rec. 1: per-key backfill, no second marker, and `lock_timeout` (DM-1).
  - Rec. 2: `PET_IDS` and `PET_NAMES`, and test updates to 0..8.
  - The `pets.test.ts` equality fix.
  - Rec. 3: the db test cases.
  - Rec. 4: the schema-check changes, including an old-state backfill stage and an edited `coat_boy`.
  - Rec. 5: the README and spec edits.
  - Rec. 6: the checks.
  - The suggested filename `20261217180000_wardrobe_pets_boys.sql`.
- Consult rec. 3, "simulate a pre-GAME-048 org": done by deleting the boys and replaying the migration chain. Replaying the chain, and not just the newest file, was added because re-running the GAME-045 file alone would revert the function body in the test DB.
- Consult rec. 5, "decision-log note": rejected, because D223 and D224 already exist.
- Consult open questions:
  - Helper: no (DM-6).
  - Previous image: resolved by reading the code (see *Previous image*).
  - Filename: checked against the current checkout. Re-check on `main` at commit.
- Consult risk "Admin-deleted rows": checked, and there is no delete path (DM-4).

## Assumptions
- The release applies migrations before or alongside the new image, as before. Either order is safe here (see *Previous image*).
- `pnpm test:db` runs files serially (`fileParallelism: false`, as GAME-045 noted). Replaying the two pet migrations over all orgs in the throwaway DB only adds missing keys to marked orgs, and it leaves the newest function body in place.
- Hotspots: no other open ticket (`IN_PROGRESS`/`REVIEW`/`DONE`: SIM-225, SIM-229.2) edits these files. If any ticket lands a migration after `20261217170000` first, rename this file to sort after it and move stage 13 to the end of the stage list.
- Size: about 50 lines of SQL and README, about 10 lines of lib, and about 180 lines of tests and schema-check. No split.

## Blocking questions
None. DM-1 to DM-6 have defaults that Ming confirms with the plan approval.

## Split proposal
None.
