# Consult — software-architect — SIM-140.3 (2026-12-07)

## Consult: SIM-140.3 (software architect, read-only)

**Bottom line:** the design is sound. There are three things to get right:
- **One mapping from DB columns to the custom spec.** Put it on the DTO so every client path picks it up without changes.
- **A route pre-check that defers `custom.*` keys to the save.** The save check runs under the row lock and stays the authority.
- **An existing `schema:check` assertion that will break** when the new columns are added.

### Findings

**F1. Every client read path feeds DTOs straight into `catalogSpecs`.** The callers are:
- `src/ui/roomlayout/RoomMap.tsx:159` (walk and draw)
- `src/lib/layout-editor/editor-state.ts:103` (`editorSpecs`: palette, editor and pre-save check)
- `src/lib/sprites/placement.ts:211` (default lookup)

`catalogSpecs` ignores the `custom` input today (`src/lib/sprites/item-spec.ts:161-176`). Because `MapItemDto` and `LayoutItem` (`src/lib/sprites/layout.ts:64`) are passed as-is, adding an optional `custom` field with the same shape as the `catalogSpecs` input makes all of these paths work with zero call-site changes.

**F2. The `custom` input allows seat and chair.** It is typed `kind: ItemKind` (`item-spec.ts:166`), and `ItemKind` includes `seat` and `chair`. The security review asked for fixture/floor only (`work/tickets/SIM-140.1/security-review.md:15`, OQ-112).

**F3. Server paths build the lookup from `{builtinKey, w, h}` only:**
- `src/server/layout/layout.ts:212-215` (layout read; `COLS` has no custom columns, `src/server/map-items/map-items.ts:34`)
- `src/server/layout/save.ts:155-171` (selects only `builtin_key, w, h, hidden`)

**F4. A2 still applies: the route pre-check refuses custom keys.** `src/app/api/rooms/[id]/layout/route.ts:35` calls `parseLayoutSave(body)`, which defaults to `registrySpecs` (`src/lib/validate/layout.ts:411-423`). It goes through `checkLayoutBasics` (`:165-181`) and then `spriteOk` (`:82-94`), so any `custom.<n>` gets a 422 `layout_unknown_sprite` before the DB is read.

**F5. A3 still applies: `refuseNewHidden` cannot see custom floors.** It calls `resolveLayout` with the default `registrySpecs` (`save.ts:330-336`). `parseStoredFloors` is all-or-nothing (`src/lib/sprites/resolve-layout.ts:47-48`), so one stored custom floor zone turns `kept` into `{floor.wood}`. A valid save that keeps an already-shown hidden library floor is then wrongly refused with `layout_item_hidden`.

**F6. This is the data-loss mechanism behind R-I.** `resolveLayout` silently drops a fixture without a spec (`resolve-layout.ts:99-102`, `:137-147`), and one unknown floor replaces all floors with the default (`:181`). Save is delete-all plus re-insert (`save.ts:216-240`). So an editor without custom support erases custom fixtures and floors on its next save.

**F7. `toDto` filters custom rows out.** It returns null for any non-library key (`map-items.ts:40-42`), and the list filters nulls after `LIMIT ${MAP_ITEM_LIMITS.list}` (`:75-78`, limit is 200 in `src/lib/map-items/types.ts:10`). The truncation happens before the filter. So on the old image, 200 or more custom rows would also push library rows out of the list. It is harmless while no custom rows exist.

**F8. The art and image paths all gate on `libraryItem()`:**
- `src/server/map-items/image.ts:68`, `:140` and `:195`. The GET at `:195` is required for "draws".
- `src/server/map-items/edit.ts:235` (`setMapItemArt`)

The helpers only need `{builtinKey, directional, kind}`. `artDirAllowed` and `spriteAllowedFor` (`src/lib/map-items/art.ts:19-29`) and `allowedDirs` (`src/lib/sprites/rotations.ts:15`) already return all four directions for an unknown key. `updateMapItem` and `resetMapItem` (`edit.ts:175`, `:269`) use library defaults; reset has no meaning for a custom row.

**F9. `schema:check` will break.** `scripts/schema-check.mjs:150-152` snapshots `select * from map_items` at stage 2. `:1020-1028` compares that to `select *` after all migrations. The new columns make the JSON differ, so the check "11 SIM-042 backfill leaves existing rows unchanged" fails.

