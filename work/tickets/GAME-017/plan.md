Status: READY

# Plan — GAME-017: Wardrobe items model and API

Track GAME (D142): branch `ticket/GAME-017` from `origin/feature/change-game-ui`, PR into `feature/change-game-ui`,
diff base `origin/feature/change-game-ui`. Gate: plan-approval (High path: `db/migrations/**`).

## Scope summary
- Spec VIS-06 (docs/spec-v1.md:1353-1355): "Any member reads the org's options (the map needs them); only an Admin
  changes them. Every change is audited (SYS-03) and refused for any org but the token's (R6)."
- VIS-06 Items (1361-1364): "Slots: top, outfit (top + pants), headwear (with its hair mode) and face (glasses and other
  face accessories). A starter set of bundled items … is seeded per org; Admin-uploaded items follow VIS-07. The Admin
  renames, reorders, hides or shows items. … Which member colour recolours an item: OQ-98."
- VIS-06 Seed (1365-1367): "An expand-only migration seeds, per org, … the bundled items (visibility: OQ-100)."
- VIS-06 Hidden (1368-1370): "Hidden, never deleted (as D107). Hiding removes an option or item from the member picker;
  members who already wear it keep it … maps keep drawing it. Hiding the last visible option of a colour list or of
  hair styles is refused (409 `last_option`)." (Items are not in that sentence: no `last_option` for items.)
- OQ-98 / D143 (1754-1757): "a recolourable top or outfit takes the member's shirt colour (and an outfit's pants part
  their pants colour); headwear and face items are not recolourable in this feature (drawn as uploaded)."
- OQ-100 / D143 (1762): "every seeded option and bundled item starts visible".
- D137: "An uploaded item belongs to its org and is worn only there" (uploads themselves are GAME-022).
- D136: "Options are hidden, never deleted (as D107), so stored looks keep rendering."
- Ticket scope: expand-only migration (org items table: slot, builtin key or uploaded art, hair mode, recolourable flag,
  hidden, sort; starter set seeded, visible); read endpoint for members; Admin write endpoints; audit.
- Carried follow-up (GAME-014 review.md:103-104): "The GET route does not run the seed safety net. An org with no
  catalog would get empty lists until its first Admin write or member insert." Fixed here for both GETs.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Migration is forward-only; every org is seeded. | Review the new `db/migrations/20261204200000_wardrobe_items.sql`: only `create table`, `alter table … add column` (nullable), `create function`, `create trigger`, backfill `select`; no drop, no edit of an applied file (`git diff --stat origin/feature/change-game-ui -- db/migrations` shows one added file). `pnpm schema:check` stage 22 passes: every pre-existing org (orgs seeded by GAME-013 before this migration, i.e. marker present with `wardrobe_seeded_at` null at migrate time) has the 7 items; a previous-image member insert seeds a new org. DB tests `wardrobe.db.test.ts › seeds a new org…`, `… an org seeded before this migration…`, `… an org with no marker…`. |
| 2 | Non-Admin writes refused by the auth wrapper; domain refusals 409/422. | Route test `wardrobe-items-routes.test.ts › every write as simap:user and simap:manager -> 403 forbidden; nothing called` and `no token -> 401; deactivated -> 403; nothing called`; `routes-guarded.test.ts` passes (auto-discovers the new routes). Handlers return only 400/404/422/503 (grep `apiError(` in `src/app/api/wardrobe-items/**`). Domain refusals: 404 `not_found`, 422 `invalid_option` / `invalid_order`; malformed bodies 400 `invalid_request` as in GAME-014 (A2). No 409 exists in this ticket (no name uniqueness, no `last_option` for items, see A3/A4). |
| 3 | Another org's items are never visible. | DB test `wardrobe-edit.db.test.ts › org isolation…` (B's item ids: PATCH 404, reorder 422, B unchanged, no audit, A's list holds no B id); `wardrobe.db.test.ts › org scope…`. Every SQL in `src/server/wardrobe/**` goes through `orgQuery` with `org_id = $1`. |
| 4 | `pnpm test:db` covers seed, hide and scope. | `pnpm test:db` green with the two new db test files (seed, re-seed, hide/show, rename, reorder, org isolation, constraints, seed race). |
| 5 | (Ticket test plan) Unit tests for validators. | `src/lib/validate/wardrobe.test.ts`, `src/lib/wardrobe/seed.test.ts` pass under `pnpm test`. |
| 6 | (Ticket test plan) Manual: API as Admin and User. | Local `pnpm dev` with a dev token: `GET /api/wardrobe-items` as User → 200 with 7 items; `PATCH` as User → 403; as Admin rename/hide/reorder → 200 and audit rows. If no Admin dev token is available, impl-log says so and AC 2/3 rest on route and DB tests (same fallback as GAME-014). |

