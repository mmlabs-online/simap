Status: READY

# Plan — GAME-045: Seed the Butterfly, Snake and Snowman pets for every org

## Decisions for Ming
Ming approves this plan (gate: plan-approval, High path `db/migrations`). Each item has a recommended default. The plan
uses the default unless Ming says otherwise. None of them blocks the plan.

| # | Decision | Recommended default | Why |
|---|---|---|---|
| DM-1 | **How the new pets reach orgs that GAME-037 already marked (`pets_seeded_at` set).** | A one-off per-key backfill: `insert … select` over `character_option_catalogs where pets_seeded_at is not null`, with `on conflict do nothing`. No second marker column. | `wardrobe_pets_seed` adds nothing to marked orgs. The partial unique index `wardrobe_items_org_builtin_key` makes a per-key insert idempotent, and it never updates an existing row. A second marker would mean a new column and another `seedIfMissing` clause for every future pet (consult rec. 1). |
| DM-2 | **Sort 4, 5, 6** (butterfly, snake, snowman), after the starters. If an org's Admin already reordered pets, for example corgi at sort 9, the new pets can land between them. | Accept this. The Admin can reorder them. | D218 says "after the 4 starter pets in order". Sort has no unique constraint, so a tie cannot fail. |
| DM-3 | **An Admin who does not want the new pets** must hide them after the release. They are visible on arrival. | Accept this, as D218 says ("visible"). | D218. Hiding uses the existing PTS-09 action. |
| DM-4 | **Admin-deleted pets.** The consult risk is that a backfill could re-add a pet an Admin deleted. | No action needed, because **there is no delete path** (see below). | Checked: the `src/app/api/wardrobe-items/**` routes export only GET, POST, PATCH and PUT. `src/server/wardrobe/` has no delete function. `delete from wardrobe_items` appears only in db tests (`pets.db.test.ts:100,167`, `sheet.db.test.ts:147`, `wardrobe.db.test.ts:106`) and `scripts/schema-check.mjs:4852`. VIS-08 says pets are "hidden, never deleted". |
| DM-5 | **Release order with GAME-044 (the art).** | Ship GAME-045 in the same release as GAME-044 or a later one. GAME-044 is merged (backlog row 324), so the next release carries both. | If the migration runs while an image without the art is still serving, that image draws nothing for these pets, with no error: `src/lib/sprites/pet.ts:140,169` says "a missing frame draws nothing". The Characters page and the shop still list them by name and price. |
| DM-6 | **A generic "add missing pets" helper** (consult open question), for example `wardrobe_pets_seed_missing`. | Do not add one. If GAME-046 or later adds more pets, it copies this pattern or generalises it then. | Out of scope (R4). |

## Scope summary
- D218 (`work/decisions.md:225`): "Butterfly, Snake and Snowman join the VIS-08 bundled pets for every org (existing and new), visible, 500 cookies each, never recolourable, after the 4 starter pets in order. … Tickets GAME-044 (art) and GAME-045 (seed migration). Amends VIS-08 *Starter set* and OQ-256."
- Spec VIS-08 *Starter set* (`docs/spec-v1.md:2643-2650`): "seeds, per org, 4 bundled pets (names: OQ-256 …), visible, each priced 500 cookies (D208). Existing orgs and new orgs get the same set … The Admin renames, reorders, hides, shows, reprices or clears the price … Pets are seeded org data (R6); they are hidden, never deleted."
- OQ-256 (`docs/spec-v1.md:4654-4656`): "Orange cat" … "Corgi", "in that order, visible, 500 cookies each (D208)."
- Ticket scope: keys `butterfly`, `snake`, `snowman`; names "Butterfly", "Snake", "Snowman"; visible; price 500; `recolourable = false`; idempotent per org; Admin edits are never overwritten.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Runs only after GAME-044 is merged (the keys are in the atlas). | `work/backlog.md:324` shows GAME-044 MERGED. `scripts/sprites/pets.test.ts` asserts equality of the lib and script `PET_IDS`, and the `PET_KEYS` registry test covers all 7 pets. |
| 2 | Every existing and new org has exactly one each of Butterfly, Snake and Snowman: price 500, visible, not recolourable. | `pnpm schema:check` section 46 (now 7 pets for every org in the union and every stage org) and 46b (stage 10 backfill). `pnpm test:db src/server/wardrobe/pets.db.test.ts`: new-org and previous-image member insert tests against `SEED_PET_ITEMS` (7 rows). |
| 3 | Re-running the seed, or an org that already has one of the keys, adds nothing and keeps Admin edits. | `pets.db.test.ts › backfill …`, `› re-running the migration file …`, `› an org with an Admin-edited snake …`. Schema-check 46b: `snakeOrg` keeps its edited `snake` row and has no duplicate. |
| 4 | Another org's pet rows are never visible or editable (R6). | `pets.db.test.ts › R6: …` (extended): after the backfill, org B's list has none of A's new pets, B's PATCH of A's `butterfly` gets 404, and A's edits leave B's rows unchanged. |
| 5 | Forward-only migration; the previous image keeps working with the new rows (R2). | Migration header and README entry. `pnpm migrate:smoke`. Schema-check: stage 10 rows survive, and a previous-image member insert after the migration gives 7 clothing items and 7 pets. The only function change is a body swap of `wardrobe_pets_seed`, which the previous image calls by the same name and signature. |