**F10. Seat sets already refuse custom keys.** The validator (`src/lib/validate/seat-sets.ts:69`) and the art lib (`src/lib/seat-sets/art.ts:44`) use `libraryItem`. But the FK only checks that the row exists (`db/migrations/20261203120000_seat_sets.sql:25-27`), so the validator is the only guard.

**F11. The same key will exist in many orgs with different meanings.** The counter is per org, so `custom.1` is in many orgs. Lookups are org-scoped (`orgQuery`), the FKs are `(org_id, sprite_key)`, and `mapItemEtag` includes an org hash (`image.ts:181-184`). The client image cache is keyed `{key,dir}@version` (`src/ui/roomlayout/catalog-images.ts:24-42`). That collision already exists for library keys, but custom keys make it more likely.

### Recommendations

**R-a. Migration, expand-only (R2, AC 2).** Add `set local lock_timeout = '5s'` (as in `20261206120000_org_settings.sql:5`).
- **New `map_items` columns:**
  - `origin text not null default 'library'`
  - `layer text null` (`furniture` | `wall` | `floor`)
  - `blocks boolean null`
  - `directional boolean null`
  - `created_by uuid null` (the actor sub, no FK, same as `org_settings.updated_by`)
- **Name the column `layer`, not `kind`.** D151's "kind" collides with `MapItemKind`/`ItemSpec.kind` and with `layout_fixtures.kind`, while `layer` matches `ItemSpec.layer` exactly. If Ming wants `kind`, write the mapping into the column comment.
- **Checks:**
  - `(origin = 'custom') = (builtin_key like 'custom.%')`
  - `origin <> 'custom' or builtin_key ~ '^custom\.[1-9][0-9]{0,8}$'`
  - library rows have all custom columns null; custom rows have `layer`, `blocks`, `directional` and `created_by` not null
  - `layer is distinct from 'floor' or (not blocks and not directional and w = 1 and h = 1)` (D151: floors never block)
- **Counter:** add `map_item_catalogs.custom_seq integer not null default 0 check (custom_seq >= 0)`. That table is already the "per-org row later tickets lock" (`20261125200000_map_items.sql:51`).
- **Do not touch** the body of `map_items_seed`. The fast default means no table rewrite, and old-image inserts (seed, `schema-check` `insItem`) still pass.

**R-b. Single mapping and fail-closed spec (OQ-112, security note).**
- Change the `catalogSpecs` `custom` input to `{ layer: "furniture" | "wall" | "floor"; blocks; directional }` and derive `kind = layer === "floor" ? "floor" : "fixture"`. Seat and chair then cannot be expressed at all.
- Build a custom spec only when `registrySpecs(key) === null` and the key starts with `custom.`. Return `null` when it is inconsistent (a floor that blocks or is directional). Set `rotations` to `[0,90,180,270]` when directional, else `[0]`, and `libraryKey: null`.
- Add `customSpecInput(row)` in `src/server/map-items/map-items.ts`. `toDto` uses it to add `custom` to the DTO; set `kind`, `directional` and `fixedSize` (`fixedSize = layer === 'floor'`) from the columns.
- Add the custom columns to `COLS`. Make `save.ts:163` select them too, keeping `for key share`.
- Server paths then call `catalogSpecs(rows.map(r => ({builtinKey, w, h, custom: customSpecInput(r)})))`. Client paths stay unchanged (F1).

**R-c. Route pre-check (A2).** Keep `checkLayoutBasics` behaviour pinned by the goldens. Add an option such as `parseLayoutSave(body, registrySpecs, { defer: isCustomKey })` that skips the sprite and rotation checks only for deferred keys; zone bounds and the floor cap stay. The save under lock stays the authority (`save.ts:168-174`). Library-only payloads keep today's error order.
- Option B: drop sprite checks from the route entirely. It is simpler, but it changes error precedence (e.g. 409 `layout_stale` or 404 before 422).
- Option C: read the catalog in the route. Rejected: it duplicates the locked read and is racy.

**R-d. `refuseNewHidden` (A3).** Build its lookup from the catalog rows of the stored floor keys plus the submitted `catalog`, with a `registrySpecs` fallback (the same rule as the layout read). Pass it to `resolveLayout` at `save.ts:331`. A plain select inside the tx is enough; no extra lock is needed.

**R-e. Art routes (ticket scope).**
- Add a server `catalogItemOf(row)`: the library item for library rows, else `{builtinKey, kind, directional, fixedSize, w, h}` from the row. Use it in `image.ts:68/140/195` and `edit.ts:235` after reading the org-scoped row.
- Keep `updateMapItem` and `resetMapItem` library-only (404 for custom) in 140.3. See Q1.