## Ming verification after merge
None (`feature/change-game-ui` is not deployed; the High-path approval is the plan gate).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261204200000_wardrobe_items.sql` | New: `wardrobe_seeded_at` column on `character_option_catalogs`, `wardrobe_items` table, `wardrobe_items_seed(p_org)`, members trigger, backfill | Ticket scope (model + seed) | **Yes** |
| `src/lib/wardrobe/types.ts` | New: `WARDROBE_SLOTS`, `WARDROBE_LIMITS`, `WardrobeItemDto`, `WardrobeItemsDto`, `WardrobeOrderValue`; doc comment with the OQ-98 recolour rule | DTO and limits shared by server, validators, later UI | No |
| `src/lib/wardrobe/seed.ts` | New: `SEED_WARDROBE_ITEMS` derived from `BUNDLED_ITEMS` (`src/lib/sprites/wardrobe.ts:20-54`), sort per slot | Lib mirror of the SQL seed for the drift test | No |
| `src/lib/wardrobe/seed.test.ts` | New unit test | R5 | No |
| `src/lib/validate/character-options.ts` | Export the existing `patch` (l.49-64) as `validateOptionPatch` and `ids` (l.70-81) as `validateOrderIds`; no behaviour change | Reuse instead of copying | No |
| `src/lib/validate/wardrobe.ts` | New: `validateWardrobeItemPatch`, `validateWardrobeOrder` | Boundary validation | No |
| `src/lib/validate/wardrobe.test.ts` | New unit test | R5 | No |
| `src/server/character-options/edit.ts` | Export `inTx`, `Abort`, `refuse`, `sameSet`, `EditResult`, `EditRefusal`; safety-net SQL in `inTx` (l.64-68) calls `wardrobe_items_seed` instead of `character_options_seed` (it calls the latter first) | One lock path for all character data (lock-order decision, see Data model) | No |
| `src/server/character-options/character-options.ts` | Add `seedIfMissing(db, scope)`; `listCharacterOptions` (l.72-88) calls it first | GAME-014 follow-up: GET seed safety net | No |
| `src/server/character-options/pg-error.ts` | Add `wardrobe_items_name_check` to `CHECKS` (l.7-12) → 422 `invalid_option` | DB backstop mapped to a domain refusal, not a 500 | No |
| `src/server/character-options/pg-error.test.ts` | Add the wardrobe constraint case | R5 | No |
| `src/server/wardrobe/wardrobe.ts` | New: `ITEM_COLS`, `ItemRow`, `itemToDto`, `listWardrobeItems` (runs `seedIfMissing`), `listSlotItems` | Read path | No |
| `src/server/wardrobe/edit.ts` | New: `updateWardrobeItem`, `reorderWardrobeItems` (via the shared `inTx`) | Admin writes + audit | No |
| `src/server/wardrobe/wardrobe.db.test.ts` | New DB test: seed, re-seed, constraints, scope, seed race | AC 1, 3, 4 | No |
| `src/server/wardrobe/wardrobe-edit.db.test.ts` | New DB test: rename, hide/show, reorder, no-op, isolation, audit | AC 2, 3, 4 | No |
| `src/server/character-options/character-options-edit.db.test.ts` | Add one case: `listCharacterOptions` on an org with no marker returns the full seed (and seeds items) | Covers the GET safety net change | No |
| `src/app/api/wardrobe-items/route.ts` | New: GET, `tier:"user"` | Member read | No |
| `src/app/api/wardrobe-items/[id]/route.ts` | New: PATCH, `tier:"admin"` | Rename / hide / show | No |
| `src/app/api/wardrobe-items/order/route.ts` | New: PUT, `tier:"admin"` | Reorder per slot | No |
| `src/app/api/wardrobe-items/wardrobe-items-routes.test.ts` | New route test (copy of `character-options-routes.test.ts` structure) | R7 guard matrix, refusal mapping | No |
| `scripts/schema-check.mjs` | New stage 22 after stage 21 (insert before `// extras`, ~l.2053) | Scripted check of the real schema (precedent GAME-013) | No |
| `work/tickets/GAME-018/ticket.md` | Append a Technical note (lock order, item reference, hidden rule) + Handoff line | Contract handoff, as GAME-014 did | No |
| `work/tickets/GAME-022/ticket.md` | Append a Technical note (image columns + source check exist, `inTx`, per-slot cap) + Handoff line | Contract handoff | No |

