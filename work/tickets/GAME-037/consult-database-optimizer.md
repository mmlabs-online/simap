# Consult — database-optimizer — GAME-037 (2026-12-16)

GAME-037 consult (database-optimizer, read-only). Read: the ticket, the wardrobe migration, the wardrobe and character-option server code, the sprites/wardrobe lib, and the upload validator. Not read in detail: the schema-check/db-test code and the Characters UI (Characters page), apart from grep hits.

## Findings

1. **Original migration, `db/migrations/20261204200000_wardrobe_items.sql`**
   - `wardrobe_items_slot_check` is `slot in ('top','outfit','headwear','face')`.
   - The seed marker is `character_option_catalogs.wardrobe_seeded_at`.
   - `wardrobe_items_seed(org)` calls `character_options_seed`, sets the marker, and inserts the 7 items.
   - `members_seed_wardrobe_items()` is the trigger function and calls `wardrobe_items_seed`.
   - The backfill is a `select` over the union of all org-bearing tables.

2. **Existing constraints already accept a pet row.**
   - `wardrobe_items_slot_hair_mode_check` is `(slot='headwear') = (hair_mode is not null)`. A pet with null `hair_mode` passes.
   - `wardrobe_items_recolour_check` allows `recolourable=false` for any slot.
   - `wardrobe_items_source_check` needs exactly one of `builtin_key` / `image_drive_file_id`, so pets use `builtin_key`.
   - The key regex `^[a-z0-9]+(-[a-z0-9]+)*$` rejects underscores. `PET_IDS` are `cat_orange`, `cat_black`, `shiba` and `corgi`, so `cat_orange` and `cat_black` would **fail `wardrobe_items_builtin_key_check`**. See the decision under Recommendations.

3. **Price column.**
   - `price integer null` was added by migration `20261211100000_wardrobe_shop.sql` (SIM-175).
   - `wardrobe_items_price_check` allows 1..10000, and null means free. 500 is valid.
   - The seed must set `price = 500` explicitly. The old seed function leaves it null, and `wardrobe_items_seed` must not be edited, because bundled items stay free.

4. **`seedIfMissing`, `src/server/character-options/character-options.ts:72`.**
   - It runs `wardrobe_items_seed` only when no `wardrobe_seeded_at` marker exists. `edit.ts:62` does the same.
   - The old image never checks `pets_seeded_at`. It also never calls the pet seed, so an org the old image seeds fresh could miss pets until the trigger or the new image's `seedIfMissing` covers it.
   - The v0.4.8 image keeps working with pet rows. `listWardrobeItems` (`wardrobe.ts:70`) skips unknown slots (GAME-036).

5. **Unfiltered reads of `wardrobe_items`.**
   - `look-options.ts:46` has no slot filter, and `unlock.ts:189` selects every priced item.
   - Pet rows (slot `pet`, price 500) will therefore flow to the look options and the unlock price list.
   - Widening `WardrobeSlot` itself, as the ticket scope says, makes `Record<WardrobeSlot,…>` types require a pet entry. Places seen: `wardrobe-template.ts:21` `ROWS`; `ui/characters/test-wardrobe.ts` `NAMES`; `worn-sheets.ts`; `wardrobe-sheet-frames.ts`; `refs.ts:103` (`WARDROBE_SLOTS.flatMap`); `character-look/types.ts:50`.
   - `wardrobe.ts` already defines `ItemSlot = WardrobeSlot | "pet"` and `itemKeyPrefix` / `itemKeys` handle `pet`.

6. **Upload paths.**
   - `validateWardrobeCreateQuery` (`wardrobe-upload.ts:35`) validates slot against `WARDROBE_SLOTS`. Once pet is added there, a pet upload would pass slot validation and then fail at `wardrobeTemplate(pet)`. It must be refused with 422 `invalid_option`.
   - `isWardrobeTemplateSize` iterates `WARDROBE_SLOTS`, so it would need an `UploadSlot` subset.
   - `replaceWardrobeSheet` refuses builtin rows with 422, so replacing a pet's sheet is already refused. A test should confirm it.