## Ming verification after merge
- Before the release: take the pre-release DB backup (ticket *Technical notes*). The orchestrator adds this to `work/ming-todo.md`.
- After the release: in a real org, Configurations → Characters → Items → Pets shows Butterfly, Snake and Snowman after Corgi, at 500 cookies each. The shop shows the same. Rename or hide one, then reload.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261217140000_wardrobe_pets_more.sql` | **New.** See *Data model*. It sorts after the latest `20261217120000_lobby_expand.sql` (verified with a Glob of `db/migrations`). | Scope, AC 2, 3, 5 | **High** |
| `db/migrations/README.md` | New entry after line 459 (the SiLoteri kiosk entry), before the Lobby expand entry at :460, so entries stay in file order. It covers the replaced function, the per-key backfill and why there is no second marker (DM-1), sort 4..6, the previous image, and a rollback note. | Ticket scope, R2 | **High** |
| `src/lib/sprites/wardrobe.ts` | :59-60: `PET_IDS` becomes `["cat_orange","cat_black","shiba","corgi","butterfly","snake","snowman"]`. Update the doc comment (GAME-044, D218). | Seed parity | no |
| `src/lib/sprites/wardrobe.test.ts` | :73: expected `PET_IDS` with the 7 ids. | Existing test | no |
| `src/lib/wardrobe/seed.ts` | :29-35: `PET_NAMES` gains `butterfly: "Butterfly"`, `snake: "Snake"`, `snowman: "Snowman"`. The :40 comment names both migrations. `SEED_PET_ITEMS` gets sort 0..6 automatically. | Seed parity | no |
| `src/lib/wardrobe/seed.test.ts` | :40-47: title "sort 0..6", plus the three names. The DB-check test is unchanged and now covers 7. | R5 | no |
| `scripts/sprites/pets.test.ts` | :70-73: back to equality, `expect(PET_IDS).toEqual([...LIB_PET_IDS])`. Drop the prefix assertions and the GAME-045 comment from the title. | Consult rec. 3 | no |
| `scripts/sprites/pets.mjs` | :11: comment only. The lib list now equals this one. | Stale comment | no |
| `scripts/schema-check.mjs` | Stage 10 after stage 9 (:400-443), plus `stage10Lines` in `laterOnly` (:445-451), plus section 46 to 7 pets, plus a new 46b. See *Tests*. | AC 2, 3, 5 | no |
| `src/server/wardrobe/pets.db.test.ts` | Counts and titles 4 → 7 (:72, 83-90, 93, 110-123, 132-139, 143-150, 154-162, 165-173). New backfill, idempotence, Admin-edit and R6 cases. See *Tests*. | AC 2, 3, 4 | no |
| `docs/spec-v1.md` | VIS-08 *Starter set* (:2643-2644): "7 bundled pets (names: OQ-256 …; the last three added by D218)". OQ-256 (:4654-4656): add "Butterfly" (`pet.butterfly`), "Snake" (`pet.snake`), "Snowman" (`pet.snowman`) after Corgi, citing D218. | Ticket scope | no |

**Not changed, on purpose:**
- `wardrobe_items_seed` and the members trigger (consult rec. 2).
- `seedIfMissing` (`src/server/character-options/character-options.ts:72-83`). It still keys on both markers. The DB does all the seeding.
- `BUNDLED_ITEMS`, the routes, `unlock.ts` and the UI. Pet rows already flow through as they do for the starters.
- `BusyRoomDemo` and `busy-fixture`. They cycle `PET_IDS`, so they pick up the new pets without a change.

## Data model / migration
No new table, column, index or constraint. `builtin_key_check`, `slot_check`, `recolour_check` and `name_check` already
accept these rows (consult). File `db/migrations/20261217140000_wardrobe_pets_more.sql`, one transaction:

```sql
-- GAME-045 (VIS-08, D218, OQ-256): Butterfly, Snake and Snowman join the bundled pets, sort 4..6, visible, 500, not
-- recolourable. `create or replace` of wardrobe_pets_seed (the GAME-037 body, 4 rows byte for byte + 3), then a per-key
-- backfill of orgs already marked by GAME-037 (`on conflict do nothing` on wardrobe_items_org_builtin_key: never updates
-- a row, so Admin renames, hides, prices and orders stay), then the GAME-037 union for unmarked orgs. No second marker.
-- Re-runnable. Previous image: calls the same function, lists pet rows by slot, draws nothing for a missing frame.
-- Rollback: forward-only; a later migration may hide the three pets or restore the GAME-037 body; rows are never deleted.
set local lock_timeout = '5s';