No change to `src/lib/api/error.ts` or `src/ui/copy/api.ts`: every code used (`not_found`, `invalid_request`,
`invalid_option`, `invalid_order`, `unavailable`) already exists (error.ts:89-93, api.ts:99-103). If the implementer
adds any new code, it goes into both files in the same commit (the `satisfies Record<ApiErrorCode,string>` check fails
the typecheck otherwise).

## Data model / migration
File `db/migrations/20261204200000_wardrobe_items.sql`. Before naming it, run
`git ls-tree --name-only origin/feature/change-game-ui db/migrations/` and the same for `origin/main`; the timestamp must
be later than the newest on both (today the newest is `20261204180000_character_options.sql`). Record the check in
impl-log.

Header comment: GAME-017 (VIS-06, OQ-98, OQ-100, D137, D143); expand-only; previous image ignores the new table and
column and its member inserts fire the new trigger; one transaction (migrator). Rollback: forward-only; to undo, a later
migration drops the trigger, the two functions, the table and the column (nothing else references them).
First statement: `set local lock_timeout = '5s';`.

### Marker decision: a column on `character_option_catalogs`, not a separate table
The consults disagree (database-optimizer: new `wardrobe_item_catalogs`; api-platform-engineer: new column). Chosen:
**`alter table character_option_catalogs add column wardrobe_seeded_at timestamptz null;`** Reasons:
1. **One lock per org for all character data.** GAME-014's `inTx` (edit.ts:53-83) serialises every option write on
   `select … from character_option_catalogs where org_id = $1 for update`, and GAME-018 was told "lock order:
   `character_option_catalogs` row before option rows" (GAME-018 ticket.md:48-49). GAME-018's save validates colours,
   styles *and* items in one transaction; GAME-022's create needs a per-slot cap under a lock. With one marker row,
   every one of these takes the same single lock, so no lock-order rule between two markers can be broken later and
   no deadlock between "item write" and "look save" is possible. A second marker table would need every future path
   to lock both rows in a fixed order.
2. **Reuse, not copy.** `inTx` is reused unchanged in shape; only its safety-net call changes (below).
3. **Cost is small.** Adding a nullable column without default is a catalog-only change (brief ACCESS EXCLUSIVE on a
   tiny table, bounded by `lock_timeout`). The previous image only selects `org_id` from this table.
The trap both consults name (re-using `seeded_at` would seed nothing for existing orgs) is avoided: the wardrobe seed
is guarded by the new column, not by the marker row's existence. The second trap (the wardrobe seed inserting the
marker row itself would make `character_options_seed`'s `if found` false and starve the colour seed) is avoided by
calling `character_options_seed` first and never inserting the marker in the new function. Both are tested.

### Table `wardrobe_items`
| Column | Type | Null | Default | Note |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | pk `wardrobe_items_pkey` |
| `org_id` | uuid | no | — | R6 |
| `slot` | text | no | — | `wardrobe_items_slot_check`: `slot in ('top','outfit','headwear','face')` |
| `builtin_key` | text | yes | — | bundled slug (= `BundledItem.id`, art key segment); `wardrobe_items_builtin_key_check`: `builtin_key is null or builtin_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'` |
| `image_drive_file_id` | text | yes | — | uploaded sheet (GAME-022; same naming as `device_types.image_drive_file_id`, D64/D66) |
| `image_version` | integer | no | `0` | GAME-022 bumps on replace |
| `name` | text | no | — | `wardrobe_items_name_check`: `btrim(name) <> '' and char_length(name) <= 40` |
| `hair_mode` | text | yes | — | `wardrobe_items_hair_mode_check`: `hair_mode is null or hair_mode in ('full','trim','hidden')` (`HairMode`, character.ts:23) |
| `recolourable` | boolean | no | `false` | |
| `hidden` | boolean | no | `false` | |
| `sort` | integer | no | — | per slot |
| `created_at`, `updated_at` | timestamptz | no | `now()` | |

