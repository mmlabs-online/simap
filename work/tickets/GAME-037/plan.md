Status: READY

# Plan — GAME-037: Pet slot: widen the wardrobe slot check and seed 4 starter pets

## Decisions for Ming
Ming approves this plan (gate: plan-approval, High path `db/migrations`). These items change the spec, the ticket or an
earlier constraint. Each has a recommended default; the plan uses the default unless Ming says otherwise.

| # | Decision | Recommended default | Why |
|---|---|---|---|
| DM-1 | **Allow `_` in `wardrobe_items_builtin_key_check`.** The GAME-017 regex is `^[a-z0-9]+(-[a-z0-9]+)*$` (hyphens only), but OQ-256 and the GAME-038 atlas use `cat_orange` / `cat_black`. Without a change the pet insert fails with 23514 and the whole migration aborts. | **A:** widen to `^[a-z0-9]+([-_][a-z0-9]+)*$` (same constraint name, plain drop and add). Keys stay lowercase and dot-free (one key segment). `Bad_Key` is still refused. | DB-only and expand-only. The alternatives are B (store `cat-orange` and map to `cat_orange` in code, which splits the key namespace) and C (rename the art ids, which reworks GAME-038 and OQ-256). |
| DM-2 | **One migration file with a plain drop and add of the slot check**, not "`not valid`, then validate" as the ticket says. | One file, plain drop and add, as in SIM-188, SIM-191 and SIM-194. The reason goes in `db/migrations/README.md`. | The migrator runs each file in one transaction. The drop already holds ACCESS EXCLUSIVE until commit, so a VALIDATE in the same file gains nothing. The table has about 7 rows per org, and widening a list cannot fail on existing rows. |
| DM-3 | **Characters page: the Pet group has no preview yet.** Spec VIS-08 *Picker and shop* says the Characters page lists pets "with a preview (no recolour)", and the ticket does not mention a preview. | GAME-037 shows the Pet group (rename, reorder, hide/show, price, no Upload). Preview is disabled with the existing "No preview for this item yet." The pet-beside-character preview moves to GAME-039, which builds that preview for the picker. | Drawing a pet beside the sample character is the GAME-039 preview work. Doing it twice is waste. |
| DM-4 | **Pets are visible and buyable before they can be equipped.** Between this release and GAME-039, a member could spend 500 cookies on a pet through a hand-made `POST /api/wardrobe-items/<id>/unlock` call. The pet is then owned but cannot be worn yet. The UI offers no such action: the member picker lists explicit slots only. | Accept, as the spec says (seeded "visible", "owned forever"), and put one line in the release notes. | The alternative, seeding the pets hidden until GAME-039, contradicts VIS-08 *Starter set* ("visible"). It would also need an Admin action per org or another migration. |
| DM-5 | **Wiring.** The ticket says new orgs get pets "via the members trigger function". The plan instead chains the pet seed inside `wardrobe_items_seed` (`create or replace`, same clothing body plus `perform wardrobe_pets_seed`). The members trigger function itself is untouched. | Chain inside `wardrobe_items_seed`. | Every existing seeding path then also seeds pets, with no code change: the members trigger, `lockOptionCatalog` and the old v0.4.8 image's write paths. The effect is the same as the ticket's: new orgs get pets via the members trigger. |
| DM-6 | **Names, keys and order are the OQ-256 defaults:** "Orange cat" `cat_orange`, "Black cat" `cat_black`, "Shiba" `shiba`, "Corgi" `corgi`, in that order, visible, 500 cookies each. | Use the defaults. Admins can rename them per org. | OQ-256 is still a PM default. Ming has not answered it otherwise. |