create or replace function wardrobe_pets_seed(p_org uuid) returns void language plpgsql as $$
  … GAME-037 body (20261216120000:20-34) unchanged, `values` list extended with:
      (p_org, 'pet', 'butterfly',  'Butterfly',  null, false, 500, 4),
      (p_org, 'pet', 'snake',      'Snake',      null, false, 500, 5),
      (p_org, 'pet', 'snowman',    'Snowman',    null, false, 500, 6)
$$;

insert into wardrobe_items (org_id, slot, builtin_key, name, hair_mode, recolourable, price, sort)
select k.org_id, 'pet', v.key, v.name, null, false, 500, v.sort
  from character_option_catalogs k
 cross join (values ('butterfly', 'Butterfly', 4), ('snake', 'Snake', 5), ('snowman', 'Snowman', 6)) v(key, name, sort)
 where k.pets_seeded_at is not null
on conflict do nothing;

-- Unmarked orgs: same org union as 20261216120000:58-68.
select wardrobe_items_seed(o.org_id) from ( …same union… ) o;
```

- The defaults give `hidden` false, `image_version` 0 and `image_drive_file_id` null.
- Locks: the function replace locks one catalog row, and there are about orgs × 3 inserts through the existing index. There is no DDL. `lock_timeout` aborts the file cleanly if an old-image seed holds a row, and the migrator retries.
- Downgrade: none (R2).

## API contract
None. `GET /api/wardrobe-items` returns 3 more items under `items.pet`, with the same shape.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/wardrobe/seed.test.ts › SEED_PET_ITEMS equals PET_IDS in order with OQ-256/D218 names, sort 0..6, price 500, hairMode null, not recolourable` | parity |
| `scripts/sprites/pets.test.ts › PET_KEYS equals PET_IDS.flatMap(itemKeys) + pet.shadow; lib PET_IDS equals script PET_IDS` | AC 1 |
| `pets.db.test.ts` existing tests: counts 4 → 7 (by `SEED_PET_ITEMS.length`) and titles updated | AC 2 |
| `pets.db.test.ts › backfill: an org in the pre-GAME-045 state (4 starters, marker set, a renamed and hidden shiba) gets exactly butterfly/snake/snowman at sort 4..6, price 500, visible, not recolourable; the 4 starters and clothing unchanged`. Setup: delete the 3 new rows and keep the marker. Then run the migration file: read `db/migrations/20261217140000_wardrobe_pets_more.sql` with `node:fs` and run `pool.query("begin;\n" + sql + "\ncommit;")`, the way the migrator runs one transaction. | AC 2, 3 |
| `pets.db.test.ts › re-running the migration file adds nothing: pet rows of the org deep-equal before and after` | AC 3 |
| `pets.db.test.ts › an org with an Admin-edited snake (renamed 'Python', hidden, price 50, sort 9) and no butterfly: the migration adds butterfly and snowman only; snake keeps every edit; one snake row` | AC 3 |
| `pets.db.test.ts › marker reset with 7 pets present gives still 7` (the existing :132 test, updated) | AC 3 |
| `pets.db.test.ts › R6: …` (:204, extended): orgs A and B, both with the 3 new rows deleted. Edit A's snake, then run the migration. B gets exactly its own 3 rows, A's edited snake is kept, B's list has none of A's ids, B's PATCH of A's `butterfly` gives 404 `not_found`, and B's reorder with A's pet ids gives 422 `invalid_order`. | AC 4 |
| `schema-check.mjs` **stage 10** (files `< 20261217140000`): `petMoreOrg` via a member insert, with 4 pets and a hidden, renamed shiba. `snakeOrg` via a member insert, plus a hand-inserted `snake` pet row ('Python', hidden, price 50, sort 9). `unmarkedOrg`: pets deleted and the marker null. Snapshot each org's rows. | AC 3, 5 |
| `schema-check.mjs` **46** updated: `wantPets` has 7 entries, `p.length === 7`, and the labels say 7 (:6774-6878). `orgs26` and the stage orgs pass `petsOk`. Stage 10 orgs with edits are excluded, as `petOldOrg` is at :2845. The previous-image member insert gives 7 + 7, a bare org gives 7 + 7, and a re-seed or marker reset leaves 7. | AC 2, 5 |
| `schema-check.mjs` **46b** (new, GAME-045): `wardrobe_pets_seed` is replaced (its body contains `snowman`). `petMoreOrg` has the 3 new rows and its other rows equal the snapshot. `snakeOrg` has one `snake`, which equals its snapshot, plus a new butterfly and snowman. `unmarkedOrg` has 7 pets and its marker set. No org in `wardrobe_items` has a duplicate `(org_id, builtin_key)`. | AC 2, 3, 5 |