Further constraints:
- `wardrobe_items_org_id_key unique (org_id, id)` (composite FKs later; schema-check stage 2 rule).
- `wardrobe_items_source_check check (num_nonnulls(builtin_key, image_drive_file_id) = 1)` — exactly one of bundled
  or uploaded art (ticket: "builtin key or uploaded art").
- `wardrobe_items_slot_hair_mode_check check ((slot = 'headwear') = (hair_mode is not null))` — headwear always has
  its hair mode (VIS-06 "headwear (with its hair mode)"), no other slot has one.
- `wardrobe_items_recolour_check check (recolourable = false or slot in ('top','outfit'))` — OQ-98.
- `create unique index wardrobe_items_org_builtin_key on wardrobe_items (org_id, builtin_key) where builtin_key is not null;`
- No name-uniqueness index (A3). No `(org_id, slot, sort)` index: a handful of rows per org, and the colours table
  (same access pattern) has none.

### Seed, trigger, backfill
```sql
create function wardrobe_items_seed(p_org uuid) returns void language plpgsql as $$
begin
  -- The marker row belongs to character_options_seed; never insert it here (that would skip the colour seed).
  perform character_options_seed(p_org);
  update character_option_catalogs set wardrobe_seeded_at = now()
   where org_id = p_org and wardrobe_seeded_at is null;
  if found then
    insert into wardrobe_items (org_id, slot, builtin_key, name, hair_mode, recolourable, sort) values
      (p_org, 'outfit',   'uniform-red',    'Red uniform',    null,   false, 0),
      (p_org, 'outfit',   'uniform-orange', 'Orange uniform', null,   false, 1),
      (p_org, 'outfit',   'casual',         'Casual',         null,   true,  2),
      (p_org, 'headwear', 'peaked-cap',     'Peaked cap',     'trim', false, 0),
      (p_org, 'headwear', 'baseball-cap',   'Baseball cap',   'trim', false, 1),
      (p_org, 'face',     'glasses',        'Glasses',        null,   false, 0),
      (p_org, 'face',     'sunglasses',     'Sunglasses',     null,   false, 1)
    on conflict do nothing;
  end if;
end
$$;
```
Values are exactly `BUNDLED_ITEMS` (wardrobe.ts:20-54), sort 0.. within each slot in array order, all visible (OQ-100).
Seed-once: a second call finds `wardrobe_seeded_at` set and does nothing (never unhides, renames or resorts). Race: two
first-time callers serialise on the marker row (insert conflict wait, then the `update` re-checks the predicate after
the first commits), so only one inserts; the partial unique index plus `on conflict do nothing` is the backstop. Nothing
raises, so it cannot fail a member insert.

Trigger: `members_seed_wardrobe_items()` (`perform wardrobe_items_seed(new.org_id); return null;`) and
`create trigger members_seed_wardrobe_items_trg after insert on members for each row execute function
members_seed_wardrobe_items();`. It fires after `members_seed_character_options_trg` (name order); either order is
correct because the new function calls `character_options_seed` itself.

Backfill after the trigger exists: `select wardrobe_items_seed(o.org_id) from (<the GAME-013 union> union select org_id
from character_option_catalogs) o;` (GAME-013 union: members, rooms, seats, devices, groups, device_type_catalogs,
map_item_catalogs; the added `character_option_catalogs` covers orgs seeded only by GAME-014's safety net).

`members.pixel_look_v2` is not touched (look references are GAME-018).

### Lock order (for GAME-014, GAME-017, GAME-018, GAME-022)
Every character-data write transaction: (1) `wardrobe_items_seed` safety net, (2) `character_option_catalogs` row of
the token org `for update`, (3) the option / item / member rows. The `update … where wardrobe_seeded_at is null` in the
safety net matches no row once the org is seeded, so it does not wait on another transaction's `for update` (same
property the GAME-014 review checked for the `insert … on conflict do nothing`). The members trigger touches the marker
row only on an org's first seeding.

