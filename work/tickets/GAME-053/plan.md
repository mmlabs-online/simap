Status: READY

# Plan — GAME-053: Seed the Chibi girl, Dress girl and Suit boy pets for every org

## Decisions for Ming
Gate: plan-approval (High path `db/migrations`). Ming has approved only the art and the names (2026-12-22, "Duyệt hình, mở PR"). Everything below is a default to confirm. None blocks the plan.

| # | Decision | Default used | Why |
|---|---|---|---|
| DM-1 | Price | 500 cookies each | D208, D234, D235; the same as the other 10 pets (`PET_SEED_PRICE`). |
| DM-2 | Visible on arrival | Visible in every org, also in an org whose Admin hid every other pet | D234, D235. Same as GAME-045/048/051 (GAME-051 security review, finding 1). An Admin can hide them. |
| DM-3 | Recolourable | `false` | Spec VIS-08: "A pet is never recolourable". |
| DM-4 | Order | Chibi girl 10, Dress girl 11, Suit boy 12, after the White snake (9) | D235. In an org that uploaded its own pets, these `sort` values can tie with the uploads (an upload takes `max(sort) + 1`, `src/server/wardrobe/sheet.ts:138`). Ties are shown by name, then id (`src/server/wardrobe/wardrobe.ts:62`), so the new pets can sit among the uploads. No row is moved; the Admin can reorder. |
| DM-5 | Release order | The art (GAME-052, GAME-054) and this migration may ship in one release | The deploy migrates before it replaces the app (*Rollout*). For that short time, or for longer if the deploy is rolled back, an old image without the art sells these pets with no picture. Nothing is lost: the purchase is kept and the pet appears once an image with the art runs. Stricter alternative: release GAME-052 and GAME-054 first, and this ticket in the next release. |
| DM-6 | Orgs that already have the pets seeded (`pets_seeded_at` set) | Per-key `insert … select … on conflict do nothing`, no second marker | Same as GAME-045/048/051. It never updates a row, so Admin edits stay. |
| DM-7 | Decision log | No new D-number. D234 and D235 already record the pets; Ming's approval is dated in the ticket's *Notes*. Code and docs cite D234 and D235. | Avoids the wrong-number problem of GAME-051 (planned D229, became D230). If Ming changes a default, the orchestrator records it. |

## Scope summary
- Ticket goal: "Every org, existing and new, gets the Chibi girl, the Dress girl and the Suit boy as bundled `pet` items, so members can buy and equip them."
- Ticket scope: "One forward-only migration that adds the three pets to the bundled pet seed and backfills every existing org once." "Idempotent per org: never a second copy; Admin renames, hides and prices are never overwritten."
- D234: "Shop defaults follow the other human pets (every org, visible, 500 cookies, never recolourable, after the White snake), to confirm at the GAME-053 plan approval."
- D235: "Shop defaults follow the other human pets, in the order Chibi girl, Dress girl, Suit boy, to confirm at the GAME-053 plan approval."
- Spec VIS-08 *Starter set* (`docs/spec-v1.md:2809-2816`): "Existing orgs and new orgs get the same set … Pets are seeded org data (R6); they are hidden, never deleted." OQ-256 (`:5017-5018`) lists names and keys in order.
- Done by GAME-052/054, not touched here: art, atlas, `src/lib/sprites/keys.json`, script `PET_IDS` (`scripts/sprites/pets.mjs:13-27`), style guide.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Runs only after GAME-052 and GAME-054 are merged. | PR #563 and PR #564 show as merged on GitHub before the branch is cut. `scripts/sprites/pets.test.ts:89` checks that lib and script `PET_IDS` are equal; the 209-key test (`:62`) still passes. |
| 2 | Every existing and new org has exactly one of each of the three pets, visible, not recolourable, at the agreed price. | `pnpm schema:check`: section 46 (13 pets for every org of the union, the previous-image member insert and a bare org) and new 46e. `pnpm test:db src/server/wardrobe/pets.db.test.ts`: new-org and previous-image tests at 13, `› GAME-053 backfill …`, `› GAME-053 an unmarked org …`. |
| 3 | Re-running the seed, or an org that already has a key, adds nothing and changes no Admin edits. | `pets.db.test.ts › GAME-053 re-running …` and `› GAME-053 an org with an Admin-edited dress_girl …`; schema-check 46e `girlEditOrg` and the global duplicate check (`:7338-7345`). |
| 4 | R6: no other org's rows are visible or editable. | `pets.db.test.ts › GAME-053 R6 backfill …`: B's list has none of A's ids, B's PATCH gives 404 `not_found`, B's reorder gives 422 `invalid_order`. |
| 5 | Forward-only, and the previous image keeps working with the new rows (R2). | Only one new SQL file; no applied migration in the diff. `diff` against `20261218120000_wardrobe_pets_snake_white.sql`: the 10 old `values` rows are identical except the comma after the last one. `pnpm migrate:smoke`, schema-check "46 previous-image member insert …", and *Previous image* below. |