Commands: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm migrate:smoke`,
`pnpm schema:check`, `pnpm test:db` (local Postgres).

## Approach
1. Write the migration. Copy the GAME-037 function body from `20261216120000:20-34` and the union from `:58-68` exactly.
2. Lib: extend `PET_IDS` and `PET_NAMES`, then update `wardrobe.test.ts`, `seed.test.ts` and `pets.test.ts` (equality), and the `pets.mjs` comment.
3. DB tests: update the 4 → 7 counts and add the backfill, re-run, Admin-edit and R6 cases.
4. Schema-check: stage 10, section 46 to 7, section 46b.
5. Docs: README entry, spec VIS-08 *Starter set* and OQ-256.

Rules: R2 (forward-only, the applied GAME-037 file is untouched, the previous image is safe; see header), R6 (every
inserted row takes `org_id` from its own catalog row, nothing reads across orgs at runtime, the backfill runs as the
migrator over all orgs as GAME-037's did; R6 db test), R1 (lib stays pure; the test reads the migration file with
`node:fs` only in a `*.db.test.ts`), R5 (tests above), R7 and R3 not touched.

## Specialist input used
- database-optimizer: adopted all of it. Rec. 1: per-key backfill, no second marker (DM-1). Rec. 2: `create or replace wardrobe_pets_seed` with 7 rows, and the trigger and `wardrobe_items_seed` untouched. Rec. 3: sort 4/5/6, `PET_IDS` and `PET_NAMES`, and `pets.test.ts` equality. Rec. 4: `lock_timeout`. Rec. 5: the db test cases. Rec. 6: the schema-check changes. Rec. 7: the docs.
- Consult rec. 5 asked to run the backfill statement in a test. Of its two options, the plan re-runs the whole migration file, which is idempotent, instead of exposing a helper function. That needs no extra schema object, and it also proves re-run idempotence.
- Consult risk "Admin-deleted rows": checked, and no delete path exists (DM-4).
- Open questions: no helper (DM-6). `seedIfMissing` tests need no change.

## Assumptions
- The release applies migrations before the new image serves traffic, as for every earlier migration.
- `pnpm test:db` runs files serially (`vitest.db.config.ts:20` `fileParallelism: false`), so re-running the migration file over all orgs in the throwaway DB cannot race another test file. It only adds the 3 keys to marked orgs that lack them.
- Hotspots: `scripts/schema-check.mjs` (stage list and `laterOnly`) and the migration timestamp. SIM-227 (PLANNING) names no migration today. If any ticket lands a migration after `20261217120000` first, rename this file to sort after it and rebase the stage list.
- Size: about 60 lines of SQL and README, about 10 lines of lib, about 150 lines of tests and schema-check. No split.

## Blocking questions
None. DM-1 to DM-6 have defaults that Ming confirms with the plan approval.

## Split proposal
None.
