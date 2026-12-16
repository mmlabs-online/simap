# Consult — software-architect — GAME-037 (2026-12-16)

## GAME-037 architecture consult: pet slot widening and starter pets

The most important finding is a blocker. The seed as written would fail the migration, because the existing `wardrobe_items_builtin_key_check` refuses the pet keys `cat_orange` and `cat_black`.

### Findings

**F1 (blocker): the pet keys fail the existing builtin-key check.**
- `db/migrations/20261204200000_wardrobe_items.sql:28-30` has `builtin_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`, which allows hyphens only.
- OQ-256 (`docs/spec-v1.md:4478`), `PET_IDS` (`src/lib/sprites/wardrobe.ts:57`) and the GAME-038 atlas keys all use underscores.
- `itemKeyPrefix` builds `pet.${item.id}` from the builtin key, so the stored key must equal the atlas id exactly.
- Result: inserting `cat_orange` raises 23514, which aborts the whole migration, including the backfill.

**F2: what the previous image (v0.4.8) does with `pet` rows.** It is mostly safe.
- **Safe:**
  - `listWardrobeItems` skips unknown slots (`src/server/wardrobe/wardrobe.ts:70`).
  - `readLookOptions` (`src/server/character-options/look-options.ts:46`) passes pet rows through without checking the slot. The only consumers are `rowOf`/`refusedKey` (`src/lib/character-look/refs.ts:61-96`) and `resolve.ts:67-76`, and both match by id plus an explicit slot list, so a pet row is never used. The callers are chat, mentionable, layout, look and ranking; all derive characters on the server, and no browser validator checks `LookOptions.items[].slot`.
  - Reorder: `validateWardrobeOrder` refuses `pet` with 422 `invalid_option`.
  - Sheet replace on a pet row: `builtin_key` is not null, so it gets 422 `not_allowed` (`src/server/wardrobe/sheet.ts:231`).
  - The browser `loadItems` (`src/ui/portal/pixel-look-api.ts:83`) ignores the extra `pet` key.