## API contract
DTO (`src/lib/wardrobe/types.ts`, camelCase, as GAME-014):
`WardrobeItemDto = { id: string; slot: "top"|"outfit"|"headwear"|"face"; builtinKey: string | null; name: string;
hairMode: "full"|"trim"|"hidden" | null; recolourable: boolean; hidden: boolean }`.
`WardrobeItemsDto = { items: Record<WardrobeSlot, WardrobeItemDto[]> }` (keyed by slot like `colours`; each list in
`sort, name, id` order; all four keys always present, `top` is empty today). No `org_id`, `source`, Drive id or image
version in the DTO (GAME-022 adds its art field additively). Recolour rule documented in the types file: a
`recolourable` top takes the member's shirt colour; a `recolourable` outfit takes shirt and, for its pants part, pants
colour (OQ-98); everything else is drawn as is. No colour is stored on an item.

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/wardrobe-items` | — | 200 `WardrobeItemsDto`, hidden items included and flagged; `Cache-Control: no-store`. Runs `seedIfMissing` first. | 200, 503 `unavailable`; 401/403 only from the wrapper | `withAuth(…, {tier:"user"})` (any member) |
| PATCH | `/api/wardrobe-items/[id]` | `{ name?: string, hidden?: boolean }`, at least one key, no other keys; body ≤ 1024 bytes | 200 `WardrobeItemDto`, no-store | 404 `not_found` (non-uuid before `getPool`; unknown or other org's id — same body); 400 `invalid_request` (malformed JSON, too big, wrong types, extra keys incl. `orgId`, empty object); 422 `invalid_option` (name blank or > 40 after `text()`); 503 | `tier:"admin"` |
| PUT | `/api/wardrobe-items/order` | `{ slot: WardrobeSlot, ids: uuid[] }` (1..100, unique); body ≤ 8192 bytes | 200 `{ items: WardrobeItemDto[] }` (that slot, new order), no-store | 400 `invalid_request` (shape); 422 `invalid_option` (unknown slot); 422 `invalid_order` (bad ids, or not exactly the slot's current id set); 503 | `tier:"admin"` |

No POST/DELETE (creation is GAME-022; items are never deleted, D136). `slot`, `builtinKey`, `hairMode`,
`recolourable` are immutable here. `order` is a static sibling of `[id]` (as `colours/order`); `[id]` 404s non-uuids.

Audit (inside the transaction, `writeAudit`, entity `wardrobe_item`):
- `wardrobe_item.update`, entityId = item id, meta `{ slot, builtinKey, fields, name?: {from,to}, hidden? }`.
- `wardrobe_item.reorder`, entityId null, meta `{ slot, count, order: ids }` (≤ 100 uuids, same as the colours reorder).
- No audit for a no-op PATCH (fields diffed against the locked row) or a no-op reorder (same order and sort 0..n-1).
No action registry exists outside the server (grep for `character_colour.update` outside `character-options` finds
nothing), so no copy change is needed.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/wardrobe/seed.test.ts` › SEED_WARDROBE_ITEMS equals BUNDLED_ITEMS (id→builtinKey, slot, name, recolourable, hairMode ?? null) with sort 0.. per slot | lib mirror |
| › hairMode set iff slot is headwear; recolourable only for top/outfit; names non-blank ≤ 40; keys match `^[a-z0-9]+(-[a-z0-9]+)*$` and are unique | seed satisfies every DB check |
| `src/lib/validate/wardrobe.test.ts` › patch: name trimmed/NFC via `text()`; blank or 41 chars → 422 `invalid_option`; non-string name, non-boolean hidden, `{}`, extra key (`orgId`, `slot`, `recolourable`), array, null → 400 | validator |
| › order: valid slot + ids → ok; unknown slot → 422 `invalid_option`; missing key / non-array ids / extra key → 400; empty, duplicate, non-uuid, 101 ids → 422 `invalid_order` | validator |
| `src/server/character-options/pg-error.test.ts` › 23514 on `wardrobe_items_name_check` → 422 `invalid_option`; other wardrobe constraint names → null | mapper |
| `src/server/wardrobe/wardrobe.db.test.ts` › seeds a new org on its first member: rows equal SEED_WARDROBE_ITEMS, all visible, `wardrobe_seeded_at` set | AC 1, SQL↔lib drift |
| › a member insert with only the old columns succeeds and seeds colours and items | previous image |
| › an org seeded before this migration (marker present, `wardrobe_seeded_at` reset to null, items deleted) is seeded by `wardrobe_items_seed`; colours stay 23 | the marker-reuse trap |
| › an org with no marker: `wardrobe_items_seed` seeds 23 colours, 7 styles and 7 items | the colour-starvation trap |
| › re-seeding is a no-op: a hidden, renamed, resorted item stays; `character_options_seed` never touches items | seed-once |
| › seed race: two concurrent `listWardrobeItems` on a fresh org (two pool clients) → 7 items, 23 colours | concurrency |
| › org scope: list returns only the org's rows; two orgs each have their own 7 | AC 3 |
| › refusals with SQLSTATE and constraint: slot, builtin_key format, source (neither / both), hair mode on face, headwear without hair mode, bad hair_mode value, recolourable headwear and face, blank / 41-char name, duplicate builtin_key (23505 `wardrobe_items_org_builtin_key`); an uploaded-style row (`image_drive_file_id` set, no builtin_key) is accepted | constraints |
| `src/server/wardrobe/wardrobe-edit.db.test.ts` › list: 4 slot keys, top empty, outfit 3 / headwear 2 / face 2 in sort order; DTO fields; hidden flagged | read path |
| › rename: new name, one audit row with `{from,to}`; blank via DB backstop → 422 (call with raw value bypassing the validator) | rename + mapper |
| › hide and show: audited once each, repeat is a no-op without audit, hidden row still listed; hiding every item of a slot is allowed (no `last_option`) | AC 4 hide, A4 |
| › reorder per slot: reversed list returned in new order, one audit row; no-op repeat writes none; missing / extra / another slot's id → 422 `invalid_order` | reorder |
| › org isolation: B's id → PATCH 404 (name and hidden), reorder 422 alone and swapped into A's list; B's rows (name, hidden, sort, updated_at) unchanged; no audit in A or B; A's list has no B id | AC 3 |
| › unknown uuid and a colour id → 404 | id scoping by table |
| `src/server/character-options/character-options-edit.db.test.ts` › org without a marker row: listCharacterOptions seeds it (23 colours, 7 styles) and the org has 7 items | GET safety net |
| `src/app/api/wardrobe-items/wardrobe-items-routes.test.ts` › GET as simap:user → 200 dto, no-store | read permission |
| › every write as simap:user and simap:manager → 403 forbidden; service and getPool not called | AC 2, R7 |
| › no token → 401; deactivated member → 403; nothing called | R7 |
| › super_admin grant: a write reaches the service with the token org scope | D86 |
| › bad body → 400 `invalid_request` (bad JSON, extra key `orgId`, wrong types); service not called | A2 |
| › validator field refusals → 422; non-uuid [id] → 404 before getPool | refusal order |
| › service refusals (404 / 422) map to status and code; PATCH and PUT → 200 no-store; getPool null → 503 on every route | mapping |
| `scripts/schema-check.mjs` stage 22 (see Approach step 8) | real-schema check |