## Ming verification after merge
The orchestrator adds this to `work/ming-todo.md`:
`- [ ] M-G53 (2026-12-22, GAME-052/GAME-053/GAME-054 human pets) Next release: check that the pre-release DB backup was taken (migration <file> seeds Chibi girl, Dress girl, Suit boy). After release, reload the page: Characters → Items → Pets shows Chibi girl, Dress girl and Suit boy after White snake at 500 cookies; the shop shows the same with pictures; buy one, equip it, see it on the map.`

M-G51 is still unticked and expects 10 pets. If both migrations go out in one release, the page shows 13; the orchestrator adjusts M-G51.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261222100000_wardrobe_pets_girls_suit.sql` | **New**, full SQL below. Sorts after `20261221100000_cookie_gifts.sql`, the newest file in this checkout. Re-check the latest `origin/main` before committing; rename if a later file landed (then also the names in the tests, schema-check and README). | AC 2, 3, 5 | **High** |
| `db/migrations/README.md` | New entry directly after the White snake entry (`:479-488`), same wording: function replaced (GAME-051 body plus 3 rows, sort 10..12), per-key backfill, no marker, `sort` ties, previous image, rollback note. State the art condition as in *Previous image*. | Ticket scope, R2 | **High** |
| `src/lib/sprites/wardrobe.ts` | `:60-71` append `"chibi_girl"`, `"dress_girl"`, `"suit_boy"`; `:59` comment adds GAME-052/054/053, D234, D235. | Seed parity | no |
| `src/lib/sprites/wardrobe.test.ts` | `:73-84` expected list gains the three ids. | Existing test | no |
| `src/lib/wardrobe/seed.ts` | `:30-41` `PET_NAMES` gains `chibi_girl: "Chibi girl"`, `dress_girl: "Dress girl"`, `suit_boy: "Suit boy"` (the `Record` type requires them); comments `:29` (D234, D235) and `:46` (new migration). | Seed parity | no |
| `src/lib/wardrobe/seed.test.ts` | `:40-53` title "… D230/D234/D235 names, sort 0..12 …"; three more names. | R5 | no |
| `scripts/sprites/pets.test.ts` | `:89-92` title "… lib PET_IDS equals script PET_IDS"; replace the comment and both `slice` assertions with `expect(PET_IDS).toEqual([...LIB_PET_IDS]);`. | Ticket scope | no |
| `scripts/schema-check.mjs` | Stage 16, sections 46 to 46d raised to 13 pets, new 46e. See *Tests*. | AC 2, 3, 5 | no |
| `src/server/wardrobe/pets.db.test.ts` | Harness entry, titles, five GAME-053 cases. See *Tests*. | AC 2, 3, 4 | no |
| `src/server/wardrobe/wardrobe.db.test.ts` | `:145`, `:157` titles "10 pets" → "13 pets"; `:151`, `:152`, `:166` `17` → `20`. | Hard-coded counts | no |
| `src/server/character-options/character-options-edit.db.test.ts` | `:301` title and `:312` `pets: 10` → `13`. | Hard-coded counts | no |
| `docs/spec-v1.md` | `:2809-2810` "13 bundled pets (… White snake added by D230; Chibi girl added by D234; Dress girl and Suit boy added by D235)". `:5018` after White snake: `"Chibi girl" (pet.chibi_girl) (D234), "Dress girl" (pet.dress_girl) and "Suit boy" (pet.suit_boy) (D235)`, keys in backticks as the others. | Ticket scope | no |

**Checked, no change needed:**
- `src/app/dev/roommap-busy/*` cycles `PET_IDS` by modulo (`busy-fixture.ts:65`, `BusyRoomDemo.tsx:59,101`), so the demo shows the new pets. No test imports it.
- `sheet.db.test.ts:381-390` counts the starters at run time. Picker, shop and Characters tests use their own fixtures, not `PET_IDS` or `SEED_PET_ITEMS`.
- `committed-atlas.test.ts`, `pet.test.ts`, `wardrobe-sheet-frames.test.ts` and the editor golden snapshot follow the script list and atlas (already updated by GAME-054).
- `seedIfMissing` (`src/server/character-options/character-options.ts:73-82`) calls the same DB function and does nothing for an org with both markers.
- `scripts/sprites/pets.mjs:12` already says a test keeps the lists equal; that becomes true again.

## Previous image
Unknown builtin keys are safe in the old code. It selects pets by slot and never by `PET_IDS`, whose only non-test importers are `src/lib/wardrobe/seed.ts` and `src/app/dev/roommap-busy/*`:

| Path | How it treats an unknown builtin key |
|---|---|
| List | `src/server/wardrobe/wardrobe.ts:68-72` skips only unknown **slots**; the key is passed through (`:32`). |
| Look save | `src/lib/character-look/refs.ts:72-75` checks only that the row exists in the org with slot `pet`. |
| Draw key | `src/lib/character-look/resolve.ts:142-158` accepts any `pet.<key>` of the right form. |
| Map | `src/lib/sprites/pet.ts:158` and `:201`: a missing frame draws nothing. |
| Picker and shop | `src/ui/portal/pixel-look-preview.ts:225` returns null; `src/ui/portal/PixelLookPicker.tsx:82-90` then shows no figure. |
| Seeding | Member inserts call the DB function, so they seed 13 pets. |

**Which image needs the frames.** The rows are only *drawn* by an image whose atlas has all 48 frames, so it must contain both GAME-052 and GAME-054. An image built from `main` with this ticket always does. The older image that serves during the migrate step may not; it does not fail, the pets just have no picture (DM-5). The GAME-051 header says the previous image's "atlas already holds these frames"; do not copy that sentence, because it holds only if the art was released earlier.

## Data model / migration
No table, column, index or constraint change. The three keys and names pass `wardrobe_items_builtin_key_check` and `wardrobe_items_name_check`. One transaction. No downgrade (R2). `db/migrations/20261222100000_wardrobe_pets_girls_suit.sql`:

```sql
-- GAME-053 (VIS-08, D234, D235, OQ-256): Chibi girl, Dress girl and Suit boy join the bundled pets, sort 10..12, visible,
-- 500, not recolourable. `create or replace` of wardrobe_pets_seed (the GAME-051 body: its 10 rows unchanged, + 3), then
-- a per-key backfill of marked orgs (`on conflict do nothing` on wardrobe_items_org_builtin_key: never updates a row, so
-- Admin renames, hides, prices and orders stay), then the GAME-037 union for unmarked orgs. No second marker. Re-runnable.
-- Previous image: calls the same function and lists pet rows by slot and builtin key without a PET_IDS filter. The frames
-- come with GAME-052 and GAME-054; an image without them lists and sells these pets but draws nothing for them.
-- Rollback: forward-only; a later migration may hide the pets or restore the GAME-051 body; rows are never deleted.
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
      (p_org, 'pet', 'suit_boy',    'Suit boy',    null, false, 500, 12)
    on conflict do nothing;
  end if;
end
$$;

insert into wardrobe_items (org_id, slot, builtin_key, name, hair_mode, recolourable, price, sort)
select k.org_id, 'pet', v.key, v.name, null, false, 500, v.sort
  from character_option_catalogs k
 cross join (values ('chibi_girl', 'Chibi girl', 10),
                    ('dress_girl', 'Dress girl', 11),
                    ('suit_boy', 'Suit boy', 12)) v(key, name, sort)
 where k.pets_seeded_at is not null
on conflict do nothing;

-- Unmarked orgs: same org union as 20261218120000.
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
| Marked, none of the keys | Three rows at sort 10..12; no other row changes. |
| Marked, has one of the keys (edited, hidden, repriced) | That row is kept as is; only the missing keys are added. |
| Marked, Admin edited, hid or reordered other pets | Those rows are unchanged; the new pets come last unless `sort` ties (DM-4). |
| Unmarked (`pets_seeded_at` null, or no catalog row) | The union seeds all 13 and sets the marker. |
| Created later, by either image | The replaced function seeds 13. |

## API contract
None. `GET /api/wardrobe-items` returns three more items under `items.pet`, same shape.

## Tests to write
**Unit**

| Test (file › name) | Covers |
|---|---|
| `src/lib/wardrobe/seed.test.ts` (`:40`), `src/lib/sprites/wardrobe.test.ts` (`:73`) | 13 ids, names, sort 0..12, price 500 |
| `scripts/sprites/pets.test.ts › … lib PET_IDS equals script PET_IDS` | AC 1 |

**`src/server/wardrobe/pets.db.test.ts`**

Harness: append the new file to `PET_MIGRATIONS` (`:49-53`), so each replay ends with the newest function body. Add `const HUMANS = ["chibi_girl", "dress_girl", "suit_boy"];` and `runLatest`, which runs only the last entry in a transaction.

Existing cases: assertions already use `N`, so only titles change.
- "10" → "13" at `:89, 100, 110, 127, 149, 160, 171, 340, 407, 423`.
- Pre-state counts: `:221` "7 pets" → "10 pets"; `:293` "8 pets" → "11 pets" (twice); `:377` "9 pets" → "12 pets" (twice).

| New case | Covers |
|---|---|
| `GAME-053 backfill`: `dropKeys(HUMANS)`, a renamed and hidden shiba, plus one uploaded pet (`builtin_key` null, `image_drive_file_id` set, sort 10). After `runLatest()`: exactly the three rows added, `shape` equal to `SEED_PET_ITEMS`, visible; every other pet (the upload included) and clothing deep-equal the snapshot; `dtoPets` is ordered by sort, then name. | AC 2, 3, DM-4 |
| `GAME-053 re-running the migration adds nothing`: pet rows deep-equal before and after a second run | AC 3 |
| `GAME-053 an org with an Admin-edited dress_girl` ('Rosa', hidden, price 50, sort 13) and the other two missing: only `chibi_girl` and `suit_boy` are added; one `dress_girl` with every edit kept | AC 3 |
| `GAME-053 an unmarked org` (pets deleted, marker null), using `runLatest()`: all 13, marker set. The full replay would hide a broken union here, because the first old file already marks the org. | AC 2 |
| `GAME-053 R6 backfill`: same shape as `:435-461`, with A's edited `dress_girl`; B gets its own three rows | AC 4 |

**`scripts/schema-check.mjs`**

| Part | Change |
|---|---|
| Stage 16 | After stage 15 (`:673`), files `< "20261222100000"`, same pattern as `:637-673`. `girlOrg` (10 pets, shiba hidden and renamed), `girlEditOrg` (the same plus the edited `dress_girl` 'Rosa'), `unmarkedOrg4` (no pets, marker null), with snapshots. Add `...stage16Lines` after `:687` and a check "1 later run applies wardrobe_pets_girls_suit" after `:739`. `cookie_gifts` now applies in this stage; section 49 checks only the final schema, so it is unaffected. |
| 46 | `wantPets` (`:7085-7096`) gains the three rows at 10..12; `:7110`, `:7181`, `:7200` use `wantPets.length`; the edited-org list (`:7136`) gains `girlOrg`, `girlEditOrg`; labels at `:7139, 7159, 7165, 7175, 7194` say 13. |
| 46b, 46c, 46d | The older-stage orgs now also receive the three pets. Define `const HUMANS = [...]` once in section 46 and exclude it from every "other rows equal the snapshot" filter: `:7240`, `:7255`, `isBoyOrWhite` (`:7275`), `:7312`, and the SQL filter at `:7324` (`not in (…)`). `:7236` and `:7251` count 13. Labels at `:7262, 7298, 7327` say 13. |
| 46e (new, after `:7337`) | The function body names `suit_boy`. `girlOrg`: other rows equal the snapshot, and exactly three new rows at 10..12, 500, visible, not recolourable. `girlEditOrg`: `dress_girl` and other rows equal their snapshots, and it has one `chibi_girl` and one `suit_boy`. `petsOk(unmarkedOrg4)`. Every older-stage org (`petMoreOrg, snakeOrg, boyOrg, coatOrg, whiteOrg, whiteEditOrg`) has exactly one of each. |

Commands: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm migrate:smoke`, `pnpm schema:check`, `pnpm test:db` (local Postgres only).

## Approach
1. Confirm PR #564 is merged; update from `origin/main`; branch `ticket/GAME-053` (or the session's branch) from it (D144). Re-check the newest migration.
2. Add the migration and the README entry.
3. Update the lib lists and unit tests; restore the equality test.
4. Update the DB tests, then schema-check (stage 16, 46 to 46d, 46e).
5. Update the spec; run every command above and record real output in `impl-log.md`.

Rules: R2 (new file only, no DDL besides the function body, safe for the previous image); R6 (each row takes `org_id` from its own catalog row, R6 db test); R1 (lib stays pure); R5 (tests above). R3 and R7 are not touched.

## Rollout and rollback
- The deploy dumps the database, runs the migrations, then replaces the app (`deploy/deployment-repo/.github/workflows/deploy-simap.yml:11-13`). If the migration fails, the old app keeps running.
- If the new app is unhealthy, the old image is restored without un-migrating (`:14-16`). It keeps working; without the art it shows the pets with no picture (DM-5).
- Browser tabs opened before the release may hold the old atlas; a reload shows the new pets.
- Undo: a new migration that hides the three rows or restores the GAME-051 function body. Never delete the rows: `wardrobe_unlocks` may reference them.
- Locks: one catalog row for the function, then about three inserts per org. `lock_timeout` 5 s aborts cleanly.

## Specialist input used
None: no `consult-*.md` exists. `loop.config.md` maps area `db` to `database-optimizer`, and the fast lane does not apply (gate is plan-approval). GAME-051 also ran without one and passed review; the orchestrator decides whether to run it. `security-ai-generated-code-auditor` runs at review (area security, `**/*.sql`).

## Assumptions
- This checkout still shows GAME-054 as DONE with PR #564, not MERGED, and I could not check GitHub. AC 1 depends on that merge.
- `origin/main` is ahead of this checkout, so a newer migration may exist there. Step 1 covers it.
- GAME-052, GAME-053 and GAME-054 have no row in this checkout's `work/backlog.md`; the orchestrator adds them on `main`.
- Hotspot: SIM-255 (BACKLOG) also adds a migration, and probably a schema-check stage. Whichever merges second renumbers its stage and re-checks its timestamp.
- Two inherited edge cases are accepted, as in GAME-045/048/051:
  - An org whose first member is inserted while the migration transaction is open can be seeded by the old function body and miss the three pets.
  - The seed ignores the cap of 100 items per slot, and a reorder accepts at most 100 ids (`src/lib/validate/character-options.ts:75`), so an org with 98 or more pets could no longer reorder them.
- Size: about 60 lines of SQL and README, 10 of lib, 200 of tests and schema-check.

## Blocking questions
None.

## Split proposal
None.
