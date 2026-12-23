Status: READY

# Plan — GAME-056: Seed the six D237 pets for every org

## Decisions for Ming
Gate: plan-approval (High path `db/migrations`). Ming has approved the art and names (2026-12-23). The rest are defaults to confirm; they repeat GAME-053.

| # | Decision | Default |
|---|---|---|
| DM-1 | Price | 500 cookies each (D208, `PET_SEED_PRICE`) |
| DM-2 | Visible on arrival | Yes, in every org, also where the Admin hid other pets; an Admin can hide them |
| DM-3 | Recolourable | No (VIS-08) |
| DM-4 | Order | Dino, Bell cat, Bear kid, Kung fu kid, Detective kid, Magician: sort 13..18, after the Suit boy. In an org with uploaded pets `sort` can tie; ties show by name. No row is moved. |
| DM-5 | Release | Art (GAME-055) and this migration may ship in one release. The deploy migrates before it replaces the app, so for that short time, or longer after a rollback, the old image sells these pets with no picture; the purchase is kept. Stricter alternative: release the art first. No tag holds this art yet. |
| DM-6 | Existing rows | Only missing keys are added; no row is updated or deleted |
| DM-7 | Decision log | No new D-number; D237 covers the pets, the approval is dated in the ticket |

## Scope summary
- Ticket goal: "Every org, existing and new, gets the six D237 pets as bundled `pet` items, so members can buy and equip them."
- After this ticket an org has 19 bundled pets and 26 bundled items (7 clothing).
- Pet battles (D236) need nothing here: all pets are equally strong, and battles refer to the org's wardrobe item, not to a pet list.

## Acceptance criteria → verification
| # | Criterion | Verification |
|---|---|---|
| 1 | After GAME-055 | PR #566 shows as merged; `pets.test.ts` checks lib `PET_IDS` equals script `PET_IDS` |
| 2 | One of each per org | `schema:check` 46 (19 pets for every org, previous-image insert, bare org) and 46f; `pets.db.test.ts` new-org, backfill and unmarked cases |
| 3 | Re-run and Admin edits | `pets.db.test.ts` GAME-056 re-run and edited `bell_cat` cases; 46f `critterEditOrg`; the duplicate check |
| 4 | R6 | `pets.db.test.ts` GAME-056 R6 case: B's list has none of A's ids, PATCH gives 404, reorder gives 422 |
| 5 | R2 | One new SQL file, no applied file changed; the 13 old rows identical to `20261222100000`; `migrate:smoke`; previous-image check in 46 |

## Files to create / modify
| File | Change | High path? |
|---|---|---|
| `db/migrations/20261223100000_wardrobe_pets_six.sql` | **New**, SQL below. Re-check the newest file on `origin/main` before commit; rename here, in tests and docs if a later one landed. | **High** |
| `db/migrations/README.md` | Entry after the GAME-053 entry, same wording: 19 pets, sort 13..18, art condition GAME-055 | **High** |
| `src/lib/sprites/wardrobe.ts` + test | `PET_IDS` and expected list gain the six ids | no |
| `src/lib/wardrobe/seed.ts` + test | `PET_NAMES` gains six names; sort 0..18 | no |
| `scripts/sprites/pets.test.ts` | Restore `expect(PET_IDS).toEqual([...LIB_PET_IDS])` | no |
| `scripts/schema-check.mjs` | Stage 17, 46 to 46e, new 46f (see *Tests*) | no |
| `src/server/wardrobe/pets.db.test.ts` | Harness entry, titles, five cases | no |
| `src/server/wardrobe/wardrobe.db.test.ts` | 13 → 19 pets in titles; `20` → `26` (`:151`, `:152`, `:166`) | no |
| `src/server/character-options/character-options-edit.db.test.ts` | `:301`, `:312` 13 → 19 pets | no |
| `docs/spec-v1.md` | VIS-08 *Starter set*: 19 bundled pets, "… added by D237"; OQ-256: six names and keys | no |
| `work/ming-todo.md` | `M-G56R`: backup before release; after release the six pets show after Suit boy at 500 with pictures; buy, equip, see one on the map | no |