7. **Constraint names in `pg-error.ts`.** `CHECKS` lists only `wardrobe_items_name_check`. A slot check violation is not mapped to a domain refusal, so it would surface as a 500. The ticket's "pg-error constraint names" should add `wardrobe_items_slot_check` only if a client can reach it, and the upload validator should make that unreachable.

8. **README.** `db/migrations/README.md` has no `wardrobe_items` entry, so the new migration adds a new README entry.

## Recommendations

**Migration** (new file, timestamp after `20261216110000`):
- Open with `set local lock_timeout = '5s';`.
- `alter table wardrobe_items drop constraint wardrobe_items_slot_check;` then `add constraint wardrobe_items_slot_check check (slot in ('top','outfit','headwear','face','pet')) not valid;` then `validate constraint`. The drop and re-add happen in one transaction, so no window exists without the check. Validating takes only a SHARE UPDATE EXCLUSIVE lock, and the table is small, so a single transaction is fine. The old image would fail inserts of a pet slot only if it tried one, and it does not.
- `alter table character_option_catalogs add column pets_seeded_at timestamptz null;`.
- Create `wardrobe_pets_seed(p_org uuid)` in the same style as the original:
  - First `perform wardrobe_items_seed(p_org)`, so the marker row exists. Never insert into the catalogs table directly.
  - Then `update ... set pets_seeded_at = now() where org_id = p_org and pets_seeded_at is null;`.
  - Then `if found`, insert 4 rows with `slot 'pet'`, `builtin_key`, `name`, `hair_mode null`, `recolourable false`, `price 500`, `hidden false`, `sort 0..3` and `on conflict do nothing`.
  - It must not raise, because it runs inside member inserts.
- Replace `members_seed_wardrobe_items()` with `create or replace`, calling `wardrobe_items_seed` and then `wardrobe_pets_seed`. Do not touch the trigger itself.
- Backfill last with the same union query, calling `wardrobe_pets_seed`.
- The trigger is `after insert on members`. An old-image member insert during rollout runs the new function body (functions are late-bound), so new orgs from the old image still get pets.
- Header comment with the rollback note: forward-only; a later migration would drop the function, the column and the pet rows.

**Key format.** The key regex forbids `_`, but `PET_IDS` uses underscores. Decide one of:
- (a) DB `builtin_key` is the hyphenated form (`cat-orange`) and code maps it to `cat_orange`. Adds mapping risk.
- (b) Widen `wardrobe_items_builtin_key_check` to allow `_` (drop and re-add, `not valid` then validate; the previous image does not care).
- Leaning (b), or the OQ-256 ruling if it already decided this. A dot-free key is already guaranteed. Keep `PET_IDS` as the single source, and the parity test in `seed.ts` must cover pets.

**Seed parity.**
- `seed.ts` today derives from `BUNDLED_ITEMS`. Add a separate `SEED_PET_ITEMS` from `PET_IDS` with a fixed name, sort, price 500, `hairMode` null and `recolourable` false.
- The db test compares this to the rows `wardrobe_pets_seed` inserts, so the migration and the lib cannot drift.
- Do not put pets into `BUNDLED_ITEMS`: it drives art and atlas keys, and `hairModeOf` / `itemKeys` assume wardrobe items.

**Types.**
- Make `WardrobeSlot` include `pet` (per the ticket) and introduce `UploadSlot = Exclude<WardrobeSlot,'pet'>`.
- Use `UploadSlot` in: `wardrobeTemplate`, `wardrobe-sheet-frames`, `wardrobe-sheet` validation, `worn-sheets`, the create-upload validator and `isWardrobeTemplateSize`, the UI upload/`openCreate`/`onUpload`, and the sheet server code (`sheet.ts`, `countSlot`).
- Keep `WARDROBE_SLOTS` including `pet` for listing, reorder and edit, and add `UPLOAD_SLOTS`.
- Run `pnpm typecheck` to find the `Record<WardrobeSlot,…>` sites.
- Make `ItemSlot` equal `WardrobeSlot`, or remove it, since `itemKeyPrefix` can then take `WardrobeSlot`.