- **Allowed but harmless (own org only, R6 holds):**
  - PATCH `/api/wardrobe-items/<petId>` on the old image renames, hides or prices a pet. The old UI never shows pet ids, so this needs a hand-made request.
  - `unlockItem` (`src/server/points/unlock.ts:96-151`) accepts any item id with no slot check. A member who knows a pet id can buy it on either image before GAME-039. The spec says pets are bought through the existing flow, so this is intended, but it is worth one db test (unlock of a pet id works, and another org's pet id gets 404).
- **Conclusion:** the GAME-036 security follow-up (shop/purchase, admin item edit, `listSlotItems` callers) is satisfied by the existing code. No change to the old paths is needed; a db test should pin it down.

**F3: widening `WardrobeSlot` changes more than the files the ticket lists.** Adding `pet` to `WardrobeSlot` / `WARDROBE_SLOTS` affects:
- `src/lib/sprites/wardrobe-template.ts:21`: `ROWS: Record<WardrobeSlot, …>` stops typechecking.
- `src/lib/validate/wardrobe-upload.ts:35` (create accepts `pet`) and `:53-57`: `isWardrobeTemplateSize` would call `wardrobeTemplate("pet")`.
- These take `WardrobeSlot` and should take the upload-only type: `wardrobe-sheet-frames.ts`, `validate/wardrobe-sheet.ts`, `worn-sheets.ts` (`WornRef.slot`), `ui/roomlayout/wardrobe-sheets.ts` (`SheetEntry`), `ui/characters/wardrobe-upload.ts`, `useItemUpload.openCreate`, `ItemList.onUpload`.
- `src/ui/characters/characters-state.ts:270-283`: the `lookWithItem` switch is no longer exhaustive and stops compiling.
- `canPreviewItem` (`:254`) returns true for a pet, so Preview would show the plain sample with nothing added.
- `src/ui/copy/characters.ts:48,65`: two `satisfies Record<WardrobeSlot,string>` maps need pet entries.
- `ItemList.tsx:245-255`: the Upload button is shown for every slot.
- Already safe: `PixelLookPicker` / `pixel-look-state` use explicit slot lists (`pixel-look-state.ts:65,110-141`), so pets will not appear in the member picker. That matches "picker out of scope".

**F4: the seed lists and tests.**
- `SEED_WARDROBE_ITEMS` is generated from `BUNDLED_ITEMS` and has no price.
- Adding pets to `BUNDLED_ITEMS` would break `scripts/sprites/wardrobe.test.ts:118` ("generator ids equal the BUNDLED_ITEMS ids per slot"). It would also make `contact-sheet.mjs:237` and the `BUNDLED_ITEMS.flatMap(itemKeys)` checks treat pets as clothing.
- These tests assume the 7 clothing items are the whole seed and will fail once the seed adds pets:
  - `scripts/schema-check.mjs` section 26 (`itemsOk`: `it.length === 7`, lines 2588-2614; also 2637 and 2643)
  - `src/server/wardrobe/wardrobe.db.test.ts:68-88`

**F5: "not valid, then validate" in one file does nothing.**
- The migrator runs each file in one transaction. The `drop constraint` takes ACCESS EXCLUSIVE and holds it until commit, so a later `validate` gains nothing.
- The repo has two patterns:
  - Plain drop and add of the same name for small tables (SIM-191 / SIM-194 widenings, `db/migrations/README.md:331-346`).
  - A two-file split (`20261211150100_chat_images_validate.sql`, `20261214090100_…_validate.sql`).
- `wardrobe_items` has about 7 rows per org, and widening a list cannot fail on existing rows.

**F6: the other constraints are fine for pets.**
- `slot_hair_mode_check` (headwear only), `recolour_check` (top/outfit only) and `price_check` (1-10000) all accept the pet rows.
- The partial unique index `(org_id, builtin_key)` makes `on conflict do nothing` idempotent.
- Keeping the name `wardrobe_items_slot_check` means `pg-error.ts` and its test need no change.

### Recommendations

**R1. Fix F1 inside this migration (AC 2 and 5).**
- **Option A (recommended):** drop and re-add `wardrobe_items_builtin_key_check` with the same name and the regex `^[a-z0-9]+([-_][a-z0-9]+)*$`.
  - Expand-only. Keys stay dot-free single segments, which is the property `itemKeyPrefix` / `itemKeys` rely on.
  - The existing "Bad_Key" test is still refused (uppercase).
  - Add a schema-check case and a db test case that `cat_orange` is accepted.
- **Option B:** store `cat-orange` and map it to the atlas key in code. This splits the key namespace and needs GAME-038 rework.
- **Option C:** rename the art ids to hyphens. This changes OQ-256 and the GAME-038 atlas.
- A is the most reversible and touches only the DB. Either way, Ming should see the choice in the plan because it amends a GAME-017 constraint.

**R2. Migration shape (one file, R2).**
1. `set local lock_timeout = '5s'`.
2. Plain drop and add of `wardrobe_items_slot_check` (+`'pet'`) and `wardrobe_items_builtin_key_check` (R1), same names. Follow the SIM-191 precedent, and record in `README.md` why there is no NOT VALID split (tiny table, widening only).
   - If the planner keeps the ticket's "not valid, then validate", use the two-file pattern. Then the seed and backfill must be in file 1 after the new constraints are added (a NOT VALID check still applies to new rows).
3. `alter table character_option_catalogs add column pets_seeded_at timestamptz null`.
4. `wardrobe_pets_seed(p_org)`:
   - It must start with `perform character_options_seed(p_org)`. Same marker-row trap as GAME-017: never insert the marker row here.
   - Then `update … set pets_seeded_at = now() where org_id = p_org and pets_seeded_at is null`. If a row was updated, insert the 4 pets (`slot 'pet'`, OQ-256 names and order, `sort` 0-3, `hair_mode` null, `recolourable` false, `price` 500, `hidden` false) with `on conflict do nothing`.
   - Nothing in it may raise, so it can never fail a member insert.
5. Wiring. The ticket says "via the members trigger function"; the planner should pick one of these:
   - **(a) Recommended:** `create or replace function wardrobe_items_seed` keeping its current body and adding `perform wardrobe_pets_seed(p_org)` after the `if found … end if`.
     - The members trigger, `lockOptionCatalog` (`src/server/character-options/edit.ts:58-63`) and the old image's write paths then all seed pets with no code change.
     - Only `seedIfMissing` needs `and k.pets_seeded_at is not null` added to its `not exists`.
     - Lock order is unchanged: the same catalog row is locked.
   - **(b)** `create or replace function members_seed_wardrobe_items()` to also perform the pets seed, and update both TS call sites. This leaves the old image's `lockOptionCatalog` without pet self-healing. That gap is acceptable because the backfill covers it.
6. Backfill after the function and trigger changes: `select wardrobe_pets_seed(o.org_id)` over the same union of org sources as GAME-017 (`20261204200000_wardrobe_items.sql:75-85`).
7. Header comment: say the previous image ignores the column, the function and pet rows (cite F2), and state rollback as forward-only (a later migration hides or ignores; never delete, since rows may be referenced by `wardrobe_unlocks`).

**R3. Types (AC 3).**
- In `src/lib/sprites/wardrobe.ts`, widen `WardrobeSlot` to include `"pet"` and keep `ItemSlot` as an alias (or remove it).
- Add `export type UploadSlot = Exclude<WardrobeSlot, "pet">`. In `src/lib/wardrobe/types.ts`, add `UPLOAD_SLOTS = ["top","outfit","headwear","face"]` next to `WARDROBE_SLOTS` (now 5 slots).
- Retype every F3 sheet/template/upload path to `UploadSlot`.
- Create validator: refuse slots not in `UPLOAD_SLOTS` with 422 `invalid_option`.
- `isWardrobeTemplateSize` iterates `UPLOAD_SLOTS`.
- Add `case "pet": return base` to `lookWithItem`, and make `canPreviewItem` return false for pets.

**R4. Seed constants.**
- Add a separate `BUNDLED_PETS` (or `SEED_PET_ITEMS`) built from `PET_IDS` with names and `price: 500`. Leave `BUNDLED_ITEMS` and `SEED_WARDROBE_ITEMS` as clothing only.
- Add a parity db test: pet rows equal the constant, and the keys equal `PET_IDS`.
- Change `schema-check.mjs` section 26 and `wardrobe.db.test.ts:68-88` to compare clothing with `slot <> 'pet'`, and add a section 26b for pets:
  - every pre-existing org, a previous-image member insert, a bare org
  - idempotence: a renamed, hidden or repriced pet survives a second seed
  - `pets_seeded_at` is a nullable timestamptz
  - the old-image insert path is covered

**R5. UI (AC 4).**
- Pet group: render it from `WARDROBE_SLOTS`, but `ItemList` hides Upload when `slot === "pet"` (or takes a `canUpload` prop).
- Preview: disabled, with pet-specific copy instead of `noPreview` (see Q2).
- Add pet labels in `src/ui/copy/characters.ts` (D36).
- Rename, reorder, hide and price already work, because `validateWardrobeOrder` accepts `pet` once `WARDROBE_SLOTS` widens and PATCH does not check the slot.
- Optional hardening: `pixel-look-api.ts:83` and the Characters loader should require only `UPLOAD_SLOTS` and default `pet` to `[]`. Then a new-bundle tab still works against a rolled-back 0.4.8 server.

**R6. db tests for R6 (AC 3).**
- Org B cannot PATCH, reorder (ids from org A, expect 422 `invalid_order`) or unlock org A's pet (404).
- `listWardrobeItems(A)` never contains B's pets.
- Upload with `slot=pet` gets 422.
- Old-image tolerance: optionally, a unit test that the current `listWardrobeItems` filter drops an unknown slot (it exists from GAME-036; keep it).

### Risks

- **F1 not fixed:** the migration aborts in production on its first insert. It is atomic, so no partial state, but the release fails.
- **Deploy order:** the new image's `seedIfMissing` reads `pets_seeded_at`. If the new image serves before the migration runs, it gets 42703, a 500 on Characters and the shop. Assumed: the release migrates first; confirm in the plan.
- **Buying a pet before equipping exists:** between GAME-037 and GAME-039 a pet can be bought via a hand-made `unlock` call. It is spent, owned and not equippable. Low risk and matches "owned forever", but should go in the release notes.
- **Look data loss on rollback** (GAME-036 security note): not triggered by GAME-037, which adds no `pet` look key. It becomes relevant at GAME-039; carry the note forward.
- **Lock time:** ACCESS EXCLUSIVE on `wardrobe_items` (drop/add checks) and on `character_option_catalogs` (add column), each under a 5 s `lock_timeout`. The tables are tiny; on a timeout the migrator re-runs.
- **Missed type update:** widening `WardrobeSlot` without the `UploadSlot` split would let `wardrobeTemplate("pet")` crash at runtime wherever `as` casts get past the type checker. `pnpm typecheck` catches most of these, but check the `as WardrobeSlot` casts in `validate/wardrobe-upload.ts:48`.

### Open questions

- **Q1 (for Ming, in the plan):** which F1 option, A, B or C? Recommendation: A, allow `_` in `wardrobe_items_builtin_key_check`.
- **Q2:** OQ-255 lists "the Characters page" as a place pets show. Is a pet preview on Characters part of GAME-037, or GAME-039? Default: GAME-039. In GAME-037 the Preview button is disabled with a note.
- **Q3:** wiring R2.5 (a) (chain inside `wardrobe_items_seed`) or (b) (members trigger only, as the ticket says)? Recommendation: (a).
- **Q4:** one file with plain drop and add (precedent SIM-191/194), or two files with NOT VALID and VALIDATE (the ticket's wording)? Recommendation: one file, with the reason recorded in `db/migrations/README.md`.