## Migration
No table, column, index or constraint change. All keys and names fit the existing checks. One transaction, no downgrade.

```sql
-- GAME-056 (VIS-08, D237, OQ-256): Dino, Bell cat, Bear kid, Kung fu kid, Detective kid and Magician join the bundled
-- pets, sort 13..18, visible, 500, not recolourable. `create or replace` of wardrobe_pets_seed (the GAME-053 body: its
-- 13 rows unchanged, + 6), then a per-key backfill of marked orgs (`on conflict do nothing` on
-- wardrobe_items_org_builtin_key: never updates a row, so Admin renames, hides, prices and orders stay), then the
-- GAME-037 union for unmarked orgs. No second marker. Re-runnable.
-- Previous image: calls the same function and lists pet rows by slot and builtin key without a PET_IDS filter. The
-- frames come with GAME-055; an image without them lists and sells these pets without a picture.
-- Rollback: forward-only; a later migration may hide the pets or restore the GAME-053 body; rows are never deleted.
set local lock_timeout = '5s';

create or replace function wardrobe_pets_seed(p_org uuid) returns void language plpgsql as $$
begin
  perform character_options_seed(p_org);
  update character_option_catalogs set pets_seeded_at = now()
   where org_id = p_org and pets_seeded_at is null;
  if found then
    insert into wardrobe_items (org_id, slot, builtin_key, name, hair_mode, recolourable, price, sort) values
      (p_org, 'pet', 'cat_orange',  'Orange cat',  null, false, 500, 0),
      (p_org, 'pet', 'cat_black',   'Black cat',   null, false, 500, 1),
      (p_org, 'pet', 'shiba',       'Shiba',       null, false, 500, 2),
      (p_org, 'pet', 'corgi',       'Corgi',       null, false, 500, 3),
      (p_org, 'pet', 'butterfly',   'Butterfly',   null, false, 500, 4),
      (p_org, 'pet', 'snake',       'Snake',       null, false, 500, 5),
      (p_org, 'pet', 'snowman',     'Snowman',     null, false, 500, 6),
      (p_org, 'pet', 'chibi_boy',   'Chibi boy',   null, false, 500, 7),
      (p_org, 'pet', 'coat_boy',    'Coat boy',    null, false, 500, 8),
      (p_org, 'pet', 'snake_white', 'White snake', null, false, 500, 9),
      (p_org, 'pet', 'chibi_girl',  'Chibi girl',  null, false, 500, 10),
      (p_org, 'pet', 'dress_girl',  'Dress girl',  null, false, 500, 11),
      (p_org, 'pet', 'suit_boy',    'Suit boy',    null, false, 500, 12),
      (p_org, 'pet', 'dino', 'Dino', null, false, 500, 13),
      (p_org, 'pet', 'bell_cat', 'Bell cat', null, false, 500, 14),
      (p_org, 'pet', 'bear_kid', 'Bear kid', null, false, 500, 15),
      (p_org, 'pet', 'kungfu_kid', 'Kung fu kid', null, false, 500, 16),
      (p_org, 'pet', 'detective_kid', 'Detective kid', null, false, 500, 17),
      (p_org, 'pet', 'magician', 'Magician', null, false, 500, 18)
    on conflict do nothing;
  end if;
end
$$;

insert into wardrobe_items (org_id, slot, builtin_key, name, hair_mode, recolourable, price, sort)
select k.org_id, 'pet', v.key, v.name, null, false, 500, v.sort
  from character_option_catalogs k
 cross join (values ('dino', 'Dino', 13),
                    ('bell_cat', 'Bell cat', 14),
                    ('bear_kid', 'Bear kid', 15),
                    ('kungfu_kid', 'Kung fu kid', 16),
                    ('detective_kid', 'Detective kid', 17),
                    ('magician', 'Magician', 18)) v(key, name, sort)
 where k.pets_seeded_at is not null
on conflict do nothing;

-- Unmarked orgs: same org union as 20261222100000.
select wardrobe_items_seed(o.org_id)
  from (
    select org_id from members
    union select org_id from rooms
    union select org_id from seats
    union select org_id from devices
    union select org_id from groups
    union select org_id from device_type_catalogs
    union select org_id from map_item_catalogs
    union select org_id from character_option_catalogs
  ) o;
```