**Server.**
- `seedIfMissing` and `edit.ts:62` must also fire when `pets_seeded_at is null`: call `wardrobe_pets_seed` (idempotent), or use `wardrobe_seeded_at is null or pets_seeded_at is null`.
- `seedIfMissing` is an R6-scoped call through `orgQuery`; keep it that way.
- Upload create with slot `pet` returns 422 `invalid_option`, checked before the licence check. Returned after the auth wrapper, which is fine under R7 (domain refusal, no side effect).

**Reorder, edit and shop.**
- Reorder and edit already use `org_id = $1 and slot = $2`, so they work for pets. Add a db test for pet rename, reorder, hide and price.
- Edit validation of the price (1..10000) is unchanged.
- Decide whether look options (`look-options.ts`) filter pets out until GAME-039. Recommended: filter `slot <> 'pet'` there, or let consumers tolerate them. The unlock price list at `unlock.ts:189` is harmless but check it for a slot assumption.
- Planner's decision. The out-of-scope list says the look key and picker are GAME-039, so at minimum the look validators must not crash on a pet item.

**UI.** `CharactersView` / `CharactersPage` iterate `WARDROBE_SLOTS`. Add a Pet group with `ItemList` hiding the Upload button when the slot is not an upload slot. Copy goes in `src/ui/copy/characters.ts`.

**Tests.**
- DB: seeding is idempotent; run twice gives exactly 4 pet rows per org.
- DB: a new member insert triggers the seed.
- DB: a backfilled pre-existing org gets exactly 4 pets, priced 500 and non-recolourable.
- DB: R6, another org's pet rows are not listed or editable (existing `orgQuery` fixtures).
- DB: constraint test for slot `pet` insert (valid) and slot `hat` (23514 `wardrobe_items_slot_check`).
- DB: pre-migration org simulation: reset `pets_seeded_at = null` and run the seed; only pets are added and no existing item rows change.
- Unit: seed parity test, plus an upload `pet` 422 test.
- `scripts/schema-check.mjs`: checks for the constraint definition, the `pets_seeded_at` column (nullable timestamptz), the function's existence, and 4 pets per org with price 500 and `recolourable=false`. The existing check "26" counts 7 items for an org; check whether it counts all rows, because 4 pets would break an exact count.
- `pnpm migrate:smoke` and `pnpm test:db`.

## Risks

- **The 7-item exact count in `schema-check.mjs` (checks 26 and 2626) and `wardrobe.db.test.ts`** will break once pets are seeded, if they count all rows rather than slots.
- **Underscore in `builtin_key` versus the regex.** A hard failure of the seed insert inside the members trigger. If `wardrobe_pets_seed` fails there, **every member insert fails**, including for new orgs. Test the seed with the exact PET_IDS values before merge. An exception block is a possible safety net, but a plain correct insert is better.
- **Trigger ordering and deadlock.** The new function takes the catalogs row lock via `character_options_seed` first, as before, so lock order is unchanged. Concurrent member inserts in a new org serialise on that one row (existing behaviour).
- **Backfill size.** One `select` per org inside the migration transaction; fine at current scale.
- **Widening `WardrobeSlot`** touches ~30 files. Risk: a pet slipping into the look and sheet code (`refs.ts`, `worn-sheets`, picker). Use `UploadSlot` to contain it, and make `look-options` tolerant.
- **Rollback.** The previous image is safe: it ignores pet rows (`wardrobe.ts:70`) and its member inserts hit the new trigger function. If the migration is applied and the image rolled back below v0.4.8 (before GAME-036), `listWardrobeItems` would break on an unknown slot. Gated on M-G7, which Ming has confirmed (v0.4.8, 2026-12-16). Record the date and image tag in Handoff (ticket Notes already hold the confirmation).
- **High path (`db/migrations`).** Needs plan approval and Ming merges. The pre-release DB backup is a Ming step (`work/ming-todo.md`).

## Open questions

1. What key format does OQ-256 settle on for the pet `builtin_key`: `cat_orange` (regex widened) or `cat-orange`?
2. What display names for the 4 pets (OQ-256)? The ticket gives none beyond the ids.
3. Should the look-options and unlock lists exclude pets until GAME-039, or include them?
4. Should the 500 price be a seed default only, or also a constant in lib shared with the schema-check?
5. Are pets `hidden=false` on seed, as the ticket scope says ("visible")? (GAME-038 art is merged.)