## Approach
1. Verify the migration timestamp on both remote branches (Data model). Write the migration exactly as above.
2. `src/lib/wardrobe/types.ts`: `WARDROBE_SLOTS = ["top","outfit","headwear","face"] as const` (type stays
   `WardrobeSlot` from `@/lib/sprites/wardrobe`), `WARDROBE_LIMITS = { name: 40, perSlot:
   CHARACTER_OPTION_LIMITS.perList, bodyBytes: 1024, orderBodyBytes: 8192 }` (`perSlot` caps the order ids now and the
   GAME-022 create later), DTO types. `src/lib/wardrobe/seed.ts`: `SEED_WARDROBE_ITEMS` mapped from `BUNDLED_ITEMS`.
3. Validators: export `validateOptionPatch` and `validateOrderIds` from `src/lib/validate/character-options.ts`
   (aliases only); `src/lib/validate/wardrobe.ts` uses them plus an `isSlot` check, with the same `onlyKeys` / 400-vs-422
   split as GAME-014.
4. `src/server/character-options/edit.ts`: export `inTx`, `Abort`, `refuse`, `sameSet`, `EditResult`, `EditRefusal`;
   change the safety-net SQL to `select wardrobe_items_seed(o.org_id) from (select $1::uuid as org_id) o where o.org_id
   = $1::uuid`. Existing GAME-014 db tests (incl. "last_option under concurrency") must stay green unchanged.