## Scope summary
- Spec VIS-08 *A pet is one wardrobe item* (`docs/spec-v1.md:2531`): "A new optional wardrobe slot `pet` (VIS-06). Each pet is one fixed item … A pet is never recolourable".
- Spec VIS-08 *Starter set* (`docs/spec-v1.md:2539-2546`): "An expand-only migration (R2) widens the wardrobe slot list with `pet` and seeds, per org, 4 bundled pets (names: OQ-256; default Orange cat, Black cat, Shiba, Corgi), visible, each priced 500 cookies (D208). Existing orgs and new orgs get the same set (as the VIS-06 seed). The Admin renames, reorders, hides, shows, reprices or clears the price (empty = free) like any item (PTS-09). Two releases (R2) … Pets are seeded org data (R6); they are hidden, never deleted."
- Spec VIS-08 *Not uploadable in phase 1* (`docs/spec-v1.md:2583`): "The VIS-07 upload refuses slot `pet` (422, as any slot without a template)."
- Spec VIS-06 *Items* (`docs/spec-v1.md:2481-2482`): slots include "pet (one fixed, never recolourable pet that follows the character)".
- OQ-256 (`docs/spec-v1.md:4478-4479`): "Orange cat" (`pet.cat_orange`), "Black cat" (`pet.cat_black`), "Shiba" (`pet.shiba`), "Corgi" (`pet.corgi`), in that order, visible, 500 cookies each.
- D208 (3): "Seeded starter pets priced 500 cookies each by default; the Admin changes or clears the price … 4 starter pets seeded per org by an expand-only migration (R2), org-scoped (R6)".
- M-G7 is done: ticket Notes record release v0.4.8 (image tag 0.4.8, workflow green 2026-12-16T15:44Z) with GAME-036 (#487). `work/ming-todo.md:245` is ticked.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Runs only after Ming confirms the GAME-036 release is live (M-G7, date and image tag in Handoff). | `ticket.md` Notes hold the v0.4.8 confirmation. The implementer copies the date and image tag (0.4.8, 2026-12-16T15:44Z) into the Handoff line of this run. |
| 2 | Every org (existing and new) has exactly the 4 starter pets once, priced 500, non-recolourable. | `pnpm schema:check` section 46, which covers pre-existing orgs (union and stage 7), a previous-image member insert, a bare org, idempotence and marker reset. Also `pnpm test:db src/server/wardrobe/pets.db.test.ts`, which covers the seed parity with `SEED_PET_ITEMS`, the new-org trigger, idempotence, the backfill simulation and the pet marker reset. |
| 3 | Another org's pet rows are never visible or editable (R6). | `pets.db.test.ts › R6: …`. Org B's list excludes A's pets. B's PATCH of A's pet gets 404 `not_found`. B's reorder with A's pet ids gets 422 `invalid_order`. B's unlock of A's pet gets 404. |
| 4 | Upload with slot `pet` is refused with 422; Admin can rename, reorder, hide and price pets on the Characters page. | Unit: `wardrobe-upload.test.ts › refuses slot pet with 422 invalid_option` and `wardrobe-sheet-routes.test.ts` (POST `slot=pet` gives 422 `invalid_option` before the pool). DB: `pets.db.test.ts › Admin renames, reorders, hides and prices a pet` and `› sheet replace on a pet is 422 not_allowed`. UI: `CharactersView.test.tsx › Pet group lists pets with Price/Rename/Hide/Move and no Upload button`. |
| 5 | Migration is forward-only and the previous image keeps working (R2). | Migration header and README entry. `pnpm migrate:smoke`. `schema:check` stage 7: rows written by the previous image before the migration are unchanged after it, and a previous-image member insert after it succeeds and seeds. `wardrobe.test.ts › skips rows with an unknown slot` (GAME-036 tolerance, now with `hat`) stays green. |

## Ming verification after merge
- Before the release, take the pre-release DB backup (ticket *Technical notes*). The orchestrator adds this to `work/ming-todo.md`.
- After the release, open Configurations → Characters → Items in a real org. A **Pets** group shows Orange cat, Black cat, Shiba and Corgi at 500 cookies each, with no Upload button. Rename, move, hide and price one pet, then reload.
- Release notes: pets exist but cannot be equipped until GAME-039 (DM-4).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261216120000_wardrobe_pets.sql` | **New.** Widens the slot check and the builtin-key check, adds `pets_seeded_at`, creates `wardrobe_pets_seed`, `create or replace wardrobe_items_seed` (+ pets), and backfills. See *Data model*. | Scope, AC 2, AC 5 | **High** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | New entry "Wardrobe pets (GAME-037 …)": the columns, function and checks, why there is no NOT VALID split (DM-2), the widened key regex (DM-1), what the previous image does, and a rollback note. | Ticket scope, R2 | **High** (`db/migrations/**`) |
| `scripts/schema-check.mjs` | Stage 7 before `PETS_VERSION = "20261216120000"`. Section 26 compares clothing only (`slot <> 'pet'`, lines 2593-2596 and 2654). New section 46. See *Tests*. | AC 2, AC 5 | no |
| `src/lib/sprites/wardrobe.ts` | `WardrobeSlot` gains `"pet"`. New `export type UploadSlot = Exclude<WardrobeSlot, "pet">`. `BundledItem.slot: UploadSlot`. Remove `ItemSlot`; `itemKeyPrefix` / `itemKeys` take `WardrobeSlot`. No runtime import (file comment at line 112). | Scope (`WardrobeSlot`) | no |
| `src/lib/wardrobe/types.ts` | `WARDROBE_SLOTS` gains `"pet"` (last). New `UPLOAD_SLOTS = ["top","outfit","headwear","face"] as const satisfies readonly UploadSlot[]` and `isUploadSlot(s): s is UploadSlot`. Re-export `UploadSlot`. | Scope (`WARDROBE_SLOTS`, `UploadSlot`) | no |
| `src/lib/wardrobe/seed.ts` | New `PET_NAMES` (OQ-256), `PET_SEED_PRICE = 500` and `SEED_PET_ITEMS` (from `PET_IDS`: slot `pet`, hairMode null, recolourable false, sort 0..3, price 500). `SEED_WARDROBE_ITEMS` is unchanged. | Scope (parity test) | no |
| `src/lib/wardrobe/seed.test.ts` | Parity of `SEED_PET_ITEMS` with `PET_IDS` and every DB check. The key regex assertion becomes the widened one. | R5 | no |
| `src/lib/validate/wardrobe-upload.ts` | Create validator checks `UPLOAD_SLOTS` (`pet` gives 422 `invalid_option`, before the licence check). `value.slot: UploadSlot`. `isWardrobeTemplateSize` iterates `UPLOAD_SLOTS`. | AC 4 | no |
| `src/lib/validate/wardrobe-upload.test.ts` | Test: `slot=pet` gives 422 `invalid_option`, also when the licence is missing. | AC 4 | no |
| `src/lib/sprites/wardrobe-template.ts` | `ROWS: Record<UploadSlot,…>`. `wardrobeTemplate(slot: UploadSlot)`. | Type split | no |
| `src/lib/sprites/wardrobe-sheet-frames.ts`, `src/lib/validate/wardrobe-sheet.ts`, `src/lib/sprites/worn-sheets.ts` | `WardrobeSlot` becomes `UploadSlot` in their slot params and types (`WornRef.slot`). | Type split | no |
| `src/server/wardrobe/sheet.ts` | `checkSheetBytes(slot: UploadSlot)`, `countSlot(…, UploadSlot)`. In `replaceWardrobeSheet`, after the builtin check (line 231) add `if (!isUploadSlot(cur.slot)) return 422 not_allowed` (unreachable in phase 1; type narrowing). | Type split, AC 4 | no |
| `src/server/character-options/character-options.ts` | `seedIfMissing` (lines 72-82): `not exists (… k.wardrobe_seeded_at is not null and k.pets_seeded_at is not null)`. | Scope | no |
| `src/server/wardrobe/wardrobe.test.ts` | The unknown slot in the GAME-036 tolerance test becomes `"hat"` (pet is now known). Add a test that a `pet` row lands in `items.pet`. | R5 | no |
| `src/server/wardrobe/wardrobe.db.test.ts` | The 7-item counts (lines 98, 109, 122, 134, 148-150, 163) count clothing (`slot <> 'pet'`) or 11 rows. The constraint test adds `slot 'pet'` accepted, `cat_orange` accepted, and `_x` / `a__b` refused. | Existing tests break | no |
| `src/server/character-options/character-options-edit.db.test.ts` | Line 306-309: count clothing (`slot <> 'pet'`) = 7 and pets = 4. | Existing test breaks | no |
| `src/server/wardrobe/pets.db.test.ts` | **New.** Seed, R6, edit, upload and replace tests (see *Tests*). | AC 2, 3, 4 | no |
| `src/app/api/wardrobe-items/wardrobe-sheet-routes.test.ts` | Line ~104 table: `slot=pet&name=x&licence=confirmed` gives 422 `invalid_option`, pool untouched. | AC 4 | no |
| `src/ui/characters/ItemList.tsx` | `onUpload: (slot: UploadSlot) => void`. Render the Upload button and cap note only when `isUploadSlot(slot)`. | AC 4 | no |
| `src/ui/characters/characters-state.ts` | `canPreviewItem` returns false for `slot === "pet"` (DM-3). `lookWithItem` adds `case "pet": return base;` (exhaustive switch). | Type widening, DM-3 | no |
| `src/ui/copy/characters.ts` | `items.slots.pet: "Pets"`. `upload.slotOne` becomes `satisfies Record<UploadSlot, string>` (D36). | AC 4 | no |
| `src/ui/characters/useItemUpload.ts`, `src/ui/characters/wardrobe-upload.ts`, `src/ui/characters/ItemUploadDialog.tsx`, `src/ui/characters/item-sheet-state.ts` | Upload and sheet paths take `UploadSlot`. `sheetTarget` returns null when `!isUploadSlot(item.slot)`. | Type split | no |
| `src/ui/roomlayout/wardrobe-sheets.ts`, `src/ui/roomlayout/frame-source.ts` | `SheetEntry.slot` and `sheetLayer` item slot become `UploadSlot`. | Type split | no |
| `src/ui/portal/pixel-look-api.ts` | `loadItems` (line 83) requires arrays for `UPLOAD_SLOTS` only, so a new tab against a v0.4.8 server (no `pet` key) still loads. Callers already use `?? []`. | Rollout and rollback safety (R2) | no |
| `src/ui/portal/pixel-look-api.test.ts` | Test: a body without `pet` loads. | R5 | no |
| `src/ui/characters/test-wardrobe.ts` | `NAMES.pet`. `wardrobeItems()` default `pet: []`. | Type widening | no |
| `src/ui/characters/CharactersView.test.tsx` | Pet group test (see *Tests*). | AC 4 | no |
| `src/test/wardrobe-sheet-fixtures.ts`, `src/lib/validate/wardrobe-sheet.test.ts`, `src/ui/characters/wardrobe-upload.test.ts`, `src/server/wardrobe/sheet.db.test.ts` | Test helpers typed `WardrobeSlot` become `UploadSlot`. | Typecheck | no |

The implementer may also retype any further `WardrobeSlot` site that `pnpm typecheck` flags in the sheet, template or upload paths to `UploadSlot`, and record it in `impl-log.md`. Logic changes outside this list are follow-ups (R4).

**Not changed, on purpose:**
- `src/server/character-options/pg-error.ts`: the constraint names are kept, and its test already pins `wardrobe_items_slot_check` as not a domain refusal. Upload validation keeps the slot check unreachable.
- `src/server/character-options/edit.ts`: `lockOptionCatalog` already calls `wardrobe_items_seed`, which now seeds pets.
- `look-options.ts`: pet rows pass through, and `refs.ts` `rowOf` matches by explicit slot. GAME-039 needs pets in `LookOptions` anyway.
- `unlock.ts`: no slot assumption.
- The route handlers.
- `BUNDLED_ITEMS`, which drives the clothing atlas and art tests.

## Data model / migration
File `db/migrations/20261216120000_wardrobe_pets.sql` (one transaction, the migrator's default):

```sql
-- GAME-037 (VIS-08, D208, OQ-256): wardrobe slot `pet` and the 4 starter pets per org. Expand-only: two widened
-- checks (same names), one nullable column, one new function, `create or replace` of wardrobe_items_seed (same
-- clothing body + the pet seed) and a backfill. The previous image (v0.4.8, GAME-036) skips `pet` rows in its list,
-- never reads the column, and its member inserts and option writes call wardrobe_items_seed, so they seed pets too.
-- Plain drop and add, no NOT VALID split: one transaction holds ACCESS EXCLUSIVE anyway; the table is tiny and both
-- checks only widen. Rollback: forward-only; a later migration may hide pets or restore the GAME-017 seed body; pet rows
-- are never deleted (wardrobe_unlocks may reference them) and the checks stay wide while pet rows exist.
set local lock_timeout = '5s';

alter table wardrobe_items drop constraint wardrobe_items_slot_check;
alter table wardrobe_items add constraint wardrobe_items_slot_check
  check (slot in ('top', 'outfit', 'headwear', 'face', 'pet'));
alter table wardrobe_items drop constraint wardrobe_items_builtin_key_check;
alter table wardrobe_items add constraint wardrobe_items_builtin_key_check
  check (builtin_key is null or builtin_key ~ '^[a-z0-9]+([-_][a-z0-9]+)*$');

alter table character_option_catalogs add column pets_seeded_at timestamptz null;

-- Seed-once per org; never inserts the marker row (character_options_seed owns it). Nothing raises.
create function wardrobe_pets_seed(p_org uuid) returns void language plpgsql as $$
begin
  perform character_options_seed(p_org);
  update character_option_catalogs set pets_seeded_at = now()
   where org_id = p_org and pets_seeded_at is null;
  if found then
    insert into wardrobe_items (org_id, slot, builtin_key, name, hair_mode, recolourable, price, sort) values
      (p_org, 'pet', 'cat_orange', 'Orange cat', null, false, 500, 0),
      (p_org, 'pet', 'cat_black',  'Black cat',  null, false, 500, 1),
      (p_org, 'pet', 'shiba',      'Shiba',      null, false, 500, 2),
      (p_org, 'pet', 'corgi',      'Corgi',      null, false, 500, 3)
    on conflict do nothing;
  end if;
end
$$;

-- Same body as 20261204200000 (7 clothing rows, byte for byte) + the pet seed after `end if`.
create or replace function wardrobe_items_seed(p_org uuid) returns void language plpgsql as $$
begin
  perform character_options_seed(p_org);
  update character_option_catalogs set wardrobe_seeded_at = now()
   where org_id = p_org and wardrobe_seeded_at is null;
  if found then
    insert into wardrobe_items … (the 7 GAME-017 rows, unchanged) … on conflict do nothing;
  end if;
  perform wardrobe_pets_seed(p_org);
end
$$;

-- Backfill: same org union as GAME-017 (20261204200000_wardrobe_items.sql:75-85).
select wardrobe_items_seed(o.org_id) from ( …same union… ) o;
```

- `hidden` defaults to false (visible), `image_version` to 0, and `hair_mode` is null. All existing checks pass: `slot_hair_mode_check` (pet is not headwear, hair_mode null), `recolour_check` (false), `source_check` (builtin_key only) and `price_check` (500 is within 1..10000).
- `on conflict do nothing` hits the partial unique index `wardrobe_items_org_builtin_key`, so a marker reset never duplicates a pet.
- Lock order is unchanged. The same `character_option_catalogs` row is locked first (by `character_options_seed`, then the `wardrobe_seeded_at` update), and the `pets_seeded_at` update touches the same row.
- Downgrade: none (forward-only, R2). See the header.
- Deploy order: the migration runs before the new image serves, because `seedIfMissing` reads `pets_seeded_at` (see Assumptions).

## API contract
No new endpoint and no new response shape.

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/wardrobe-items` | — | `{ items: { top, outfit, headwear, face, pet } }` (adds the `pet` key) | 200, 503 | user |
| POST | `/api/wardrobe-items?slot=pet&…` | PNG | — | **422 `invalid_option`** (new case, before licence, body and pool) | admin |
| PATCH | `/api/wardrobe-items/[id]` | `{name?, hidden?, price?}` | DTO | unchanged; works for pets | admin |
| PUT | `/api/wardrobe-items/order` | `{slot:"pet", ids}` | items | unchanged; `pet` is now a valid slot | admin |
| PUT | `/api/wardrobe-items/[id]/sheet` | PNG | — | 422 `not_allowed` for a pet (builtin), unchanged | admin |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/wardrobe/seed.test.ts › SEED_PET_ITEMS equals PET_IDS in order with OQ-256 names, sort 0..3, price 500, hairMode null, not recolourable` | parity source |
| `src/lib/wardrobe/seed.test.ts › SEED_PET_ITEMS satisfies every DB check (key regex ^[a-z0-9]+([-_][a-z0-9]+)*$, name 1-40, price 1-10000, unique keys incl. clothing)` | DM-1, checks |
| `src/lib/validate/wardrobe-upload.test.ts › refuses slot pet with 422 invalid_option (also without licence)`; `› isWardrobeTemplateSize unchanged` | AC 4 |
| `src/app/api/wardrobe-items/wardrobe-sheet-routes.test.ts › refusals are decided before getPool` (+ `slot=pet` row) | AC 4, R7 |
| `src/server/wardrobe/wardrobe.test.ts › skips rows with an unknown slot (hat)`; `› a pet row is listed under items.pet` | R2 tolerance |
| `src/ui/characters/characters-state.test.ts › canPreviewItem is false for a pet; lookWithItem(pet) returns the base look` | DM-3 |
| `src/ui/characters/CharactersView.test.tsx › Pet group lists pets with Price, Rename, Hide, Move, the price pill and no Upload button; other slots keep Upload` | AC 4 |
| `src/ui/portal/pixel-look-api.test.ts › loadItems accepts a body without pet` | rollout |
| `src/server/wardrobe/pets.db.test.ts › a new org's first member seeds 4 pets equal to SEED_PET_ITEMS (price 500, not recolourable, visible) and pets_seeded_at` | AC 2 |
| `pets.db.test.ts › a previous-image member insert (old columns only) seeds 7 clothing items and 4 pets` | AC 2, AC 5 |
| `pets.db.test.ts › pre-migration org: delete pets and set pets_seeded_at null, then wardrobe_items_seed adds exactly 4 pets; clothing rows (incl. an edited one) unchanged` | backfill path |
| `pets.db.test.ts › idempotent: wardrobe_items_seed, wardrobe_pets_seed and character_options_seed twice keep 4 pets; a renamed, hidden, repriced or price-cleared pet keeps its edits` | AC 2 |
| `pets.db.test.ts › marker reset with pets present: pets_seeded_at null, then seed gives still 4 rows (on conflict)` | AC 2 |
| `pets.db.test.ts › wardrobe_pets_seed alone on a bare org, then wardrobe_items_seed gives 7 + 4, colours 23` | function order |
| `pets.db.test.ts › seed race: two concurrent listWardrobeItems on a fresh org give 4 pets` | concurrency |
| `pets.db.test.ts › seedIfMissing seeds pets when wardrobe_seeded_at is set but pets_seeded_at is null` | server change |
| `pets.db.test.ts › Admin renames, reorders (slot pet), hides and prices / clears the price of a pet; audit rows written` | AC 4 |
| `pets.db.test.ts › R6: org B's list has none of A's pets; B PATCH of A's pet gives 404; B reorder with A's pet ids gives 422 invalid_order; B unlock of A's pet gives 404; A's rows unchanged` | AC 3 |
| `pets.db.test.ts › a member unlocks a pet (points on): one purchase row of -500 and one unlock` | DM-4 pinned |
| `pets.db.test.ts › replaceWardrobeSheet on a pet gives 422 not_allowed, no Drive call` | AC 4 |
| `src/server/wardrobe/wardrobe.db.test.ts › constraints …` (+ pet slot accepted, `cat_orange` accepted, `_x` / `a__b` / `a_` refused with `wardrobe_items_builtin_key_check`, `hat` still refused) | DM-1 |
| `scripts/schema-check.mjs` **stage 7** (files `< 20261216120000`): create `petOldOrg` by member insert. Hide and rename `casual` and price `glasses` at 7. Snapshot its clothing rows. | AC 5 |
| `schema-check.mjs` **46**: every org in the union plus `petOldOrg` and `stage2Org` has `pets_seeded_at` and exactly the 4 seed pets (key, name, sort, price 500, recolourable false, hair_mode null, hidden false); `petOldOrg` clothing equals the snapshot; a previous-image member insert gives 7 + 4; a bare org via `wardrobe_items_seed` gives 7 + 4; an edited pet survives a re-seed; a marker reset gives still 4; constraint refusals and acceptances as above; both checks `convalidated`; `pets_seeded_at` is a nullable timestamptz; `wardrobe_pets_seed` exists. Section 26 counts clothing only. | AC 2, AC 5 |

Commands: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm migrate:smoke`, `pnpm schema:check` and `pnpm test:db` (local Postgres, `docker compose -f compose.dev.yml up -d`).

## Approach
1. Migration (above). Copy the 7 clothing rows from `20261204200000_wardrobe_items.sql:51-59` exactly. Section 26 of the schema check verifies them.
2. Lib types: `WardrobeSlot` + `pet`, `UploadSlot`, `UPLOAD_SLOTS`, `isUploadSlot`, and `ItemSlot` removed. Run `pnpm typecheck` and retype the template, sheet and upload sites to `UploadSlot`. Add `case "pet"` to `lookWithItem`.
3. `seed.ts` `SEED_PET_ITEMS` and its unit tests.
4. Upload validator on `UPLOAD_SLOTS`, `isWardrobeTemplateSize`, the narrowing in `sheet.ts`, and the route test row.
5. `seedIfMissing` condition.
6. UI: copy, ItemList Upload gate, `canPreviewItem`, test helpers, the CharactersView test, and the `pixel-look-api` tolerance.
7. DB tests: update the count-based tests and add `pets.db.test.ts`.
8. Schema-check stage 7 and section 46. README entry.

Rules:
- R1: lib stays pure; UI imports lib only; the server change is in `src/server/**`.
- R2: expand-only and forward-only, the previous image is safe (see header), never edit an applied migration (the GAME-017 file is untouched; its function is replaced in the new file).
- R6: every query stays `orgQuery`-scoped; the seed functions take the org from the trigger row or the token scope; R6 db tests.
- R7: the pet upload refusal is a 422 from the validator after `withAuth` and before any side effect.
- R3: no config.
- R5: tests listed above.
- D36: copy in `src/ui/copy/characters.ts`.

## Specialist input used
- database-optimizer: adopted the migration shape (`lock_timeout`, a marker column, seed that never raises, backfill over the same union), `SEED_PET_ITEMS` separate from `BUNDLED_ITEMS`, `UploadSlot`, upload 422, and the count fixes in schema-check and db tests. Rejected "not valid then validate in one file" (no effect in one transaction; DM-2). Rejected wiring via `members_seed_wardrobe_items` only, in favour of the architect's (a) (DM-5). Rejected filtering pets out of `look-options` (`rowOf` already ignores them, and GAME-039 needs them).
- software-architect: adopted F1/R1 Option A (DM-1), R2 one-file shape and wiring (a) (DM-5), R3 types incl. `lookWithItem` / `canPreviewItem`, R4 seed constants and the schema-check split, R5 UI incl. the `pixel-look-api` hardening, and the R6 tests incl. pet unlock and cross-org 404. Q2 default (preview later) is DM-3.
- Both: the pg-error change is not needed (names kept), recorded under "Not changed".

## Assumptions
- The release applies migrations before the new image serves traffic (as for every earlier expand migration). Otherwise `seedIfMissing` would hit 42703 on `pets_seeded_at`.
- The production image stays at or above v0.4.8 after this migration. A rollback below v0.4.8 (pre GAME-036) would break the wardrobe list on `pet` rows (consult risk; M-G7 confirmed).
- Test helper `addMember` / `newOrg` (`src/test/db/fixtures`) is used as in `wardrobe.db.test.ts`. `test:db` applies all migrations to the throwaway DB.
- Existing db tests that take "the first N items" (`unlock.db.test.ts:45-49`) still pick clothing, because `pet` is last in `WARDROBE_SLOTS`. Any other test that assumes no priced item in a fresh org is fixed in place and logged.
- Hotspots: no other open ticket (IN_PROGRESS, REVIEW, DONE) edits these files. SIM-219.2 and SIM-220.2 (PLANNING) are lottery UI. `scripts/schema-check.mjs` is a common hotspot for any later migration ticket, so expect a rebase there.
- Size: about 100 lines of migration and README, about 120 lines of lib, server and UI, and the rest tests and schema-check (about 350 lines). It is one cohesive DB change that cannot ship in halves, so no split.

## Blocking questions
None. DM-1 to DM-6 have defaults that Ming confirms with the plan approval.

## Split proposal
None.