**R-f. Limits.** Add `MAP_ITEM_LIMITS.customMax = 200` and raise `list` to 400. Add a lib test that `list >= LIBRARY_ITEMS.length + customMax + headroom`.
- For the `custom.` lib test, cover both the `LIBRARY_ITEMS` keys and the `REGISTRY`/`SPRITES` base keys, because `registrySpecs` is the read-path fallback.

**R-g. DB-to-render test** (new `src/server/layout/custom-items.db.test.ts`; it closes 140.2 A4).
- **Setup:** org A has `custom.1` (furniture, blocking, 2×1), `custom.2` (wall, non-blocking, directional) and `custom.3` (floor). Org B has its own `custom.1` (wall, non-blocking).
- **List (AC 1):** custom rows appear with `custom`; hidden custom rows are excluded for non-admins.
- **Save (AC 1):** run `parseLayoutSave` with the route's arguments, then `saveRoomLayout`. Then `getRoomLayout` shows all three.
  - Two overlapping `custom.1` → `layout_overlap`.
  - `custom.1` at 90 → `layout_bad_rotation`; `custom.2` at 90 is ok.
  - `custom.3` as a fixture, or `custom.1` as a seat → 422.
- **Walk (AC 1):** `walkGrid(layout, catalogSpecs(items, registrySpecs))` blocks the cells of `custom.1` only.
- **Draw (AC 1):** `buildDrawList(..., { items })` with the default lookup (no injected `specs`), using the manifest from `public/sprites/office.json` as in `src/lib/sprites/placement-custom.test.ts:12`. Expect a furniture op for `custom.1`, a wall op for `custom.2` and floor-tile ops for `custom.3`, and no custom key in `unknown`.
- **Round trip (R-I):** `draftFromLayout`, then `savePayload`, then a resave keeps the custom fixtures and floors.
- **R6:** org B saving `custom.2` (which exists only in A) → 422 and `layout_version` unchanged. Org B reads its own `custom.1` as non-blocking. A seat set with `desk_key = 'custom.1'` → refused.
- **A3:** stored floors `[custom.3, hidden floor.mint]` resave ok. A hidden `custom.1` may keep its count but not add one.
- **Image:** a custom image GET works with the Drive fake (as in `map-items-image.db.test.ts`).
- **Limit:** 77 library + 200 custom rows → the list has 277 rows.

**R-h. `schema:check` (AC 2).**
- Fix `schema-check.mjs:1022-1027` to compare only the stage-2 columns, or strip the new keys.
- Add checks for: the new column defaults on existing rows, an old-shape insert still succeeding, each new constraint refusing (23514 with its name), and the `custom_seq` default.

### Risks
- **Rollout:** 140.3 must be live a full release before 140.4 is merged (F6). Rolling back from 140.4 to 140.3 is safe. Rolling back two releases, past 140.3, is not: data loss (F6) and list truncation (F7). Add a hard gate in the SIM-140.4 ticket and a note in `work/ming-todo.md`.
- **Precedence drift:** if the custom spec branch runs before the registry check, a malformed row could shadow a library key. R-b's order (registry first, then the `custom.` prefix, then fail closed) plus the DB check prevent this.
- **Future built-in seeds:** they must account for custom names in the same `map_items_org_name_key` namespace. The "second clash aborts" rule (`20261206120000_map_items_more_floors.sql:95-97`) becomes more likely to fire.
- **Two layers of truth:** the DB checks and the code clamp in `catalogSpecs` both encode the rules. Keep them paired in tests (schema-check plus `item-spec.test.ts`).

### Open questions
- **Q1.** Should `PATCH` (rename/hide/resize) work for custom rows in 140.3, or wait for 140.4? Reset should always be refused for custom rows (422 `not_allowed`). Default: wait for 140.4; 140.3 keeps them 404.
- **Q2.** Column name: `layer` (recommended) or `kind` as in the ticket text? Default: `layer`.
- **Q3.** Should `created_by` be NOT NULL for custom rows? Default: yes.
- **Q4.** Does an org switch in one browser tab clear the client image caches? If not, `custom.1@v1` from org A could show in org B (F11). Default: verify; open a follow-up if it does not clear.
- **Q5.** Should the route pre-check use the defer option (R-c, recommended) or drop sprite checks entirely (option B)? Default: defer.