5. `src/server/character-options/character-options.ts`: `seedIfMissing(db, scope)` runs, via `orgQuery`,
   `select wardrobe_items_seed(o.org_id) from (select $1::uuid as org_id) o where o.org_id = $1::uuid and not exists
   (select 1 from character_option_catalogs k where k.org_id = $1 and k.wardrobe_seeded_at is not null)` (cheap no-op
   once seeded). `listCharacterOptions` calls it first. Add `wardrobe_items_name_check` to `pg-error.ts` `CHECKS`.
6. `src/server/wardrobe/wardrobe.ts` (`import "server-only"`): `ITEM_COLS = "id, slot, builtin_key, name, hair_mode,
   recolourable, hidden"`, `itemToDto`, `listWardrobeItems(db, scope)` = `seedIfMissing` + one select `where org_id = $1
   order by sort, name, id` grouped by slot, `listSlotItems(c, scope, slot)`.
   `src/server/wardrobe/edit.ts`: `updateWardrobeItem` and `reorderWardrobeItems`, mirroring `updateHairStyle`
   (edit.ts:194-245, without the `last_option` block) and `reorderColours` (edit.ts:256-295, `kind` → `slot`); all
   SQL `where org_id = $1 …`, updates repeat `org_id = $1`.
7. Routes: copy `character-options/route.ts`, `colours/[id]/route.ts`, `colours/order/route.ts` (uuid check → 404,
   `getPool` → 503, `readJson(req, cap)` → 400, validator, service, `no-store`). `dynamic = "force-dynamic"`.
8. `scripts/schema-check.mjs` stage 22 "wardrobe items (GAME-017)", after stage 21: (a) every org in the union
   (incl. `character_option_catalogs`) plus `oldRoomOrg` / `stage2Org` has `wardrobe_seeded_at` set and the 7 expected
   rows (slot, key, name, hair_mode, recolourable, sort, visible) — these orgs had GAME-013 markers before this
   migration ran, so this checks the marker-column path; (b) a previous-image member insert into a new org seeds 23
   colours and 7 items; (c) `wardrobe_items_seed` on an org with no marker seeds colours and items; (d) hidden +
   renamed item survives a second `wardrobe_items_seed` and a second `character_options_seed`; (e) every constraint
   refusal with SQLSTATE and name (as listed in Tests); (f) catalogue: `wardrobe_items.org_id` not null,
   `wardrobe_items_org_id_key` exists, `character_option_catalogs.wardrobe_seeded_at` is nullable timestamptz,
   trigger `members_seed_wardrobe_items_trg` exists. Run `pnpm migrate:smoke` and `pnpm schema:check` locally.