| Org state | Result |
|---|---|
| Marked, none of the keys | Six rows at sort 13..18; nothing else changes |
| Marked, has some of the keys (edited, hidden, repriced) | Those rows stay as they are; only missing keys are added |
| Unmarked | The union seeds all 19 and sets the marker |
| Created later, by either image | The replaced function seeds 19 |

The SQL was run while planning on a scratch Postgres 16 database, twice in a row: a plain org, one with an edited `bell_cat`, an unmarked org and an org created later each ended with 19 pets; no earlier row changed; the second run added nothing.

## Tests to write
- **Unit:** 19 ids, names and sort 0..18 (`seed.test.ts`, `wardrobe.test.ts`); script and lib `PET_IDS` equal (`pets.test.ts`).
- **`pets.db.test.ts`:** add the new file to `PET_MIGRATIONS` and `const SIX = [...]`. The GAME-053 cases call `runLatest()`, which now runs the new file: point them at the GAME-053 file followed by the new one, so they still test it. New GAME-056 cases, same shape as the GAME-053 ones: backfill with an uploaded pet and an edited shiba; re-run adds nothing; an Admin-edited `bell_cat` keeps every edit; an unmarked org gets all 19 through `runLatest()`; R6 with two orgs.
- **`schema-check.mjs`:**
  - Stage 17 before `20261223100000`: `critterOrg` (13 pets, shiba hidden and renamed), `critterEditOrg` (the same plus an edited `bell_cat`), `unmarkedOrg5`, with snapshots; add its lines to `laterOnly` and a "later run applies wardrobe_pets_six" check.
  - 46: `wantPets` gains six rows; the edited-org list gains the two new orgs; labels say 19.
  - 46b to 46e: the older-stage orgs also receive the six, so every "other rows equal the snapshot" filter excludes them by name, and the two `=== 13` counts become 19. No check is removed.
  - 46f (new): the function names `magician`; `critterOrg` gets exactly six rows at 13..18; `critterEditOrg` keeps its edit and gets five; `unmarkedOrg5` has 19; every older-stage org, `girlOrg` and `girlEditOrg` has one of each.
- **Commands:** `format:check`, `typecheck`, `check:layers`, `test`, `build`, `migrate:smoke`, `schema:check`, `test:db`, on a local throwaway Postgres only.

## Approach
1. Confirm PR #566 is merged; update from `origin/main`; re-check the newest migration and the next free schema-check stage.
2. Migration and README, then lib lists and unit tests, then DB tests and schema-check, then spec and ming-todo.
3. Run every command; record real output in `impl-log.md`. Reviewer and `security-ai-generated-code-auditor` review; Ming merges (High).

## Rollout and rollback
- The deploy dumps the database, migrates, then replaces the app. A failed migration leaves the old app running; `lock_timeout` 5 s aborts cleanly.
- Undo: a new migration that hides the six rows or restores the GAME-053 function body. Never delete rows: `wardrobe_unlocks` may reference them.
- A browser tab opened before the release may need a reload to show the pictures.

## Assumptions
- Hotspots: SIM-255 and SIM-260 also add migrations and probably schema-check stages. Whichever merges second renumbers.
- Inherited edge cases, accepted as in GAME-053: an org created while the migration runs can miss the six pets; the seed ignores the cap of 100 items per slot, so an org that ends above 100 pets (82 or more uploads) could no longer reorder them.

## Blocking questions
None.
