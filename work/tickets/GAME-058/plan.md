Status: READY

# Plan — GAME-058: Seed the áo dài outfits and Tết headpieces for every org

## Decisions for Ming
Gate: plan-approval (High path `db/migrations`). Already decided (D251): built in for every org, the designs, 200 cookies each. Defaults to confirm:

| # | Decision | Default |
|---|---|---|
| DM-1 | Headpieces | Two separate items, Khăn đóng and Mấn, each sold on its own at 200 cookies |
| DM-2 | Names | "Red áo dài", "Men's áo dài", "My colour áo dài", "Khăn đóng", "Mấn"; an Admin can rename them |
| DM-3 | Who can wear them | Any member, any item; there is no gender setting |
| DM-4 | When they show | Visible in every org from the release, not tied to the Tết season switch; an Admin hides them after Tết if wanted, and owners keep them |
| DM-5 | Order | After the existing items of each slot (outfit 3..5, headwear 2..3); a tie with an uploaded item shows by name |
| DM-6 | Release | Art (GAME-057) and this migration may ship in one release. Between migrate and app swap, or after a rollback, the old image sells these items but draws the base clothes |

## Acceptance criteria → verification
| # | Criterion | Verification |
|---|---|---|
| 1 | After GAME-057 | PR merged; the generator ids equal `BUNDLED_ITEMS` again in `wardrobe.test.ts`, with no exception |
| 2 | One of each per org | `schema:check` new stage and section; `wardrobe.db.test.ts` new-org, backfill and unmarked cases |
| 3 | Re-run and Admin edits | `wardrobe.db.test.ts`: run twice; an org with an edited `ao-dai-red` keeps it |
| 4 | Old items | Snapshot of earlier rows unchanged; the 7 have `price` null |
| 5 | R6 | Org B's list holds none of A's ids; PATCH of A's item from B gives 404 |
| 6 | R2 | One new SQL file, no applied file changed; `migrate:smoke`; previous-image member insert |

## Files to create / modify
| File | Change | High path? |
|---|---|---|
| `db/migrations/20261228100000_wardrobe_tet_clothing.sql` | **New**, SQL below; re-check the newest file on `origin/main` before commit | **High** |
| `db/migrations/README.md` | Entry with rollback note | **High** |
| `src/lib/sprites/wardrobe.ts` + test | Five `BUNDLED_ITEMS` entries, optional `price` | no |
| `src/lib/wardrobe/seed.ts` + test | `price` on `SeedWardrobeItem` (null for the first 7, 200 for the new) | no |
| `scripts/sprites/wardrobe.test.ts` | Remove the GAME-057 exception | no |
| `scripts/schema-check.mjs` | Stage before the new file; `seed26` and its counts 7 → 12; the older clothing counts in section 46 | no |
| `src/server/wardrobe/wardrobe.db.test.ts`, `pets.db.test.ts`, `wardrobe-edit.db.test.ts`, `src/server/character-options/character-options-edit.db.test.ts` | Counts 7 → 12 and 26 → 31, headwear and outfit key lists; new cases above | no |

## Migration
No table, column, index or constraint change. One transaction.

```sql
-- GAME-058 (VIS-06, PTS-09, D251): three áo dài outfits and two Tết headpieces join the bundled clothing, visible, 200
-- cookies. `create or replace` of wardrobe_items_seed (the GAME-037 body: its 7 rows unchanged with price null, + 5),
-- then a per-key backfill of marked orgs (`on conflict do nothing` on wardrobe_items_org_builtin_key: never updates a
-- row, so Admin edits stay), then the org union for unmarked orgs. Re-runnable.
-- Previous image: calls the same function and lists items by slot without a key filter. The frames come with GAME-057;
-- an image without them lists and sells these items but draws the base clothes.
-- Rollback: forward-only; a later migration may hide the items or restore the GAME-037 body; rows are never deleted.
set local lock_timeout = '5s';

create or replace function wardrobe_items_seed(p_org uuid) returns void language plpgsql as $$
begin
  perform character_options_seed(p_org);
  update character_option_catalogs set wardrobe_seeded_at = now()
   where org_id = p_org and wardrobe_seeded_at is null;
  if found then
    insert into wardrobe_items (org_id, slot, builtin_key, name, hair_mode, recolourable, price, sort) values
      (p_org, 'outfit',   'uniform-red',    'Red uniform',    null,   false, null, 0),
      (p_org, 'outfit',   'uniform-orange', 'Orange uniform', null,   false, null, 1),
      (p_org, 'outfit',   'casual',         'Casual',         null,   true,  null, 2),
      (p_org, 'outfit',   'ao-dai-red',     'Red áo dài',     null,   false, 200,  3),
      (p_org, 'outfit',   'ao-dai-men',     'Men''s áo dài',  null,   false, 200,  4),
      (p_org, 'outfit',   'ao-dai-colour',  'My colour áo dài', null, true,  200,  5),
      (p_org, 'headwear', 'peaked-cap',     'Peaked cap',     'trim', false, null, 0),
      (p_org, 'headwear', 'baseball-cap',   'Baseball cap',   'trim', false, null, 1),
      (p_org, 'headwear', 'khan-dong',      'Khăn đóng',      'full', false, 200,  2),
      (p_org, 'headwear', 'khan-man',       'Mấn',            'full', false, 200,  3),
      (p_org, 'face',     'glasses',        'Glasses',        null,   false, null, 0),
      (p_org, 'face',     'sunglasses',     'Sunglasses',     null,   false, null, 1)
    on conflict do nothing;
  end if;
  perform wardrobe_pets_seed(p_org);
end
$$;

insert into wardrobe_items (org_id, slot, builtin_key, name, hair_mode, recolourable, price, sort)
select k.org_id, v.slot, v.key, v.name, v.hair_mode, v.recolourable, 200, v.sort
  from character_option_catalogs k
 cross join (values ('outfit',   'ao-dai-red',    'Red áo dài',       null,   false, 3),
                    ('outfit',   'ao-dai-men',    'Men''s áo dài',    null,   false, 4),
                    ('outfit',   'ao-dai-colour', 'My colour áo dài', null,   true,  5),
                    ('headwear', 'khan-dong',     'Khăn đóng',        'full', false, 2),
                    ('headwear', 'khan-man',      'Mấn',              'full', false, 3))
            v(slot, key, name, hair_mode, recolourable, sort)
 where k.wardrobe_seeded_at is not null
on conflict do nothing;

-- Unmarked orgs: same org union as 20261223100000.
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

Tried while planning on a scratch Postgres 16 with every current migration, applied twice in a row: a seeded org, an org that already had an edited `ao-dai-red`, an unmarked org and an org created later each ended with 12 clothing items and 19 pets; no earlier row changed; the second run changed nothing.

## Approach
1. GAME-057 merged; update from `origin/main`; re-check the newest migration and the next free schema-check stage.
2. Migration and README, then lib and unit tests, then DB tests and schema-check.
3. Run `format:check`, `typecheck`, `check:layers`, `test`, `build`, `migrate:smoke`, `schema:check`, `test:db` on a throwaway Postgres; record the output in `impl-log.md`. Reviewer and `security-ai-generated-code-auditor` review; Ming merges (High).

## Rollout and rollback
- Back up production before the release. `lock_timeout` 5 s aborts cleanly and leaves the old app running.
- Undo: a new migration that hides the five rows or restores the previous function body. Never delete rows: `wardrobe_unlocks` may reference them.

## Assumptions
- Accepted as in GAME-056: an org created while the migration runs can miss the items; the seed ignores the cap of 100 items per slot.

## Blocking questions
None.