9. Tests as listed; then Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`,
   `pnpm build`, `pnpm test:db`, plus `pnpm schema:check`.
10. Append the handoff notes to GAME-018 and GAME-022 (text in Assumptions A8/A9).

Rules: **R1** server files start with `import "server-only"`; lib stays pure; routes are the only entry into server;
`@/` imports; `check:layers`. **R2** one new forward-only, expand-only migration; no applied file edited. **R6** every
query via `orgQuery` (`org_id = $1`), `org_id` only from `ctx.scope`, request keys never name an org (`onlyKeys`),
ids never looked up alone. **R7** 401/403 only from `withAuth`; handlers return 400/404/422/503; the GET seed is a side
effect after the wrapper and before no auth decision. **R3** no env/config. **R4** only the files listed. **R5** checks
green, new logic tested.

## Specialist input used
- database-optimizer: adopted table shape, `unique (org_id, id)`, source / hair-mode / recolour checks, slug check,
  partial unique builtin key, seed-function shape, members trigger, backfill union plus `character_option_catalogs`,
  `lock_timeout`, per-slot sort, stage-22 contents, drift test, no members column. **Rejected** the separate
  `wardrobe_item_catalogs` marker (one lock row wins, see Data model). **Rejected** per-slot name uniqueness (A3) and
  the `(org_id, slot, sort)` index (tiny table, colours precedent). `art_ref` replaced by
  `image_drive_file_id`/`image_version` (A5).
- api-platform-engineer: adopted the endpoint set, PATCH `{name, hidden}` only, per-slot reorder, no POST/DELETE,
  hidden items in GET, `recolourable` + slot without a `recolour` object, reuse of `inTx`, 400 for malformed bodies,
  no `last_option` for items, audit names/entity, limits, GET safety net, marker column. **Rejected** a new
  `option_name_taken` use (no uniqueness, A3), `artVersion` in the DTO now (GAME-022 adds it), the slot-prefixed
  builtin key format (the slug is the art key segment already, wardrobe.ts:8), and a `getItemsById` helper for GAME-018
  (out of scope, R4; noted for GAME-018).

## Assumptions
For Ming's approval with the plan (none blocks; each is the minimal reading of spec/decisions):
- A1 Marker: new nullable column `character_option_catalogs.wardrobe_seeded_at`, not a new marker table (one lock row
  for all character data; reasons in Data model).
- A2 Malformed bodies return 400 `invalid_request` (as GAME-014); the ticket's "409/422" covers domain refusals.
- A3 No item-name uniqueness: VIS-06 states uniqueness only for colour lists ("unique within the list"); items, like
  hair styles (validate/character-options.ts:67), have none. Hence no 409 in this ticket. Adding it later is an
  expand-only unique index plus `option_name_taken` mapping.
- A4 Hiding every item of a slot is allowed: VIS-06 limits `last_option` to colour lists and hair styles, and items are
  optional (the base layer is drawn).
- A5 Uploaded-art columns now: `image_drive_file_id text null`, `image_version integer not null default 0` with the
  exactly-one-source check, following the ticket ("builtin key or uploaded art") and the D64/D66 storage naming.
  GAME-022 adds licence fields and may replace the check in its own migration if its flow needs it.
- A6 Sort is per slot (0.. in `BUNDLED_ITEMS` order); top/outfit are separate lists even though they share one body
  layer (`itemKeyPrefix`, wardrobe.ts:59-63) — the picker (GAME-018) enforces "top or outfit, not both".
- A7 No standalone `top` item is seeded (`BUNDLED_ITEMS` has none); `casual` is the only recolourable seed item, per
  GAME-016 metadata. No separate "pants recolourable" flag: an outfit's pants part follows OQ-98 by slot.
- A8 GAME-018 note to append: "GAME-017: items are org rows in `wardrobe_items` (`src/server/wardrobe/wardrobe.ts`).
  Lock order for the look save: `wardrobe_items_seed` safety net, then the single `character_option_catalogs` row `for
  update` (reuse `inTx` from `src/server/character-options/edit.ts`), then option/item/member rows. Resolve item refs
  with `org_id = $1` (never by id alone); accept visible or a hidden item the member already wears; check the ref's
  slot; take the hair mode from the item row, not the client."
- A9 GAME-022 note to append: "GAME-017 created `image_drive_file_id`, `image_version` and
  `wardrobe_items_source_check` (exactly one of `builtin_key`, `image_drive_file_id`); create under `inTx` with the
  per-slot cap `WARDROBE_LIMITS.perSlot`; audit entity `wardrobe_item`."
- A10 The GET safety net also changes GAME-014's `GET /api/character-options` (via `listCharacterOptions`), as the
  orchestrator asked for the carried follow-up. It writes only for an unseeded token org and is a no-op after.
- A11 Size: about 450-500 changed lines of product code plus tests, above the ~400 guide, but almost all of it copies
  GAME-013/014 patterns one to one; planned as one slice (see Split proposal for the fallback).
- Hotspots: `src/server/character-options/{edit,character-options,pg-error}.ts`, `src/lib/validate/character-options.ts`
  and `scripts/schema-check.mjs` are shared with GAME-018/019/022 (all BACKLOG). No open ticket in IN_PROGRESS, REVIEW
  or DONE edits these files (board: only SIM-107 is DONE, on `main`). At the track merge into `main`, re-check the
  migration timestamp order (GAME-013 A8).
- `invalid_option` copy reads "Check the name and the colour." (api.ts:102); acceptable for this API ticket; GAME-019
  can show item-specific copy.

## Blocking questions
None.

## Split proposal
None. Fallback if REVIEW finds it too big: slice 1 = migration + lib seed/types + db seed tests + schema-check stage 22;
slice 2 = server read/edit, routes, validators, route and edit db tests, GET safety net.
