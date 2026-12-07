Status: READY

# Plan — SIM-140.3: Map items: expand migration and read/render support for Admin-created rows

## Scope summary
- Ticket goal: "Let a `map_items` row exist that is not a library item (key `custom.<n>`, D151), and make every read
  path (catalog list, layout read, save, walk, map, art routes) handle it — before any UI can create one, so a rollback
  or an older editor never meets unknown rows."
- Ticket scope: "Expand-only migration (R2): `origin` (`library` | `custom`, default `library`), `kind`, `blocks`,
  `directional` (null for library rows, required for custom rows), `created_by`, a per-org never-reused counter for
  `custom.<n>`; checks tie `origin = 'custom'` to the `custom.` key prefix. Library rows unchanged." / "`toDto`, list,
  layout read and save accept custom rows and build their lookup entry from the columns; art routes gate on 'catalog
  row exists' instead of `libraryItem()`." / "Raise the catalog list limit (`MAP_ITEM_LIMITS.list`, today 200 with 77
  library rows) to cover 200 custom items (D151) plus headroom." / "A lib test that no library key starts with
  `custom.`."
- Out of scope (ticket): "Create / duplicate API and UI (SIM-140.4, SIM-140.5)."
- `docs/spec-v1.md` LAY-07 Phase 3:
  - :778-781 "**kind** (OQ-110): *furniture* (drawn on the furniture layer), *wall* (drawn on the wall layer, like
    walls and windows) or *floor* (a floor tile, drawn under everything), **blocks** (yes/no; default yes; a floor item
    never blocks ...), **directional** (yes/no; default no)"; :777-778 "size `w × h` (1–4 × 1–4 tiles; floor items fixed
    at 1 × 1)".
  - :783-785 "The server gives each new item a key `custom.<n>` (`n` a per-org number, never reused) ... Placed fixtures
    reference it exactly as they reference a library item (D67), so saved layouts, the validator, `resolveLayout` and
    the editor treat it like any catalog row."
  - :792-796 "there is no 'reset to library defaults', and its art can be replaced but not removed ... Kind, blocks and
    directional are fixed after creation".
  - :800-801 "A new item has no device slots and is never a desk or chair: seat sets keep taking their desk and chair
    from the library `desk` and `chair` groups ... (OQ-112)."
  - :802-805 "placement, rotation (directional items only, else rotation 0), bounds, overlap and 'no fixture on a desk
    tile' follow its catalog size, kind and blocks. The map draws it by the LAY-06 rules; art that cannot be loaded
    draws the square placeholder."
  - :808-809 "At most 200 Admin-created items per org (hidden ones count)".
  - :810-811 "expand-only migration (R2): library rows keep their behaviour from the sprite library, new rows store
    kind, blocks and directional; no saved layout changes."
- `work/decisions.md` D151: "the Admin picks kind (furniture / wall / floor), blocks (default yes; floors never block)
  and directional (default no) at creation, fixed afterwards; ... new items are never desks or chairs ...; never
  deleted, only hidden; ... at most 200 Admin-created items per org, hidden included ... Server key `custom.<n>`, never
  reused."
- Carried follow-ups this ticket closes:
  - SIM-140.1 A2 (`work/tickets/SIM-140.1/plan.md:177-180`): "decide whether the layout route pre-check
    (`parseLayoutSave`) gets the catalog or stops checking sprites before the DB; otherwise `custom.<n>` keys are
    refused at the route."
  - SIM-140.1 A3 (`plan.md:181-187`): "`refuseNewHidden`/`parseStoredFloors` must see custom floor keys (a
    catalog-backed lookup over the room's stored floor keys)."
  - SIM-140.1 security note (`security-review.md:15`): "SIM-140.3 must keep `kind` to `fixture`/`floor` (never
    seat/chair, OQ-112), values from server-read catalog columns only".
  - SIM-140.2 A4 / review follow-up: "SIM-140.3 must add a DB-to-render test".
- Rules: R1, R2, R6, R7, R4, R5 (`CLAUDE.md`). Rollout note (ticket Technical notes, architect R-I): this release must
  be live one release before SIM-140.4; already tracked as `work/ming-todo.md` M-147 and in SIM-140.4's ticket.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | DB tests: a custom row (inserted by the test) is listed, its fixture saves, reads, walks (blocks honoured) and draws; a custom key of another org is refused (R6). | `pnpm test:db` (CI) green, file `src/server/layout/custom-items.db.test.ts`, cases C1-C12 in *Tests to write*: list (C1), save through the route's `parseLayoutSave(…, { defer: isCustomKey })` + `saveRoomLayout` then `getRoomLayout` (C2), walk via `walkGrid(layout, catalogSpecs(items, registrySpecs))` (C5), draw via `buildDrawList` with the default lookup (C6), image GET (C10), R6 cases (C8). |
| 2 | The previous image keeps working with the migrated schema (expand-only; `pnpm schema:check`). | CI step `node scripts/schema-check.mjs` green, including the new section `29 map items custom (SIM-140.3)` (old-shape 6-column insert and an old-image `update` still succeed; existing rows get `origin = 'library'` and null custom columns; `custom_seq` default 0) and the fixed check `11 SIM-042 backfill leaves existing rows unchanged` (compares the stage-2 columns only). Reviewer reads the migration: only `add column` (nullable or constant default) and `add constraint … check`; `map_items_seed` not redefined; no drop/rename/retype. |
| 3 | Catalog list returns all rows for an org with 77 library + 200 custom rows. | `custom-items.db.test.ts › C11` (`listMapItems` with `includeHidden: true` returns `LIBRARY_ITEMS.length + 200` items, equal to `select count(*)`, and every `custom.<n>` key); `src/lib/map-items/library.test.ts › list limit covers library + customMax + headroom`. |
| 4 | All checks pass, including `pnpm test:db` in CI. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `CI=true pnpm test` (the existing goldens `layout.golden`, `placement.golden`, `editor.golden` green with no snapshot write; never `-u`), `pnpm build`; CI `pnpm test:db`, migrate CLI, migrate smoke and schema check steps green. |

## Ming verification after merge
None for this PR: nothing in production can create a custom row until SIM-140.4, so no Admin or member sees a change.
After the release that carries this ticket is deployed, Ming does the existing M-147 step (record the date and image
tag in `work/tickets/SIM-140.4/ticket.md`) — SIM-140.4 must not run before that.

## Files to create / modify
High paths per `.claude/loop.config.md` / `.github/risk-tiers.yml`: `db/migrations/**`, `**/*.sql`. No
`src/server/http/**`, `src/server/identity/**`, auth, config, Docker or workflow file is touched. The security review
trigger fires (`src/server/`, `db/`, `**/*.sql`).

**Product code**
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261207120000_map_items_custom.sql` (new) | Expand-only migration (see *Data model*). | Ticket scope bullet 1; AC 2; R2 | **yes** |
| `db/migrations/README.md` | One new bullet after the Org settings effects entry (:182-187): columns, checks, counter, "no library key may start with `custom.`", rollback note (rolling back past this release once SIM-140.4 has created rows drops custom fixtures on the next save). | R2 documentation convention (every migration has a README entry) | **yes** (`db/migrations/**`) |
| `src/lib/sprites/item-spec.ts` | Add `CustomItemKind = "furniture" \| "wall" \| "floor"`, `CustomSpecInput = { kind: CustomItemKind; blocks: boolean; directional: boolean }`, `CUSTOM_KEY_RE = /^custom\.[1-9][0-9]{0,8}$/`, `isCustomKey(key)`, `customItemSpec(row)` (fail-closed, Approach 2). `catalogSpecs` row type: `custom?: CustomSpecInput` (replaces the unused `{kind: ItemKind; …; layer}` slot at :166); registry spec first, else `isCustomKey && custom` → `customItemSpec`, else null. Update the module and `catalogSpecs` doc comments (:7-16, :156-160). | Ticket scope bullet 2; security note (kind only fixture/floor); architect R-b | no |
| `src/lib/map-items/types.ts` | `MAP_ITEM_LIMITS.list: 400`, new `customMax: 200` (D151; SIM-140.4 uses it). `MapItemDto` gains optional `custom?: CustomSpecInput` (type import from `@/lib/sprites/item-spec`; doc: "only on Admin-created rows; omitted for library rows"). Update the `MapItemKind` doc at :18 ("library or the custom row's kind"). | Ticket scope bullets 2-3; AC 3 | no |
| `src/server/map-items/map-items.ts` | `Row` gains `origin, kind, blocks, directional`; `COLS` adds `origin, kind, blocks, directional` (never `created_by`, never a Drive id). New exported `customOf(r)` (row → `CustomSpecInput \| null`, only when `origin = 'custom'` and every value is well-typed) and `SPEC_COLS = "builtin_key, w, h, hidden, origin, kind, blocks, directional"` + `specRowOf(r)` → `{ builtinKey, w, h, custom? }` for the save path. `toDto`: library branch byte-identical; `origin = 'custom'` branch builds the DTO from `customItemSpec` (kind, directional, `fixedSize = kind === 'floor'`, `custom`), null when it fails closed. Doc comment :39 updated. | Ticket scope bullet 2 (toDto, list); architect R-b single mapping | no |
| `src/server/layout/layout.ts` | :212-215 pass `custom: customOf(r) ?? undefined` into `catalogSpecs`. The items list (:226-231) already goes through `toDto`. | Ticket scope bullet 2 (layout read); AC 1 reads/walks/draws | no |
| `src/server/layout/save.ts` | :155-170 select `SPEC_COLS` (`for key share` kept, same order) and build `catalogSpecs(catalog.map(specRowOf))` (still no registry fallback). `refuseNewHidden` (:285-339): when a hidden floor is submitted, read the stored floor keys' rows (`select SPEC_COLS from map_items where org_id = $1 and builtin_key = any($2)`, plain select in the tx, no lock) and pass `catalogSpecs([...storedRows, ...catalog].map(specRowOf), registrySpecs)` to `resolveLayout` (:331); `refuseNewHidden` gets the catalog rows as a new parameter. | Ticket scope bullet 2 (save); SIM-140.1 A3; architect F5 / R-d | no |
| `src/lib/validate/layout.ts` | `checkLayoutBasics(layout, specs, opts?: { defer?: (sprite: string) => boolean })` and `parseLayoutSave(body, specs, opts?)`: a **floor or fixture** whose sprite `defer` accepts skips the spec-dependent sprite, rotation and frame checks (:147-160, :171-176); the `ROTATIONS.includes` check (:156), zone bounds and the floor cap stay for all. Seats are never deferred. `checkLayoutRulesSpec` unchanged (no `defer`). | SIM-140.1 A2; architect F4 / R-c | no |
| `src/app/api/rooms/[id]/layout/route.ts` | :35 `parseLayoutSave(body.body, registrySpecs, { defer: isCustomKey })` (imports from `@/lib/sprites/item-spec`). | SIM-140.1 A2: otherwise every `custom.<n>` save is a 422 at the route | no |
| `src/server/map-items/image.ts` | `getMapItemImage` :195: `if (!libraryItem(key) && !isCustomKey(key)) return notFound;` (the org-scoped `selectImage` row check at :196-197 stays the "row exists" gate). `setMapItemImage` / `removeMapItemImage` unchanged (custom keys 404 until SIM-140.4, Assumption A4). | Ticket scope bullet 2 (art routes), AC 1 "draws" (an uploaded custom image must load) | no |
| `scripts/schema-check.mjs` | Fix :1020-1028 to compare only the stage-2 columns (strip `origin, kind, blocks, directional, created_by` from the post-migration rows before `JSON.stringify`); add section `29 map items custom (SIM-140.3)` after `28b` (checks in *Tests to write*). | AC 2; architect F9 / R-h; DB consult 6 | no |

**Not modified (decided, with reason)**
- `src/server/map-items/edit.ts` (`updateMapItem`, `setMapItemArt`, `resetMapItem`): keep the `libraryItem` gate, so a
  custom key stays 404 in this ticket. SIM-140.4 scope owns "Existing edit routes for custom rows: no reset to library
  defaults; art replaceable, not removable" (Assumption A4). The extended `COLS` flow through `lockRow`/`write`
  unchanged.
- `src/lib/validate/seat-sets.ts:69`, `src/lib/seat-sets/art.ts:44`: keep `libraryItem` — a custom row is never a
  desk or chair (OQ-112, D151). Pinned by a test only.
- `map_items_seed` (no redefinition; README:124 rule; DB consult 5).
- Client code (`RoomMap.tsx`, `editor-state.ts`, `placement.ts`, `palette.ts`, `floor-options.ts`, `src/ui/mapItems/**`):
  no change. They feed DTOs / `LayoutItem`s straight into `catalogSpecs` (architect F1), so the new optional `custom`
  field reaches them with zero call-site changes; `src/ui/mapItems` already tolerates a key without library defaults
  (`map-items-state.ts:34-35`, `MapItemEditorDetails.tsx:23-24`).
- `work/ming-todo.md`, `work/tickets/SIM-140.4/ticket.md`: the rollout gate already exists (M-147, SIM-140.4
  Technical notes); the planner edits no other file.

**Tests**
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/layout/custom-items.db.test.ts` (new) | C1-C12. | AC 1, AC 3; SIM-140.2 A4 | no |
| `src/lib/sprites/item-spec.test.ts` | S3-S7. | Fail-closed mapping, R5 | no |
| `src/lib/map-items/library.test.ts` | L1-L2. | Ticket scope bullet 4; AC 3 | no |
| `src/lib/validate/layout.test.ts` | V1-V3. | A2 pre-check | no |
| `src/app/api/rooms/[id]/layout/route.test.ts` | RT1. | Route passes `defer` | no |
| `src/lib/validate/seat-sets.test.ts` | SS1. | OQ-112 pin | no |

## Data model / migration
New file `db/migrations/20261207120000_map_items_custom.sql` (forward-only; no `begin`/`commit`, no `concurrently`,
`db/migrations/README.md:6-16`). Header comment: ticket, D151, expand-only, previous-image behaviour, the null-safety
note below. First statement `set local lock_timeout = '5s';` (as `20261207090000_org_settings_effects.sql:8`).

`map_items` — new columns (all nullable or constant default: metadata-only on PG 11+, no rewrite):
| Column | Type | Null | Default | Meaning |
|---|---|---|---|---|
| `origin` | text | not null | `'library'` | `library` = seeded library row; `custom` = Admin-created (D151) |
| `kind` | text | null | — | custom only: `furniture` / `wall` / `floor` (OQ-110; equals the draw layer name) |
| `blocks` | boolean | null | — | custom only |
| `directional` | boolean | null | — | custom only |
| `created_by` | uuid | null | — | custom only: the creating actor's Identity `sub`; no FK (same as `org_settings.updated_by`, `rooms.disabled_by`) |

Named checks (`alter table map_items add constraint …`; every expression null-safe, because a CHECK that evaluates to
NULL passes):
- `map_items_origin_check`: `origin in ('library', 'custom')`.
- `map_items_custom_key_check`: `(origin = 'custom') = (left(builtin_key, 7) = 'custom.') and (origin <> 'custom' or
  builtin_key ~ '^custom\.[1-9][0-9]{0,8}$')` — a library row can never use the `custom.` prefix; a custom key is
  `custom.` + 1-9 digits without a leading zero (still inside `map_items_builtin_key_check`).
- `map_items_custom_cols_check`: `case when origin = 'custom' then kind is not null and kind in ('furniture', 'wall',
  'floor') and blocks is not null and directional is not null and created_by is not null else kind is null and
  blocks is null and directional is null and created_by is null end`.
- `map_items_custom_floor_check`: `kind is distinct from 'floor' or (blocks is false and directional is false and
  w = 1 and h = 1)` (D151 "floors never block"; spec :778 "floor items fixed at 1 × 1"; Assumption A5).

`map_item_catalogs` (already "the per-org row later tickets lock", `20261125200000_map_items.sql:51`):
- `custom_seq integer not null default 0` + `map_item_catalogs_custom_seq_check check (custom_seq between 0 and
  999999999)`. The last `n` handed out; only ever incremented (SIM-140.4: `update … set custom_seq = custom_seq + 1
  … returning`, under that row lock, after the `map_items_seed` safety net). This ticket only adds the column.
- `comment on column` for `map_items.origin`, `kind` ("custom item kind = draw layer; not `ItemSpec.kind`, not
  `layout_fixtures.kind`"), `created_by` and `map_item_catalogs.custom_seq`.

No new index (the PK `(org_id, builtin_key)` serves list, layout read and save; the SIM-140.4 cap count over ≤ 400 rows
per org is a PK-prefix scan). No change to `map_items_seed`, FKs, or the name index (a custom name shares
`map_items_org_name_key` with library names, as the spec requires).

Previous image against the migrated schema: its seed and every insert list the six old columns (→ `origin =
'library'`, nulls; all checks pass); its `toDto` drops any custom row (none exist until SIM-140.4); its updates never
touch the new columns. Downgrade: none (forward-only). If the feature is withdrawn, a later migration drops the columns
after custom rows and their placements are removed. Rollback past this release once SIM-140.4 has created rows is
unsafe (old editor's delete-all save drops custom fixtures; architect F6) — README rollback note.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/map-items` | — | `MapItemListResponse`; an Admin-created row's DTO adds `custom: { kind, blocks, directional }` (omitted on library rows, so library JSON is unchanged); up to 400 rows | unchanged | user (hidden rows Admin only, unchanged) |
| GET | `/api/rooms/{id}/layout` | — | `items[]` (`LayoutItem`) add the same optional `custom` | unchanged | user |
| PUT | `/api/rooms/{id}/layout` | unchanged | unchanged | unchanged codes; a floor/fixture with a `custom.<n>` key is no longer refused at the route pre-check: the save under lock decides (`422 layout_unknown_sprite` when the org has no such row; after a 404 / 409 `layout_stale` / 409 `layout_seats_changed`, like any size rule). Library-only payloads keep today's order. | admin |
| GET | `/api/map-items/{key}/art/{dir}/image` | — | image bytes / 304 | a `custom.<n>` key with an image in the caller's org is served; otherwise 404 `not_found` as today | user |
| PUT/DELETE image, PUT art, PATCH item, POST reset | `/api/map-items/{key}/…` | — | — | unchanged: a `custom.<n>` key stays 404 `not_found` (SIM-140.4) | admin |

No new auth code; all refusals stay domain codes or 404 from the existing paths (R7).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| **`src/server/layout/custom-items.db.test.ts`** (new; pattern of `layout.db.test.ts` / `map-items-image.db.test.ts`, fixtures `newOrg`/`addMember` from `@/test/db/fixtures`). Setup helper `insertCustom(org, n, {name, group, kind, blocks, directional, w, h, art?})` inserts with `origin = 'custom'`, `created_by = randomUUID()`, and sets `map_item_catalogs.custom_seq = greatest(custom_seq, n)` (rows bypass the SIM-140.4 allocator). Org A: `custom.1` furniture blocking 2×1 non-directional, `art_s_sprite = 'plant.large'`; `custom.2` wall non-blocking directional 1×1, no art; `custom.3` floor 1×1 with an `s` Drive id. Org B: its own `custom.1` wall non-blocking 1×1. | |
| › C1 list | `listMapItems` (Admin and non-Admin) returns the three rows with `custom` set, `kind` `fixture`/`fixture`/`floor`, `directional` from the column, `fixedSize` true only for `custom.3`; library rows have no `custom` key; a hidden `custom.1` is missing for `includeHidden: false`. |
| › C2 save and read | Body with fixtures `custom.1`@0, `custom.2`@90 and floor zone `custom.3` → `parseLayoutSave(body, registrySpecs, { defer: isCustomKey })` ok → `saveRoomLayout` ok → `getRoomLayout` holds all three placements/zones and `items` with `custom`. |
| › C3 rules from the columns | Two overlapping `custom.1` → 422 `layout_overlap`; `custom.1`@90 → 422 `layout_bad_rotation`; two overlapping `custom.2` (non-blocking) ok; `custom.3` as a fixture and `custom.1` as a floor → 422 `layout_unknown_sprite`; `custom.1` as a seat sprite → 422 at the route pre-check (seats not deferred). `layout_version` unchanged after each refusal. |
| › C4 fixture on a desk | `custom.1` on a desk tile → 422 `layout_fixture_on_desk`. |
| › C5 walk | `walkGrid(layout, catalogSpecs(items, registrySpecs), shapes)` from the C2 read: the 2 cells of `custom.1` blocked, the `custom.2` cell and `custom.3` cells walkable. |
| › C6 draw | `buildDrawList(layout, seatViews, manifest, {}, …, { items, image })` with the default lookup (no `specs`), manifest read from `public/sprites/office.json` as `src/lib/sprites/placement-custom.test.ts:12`; `image` reports 32×32 for `custom.3`. Expect a `frame` op `plant.large` on layer `furniture` for `custom.1`, a `placeholder` op on layer `wall` for `custom.2` (1×1 box at rotation 90), `image` ops on layer `floor` for the `custom.3` zone, and no custom key in `unknown`. |
| › C7 round trip (R-I) | From the C2 read: `editorSpecs(listItems, layout.items)` + `draftFromLayout(layout, unplaced, seatShapes)` → the editor's save payload (`savePayload` on an `EditorState`, built as `editor-state.test.ts` builds one) → `parseLayoutSave` (route args) → `saveRoomLayout` ok; the re-read has the same custom fixtures and floors. |
| › C8 R6 | Org B saves fixture `custom.2` (exists only in A) → 422 `layout_unknown_sprite`, B's `layout_version` unchanged, no `layout_fixtures` row; B saves its own `custom.1` and reads it non-blocking (two overlapping copies ok) while A's `custom.1` still blocks; org B's `getMapItemImage(…, "custom.3", "s")` → 404. |
| › C9 hidden rule (A3) | A room stored with floors `[custom.3, floor.mint]` where `floor.mint` is hidden: a resave keeping both is ok (was `layout_item_hidden` before the fix); with `custom.1` hidden and one stored copy: resave with one ok, with two → 422 `layout_item_hidden`. |
| › C10 image GET | `getMapItemImage(pool, fakeDrive, A.scope, "custom.3", "s", null)` → bytes with an org-specific ETag (fake Drive as `map-items-image.db.test.ts:51-70`); `"n"` → 404; `custom.9` (no row) → 404. |
| › C11 list limit | A fresh org (seeded library rows) plus 200 custom rows (`custom.1`…`custom.200`, distinct names, some hidden): `listMapItems(includeHidden: true)` length = `LIBRARY_ITEMS.length + 200` = `select count(*)`, all 200 custom keys present, order `lower(name) collate "C", builtin_key`. |
| › C12 writes stay closed | `updateMapItem`, `setMapItemArt`, `resetMapItem`, `setMapItemImage`, `removeMapItemImage` on `custom.1` → 404 `not_found`, row unchanged (pins A4 until SIM-140.4). |
| **`src/lib/sprites/item-spec.test.ts`** | |
| › S3 customItemSpec furniture / wall / floor | furniture → `kind fixture, layer furniture`; wall → `kind fixture, layer wall`; floor → `kind floor, layer floor`; `rotations` `[0,90,180,270]` when directional else `[0]`; `libraryKey null`; size from the row; `group "custom"`. |
| › S4 fails closed | null for: a non-custom key (`plant.x`, `custom.0`, `custom.01`, `custom.`, `custom.1.2`, `Custom.1`); kind `seat`, `chair`, `fixture`, `""`, `"__proto__"`; a floor that blocks, is directional or is not 1×1; non-boolean `blocks`/`directional` (JSON-shaped input). |
| › S5 catalogSpecs precedence | A library key row with `custom` set keeps the registry spec (`custom` ignored); a `custom.1` row with `custom` → `customItemSpec`; without `custom` → null (existing :109-113 test unchanged); a key without a row → fallback. |
| › S6 isCustomKey | Accepts `custom.1`, `custom.999999999`; refuses `custom.0`, `custom.1000000000`, `custom.01`, `xcustom.1`, `custom.1 `. |
| › S7 no registry key is custom | No `PLACEABLE_ENTRIES` key and no `REGISTRY` key starts with `custom.` (the read-path fallback can never shadow a custom row; architect R-f). |
| **`src/lib/map-items/library.test.ts`** | |
| › L1 no library key starts with `custom.` | Every `LIBRARY_ITEMS` key fails `isCustomKey` and does not start with `custom.` (ticket scope bullet 4; also enforced by `map_items_custom_key_check`). |
| › L2 list limit covers library + customMax + headroom | `MAP_ITEM_LIMITS.list >= LIBRARY_ITEMS.length + MAP_ITEM_LIMITS.customMax + 100`; `customMax === 200`. |
| **`src/lib/validate/layout.test.ts`** | |
| › V1 defer lets custom floors and fixtures through | `parseLayoutSave(body, registrySpecs, { defer: isCustomKey })` ok for fixture `custom.4`@90 and floor `custom.5`; zone out of bounds still `layout_out_of_bounds`; rotation 45 still `layout_bad_rotation`; floor cap still `invalid_request` (`floors`). |
| › V2 defer never covers seats or malformed keys | Seat sprite `custom.1` → `layout_unknown_sprite`; fixture `custom.0` → `layout_unknown_sprite`. |
| › V3 no defer = today | Same bodies without `opts` → `layout_unknown_sprite` (default unchanged); library-only bodies give identical results with and without `opts` (loop over the existing failure cases in this file). |
| **`src/app/api/rooms/[id]/layout/route.test.ts`** | |
| › RT1 a custom fixture passes the pre-check and reaches the service | Mirrors the existing "a fixture on a desk passes the pre-check" case (:148): `custom.7` fixture and floor reach `saveRoomLayout`; a `custom.1` seat sprite is 422 and the service is not called. |
| **`src/lib/validate/seat-sets.test.ts`** | |
| › SS1 custom keys are never seat-set items | `seatSetItemOk("desk", "custom.1")` and `seatSetItemOk("chair", "custom.1")` false (OQ-112). |
| **`scripts/schema-check.mjs` › 29 map items custom (SIM-140.3)** | (a) the five columns and `custom_seq` exist; (b) existing library rows have `origin = 'library'` and null custom columns, existing catalogs `custom_seq = 0`; (c) an old-shape 6-column insert (`insItem`) and an old-image `update … set name` still succeed; (d) a valid custom row of each kind is accepted; (e) refused with 23514 and the constraint name: `origin 'other'` (`map_items_origin_check`); library row `custom.1`, custom row `plant.x`, `custom.0`, `custom.01` (`map_items_custom_key_check`); library row with `kind` set, custom row with `kind` null, `kind 'chair'`, `blocks` null, `directional` null, `created_by` null (`map_items_custom_cols_check`); floor that blocks, is directional, or is 2×1 (`map_items_custom_floor_check`); `custom_seq -1` and `1000000000` (`map_item_catalogs_custom_seq_check`); (f) `map_items_seed` on an org with a custom row leaves it untouched; (g) the fixed `11 SIM-042 backfill leaves existing rows unchanged` passes. Custom inserts use a new helper (the `insItem` `extra` form takes one column only). |

## Approach
1. **Migration + README** (DB consult 1-3, 5; architect R-a). Write the SQL above. Check every CHECK expression for NULL
   (use `is not null`, `is false`; never a bare `kind in (…)`). README bullet after :187. Run locally:
   `docker compose -f compose.dev.yml up -d`, `pnpm migrate`, `pnpm migrate:smoke`, `pnpm schema:check`.
2. **`item-spec.ts` (one mapping, fail closed)** (architect R-b, security note):
   - `customItemSpec({ builtinKey, w, h, custom })`: null unless `isCustomKey(builtinKey)`, `custom` is an object,
     `custom.kind` is one of `"furniture" | "wall" | "floor"` (compare with `===`, never an object lookup),
     `typeof blocks/directional === "boolean"`, and for `floor`: `!blocks && !directional && w === 1 && h === 1`.
     Result `{ w, h, kind: kind === "floor" ? "floor" : "fixture", group: "custom", directional, rotations:
     directional ? [0, 90, 180, 270] : [0], blocks, layer: kind, libraryKey: null }`. `ItemKind` `seat`/`chair` cannot
     be produced.
   - `catalogSpecs`: `const base = registrySpecs(r.builtinKey); spec = base ? { ...base, w, h } : customItemSpec(r)`
     (registry first, so a malformed row can never shadow a library key; S5). Lookup stays `Map`-based.
3. **Server mapping** (`map-items.ts`): `customOf(r)` returns `{ kind, blocks, directional }` only for `origin =
   'custom'`; `toDto` custom branch uses `customItemSpec({ builtinKey, w, h, custom: customOf(r) })` and returns null
   when it is null (same "cannot be drawn → filtered" contract as today). Spread `custom` only on custom rows. Library
   branch untouched. `SPEC_COLS` / `specRowOf` are the save path's narrow projection of the same mapping.
4. **Layout read / save** (`layout.ts`, `save.ts`): as in the file table. Lock order unchanged (room, seats, sets,
   items `for key share` in key order); the extra `refuseNewHidden` read is a plain select after those locks.
5. **Route pre-check** (`validate/layout.ts`, route): add `opts.defer` (architect R-c option A). The save under lock
   stays the authority (`save.ts:167-174`), with no registry fallback. Option B (drop sprite checks at the route) and
   option C (catalog read in the route) rejected (error-order change for library payloads; racy duplicate read).
6. **Image GET** (`image.ts`): gate as in the file table; ETag already carries the org hash (`image.ts:181-184`).
7. **Limits** (`types.ts`): `list: 400`, `customMax: 200`.
8. **Tests** as listed; `schema-check.mjs` fix and section 29.
9. Run all Checks; `pnpm test:db` and `pnpm schema:check` locally when a DB is available (both run in CI). Record in
   the impl-log the golden files untouched (`git diff --stat` on `src/lib/**/__snapshots__/` empty).

Rules: R1 (pure mapping in `src/lib/sprites/item-spec.ts`; server imports lib; route imports lib + server; no UI
change; `pnpm check:layers`). R2 (expand-only, new file, README entry; previous image verified by schema-check §29).
R6 (every new/changed query is `orgQuery` with `org_id = $1`; specs are built only from the caller's org rows; a
foreign org's key has no row → 422; C8). R7 (no new auth code; refusals stay 404/409/422 before writes). R3 (no
config). R4 (files above). R5 (tests above; CI runs `test:db` and schema-check).

## Specialist input used
`consult-software-architect.md`:
- Adopted: F1-F11; R-a (columns, checks, `custom_seq` on `map_item_catalogs`, `lock_timeout`, seed untouched); R-b
  (single fail-closed mapping, kind derived `fixture`/`floor`, registry-first precedence, `fixedSize = floor`,
  `rotations`, `libraryKey: null`; on the DTO so clients need no change); R-c option A (`defer`), restricted to
  floors and fixtures; R-d (`refuseNewHidden` lookup from stored floor rows + submitted catalog + registry fallback);
  R-f (`customMax 200`, `list 400`, custom-prefix test over library **and** registry keys); R-g (DB-to-render test,
  nearly case for case, C1-C12); R-h (schema-check fix and new checks); rollout risk (already M-147).
- Adapted: R-a column name `layer` → kept the ticket/spec name `kind` (Assumption A1); since its values equal the draw
  layer names, the mapping is `layer = kind`. R-e `catalogItemOf(row)` for the art write paths → not used; only the
  GET gate changes (Assumption A4). R-g seat-set case moved to a unit test (SS1): the validator, not the DB, is the
  guard (F10).
- Q1 → A4 (PATCH/reset stay 404). Q2 → A1 (`kind`). Q3 → A2 (NOT NULL). Q4 → follow-up FU2. Q5 → defer.

`consult-database-optimizer.md`:
- Adopted: findings; `origin not null default 'library'` (fast default); named checks tying both directions of the
  prefix and the number format; no FK on `created_by`; `custom_seq` on `map_item_catalogs` with a range check;
  allocation note for SIM-140.4 (after the seed safety net, counter row first then items in key order); no
  `map_items_seed` redefinition; README entry; schema-check list (6); DB test list (9); rollback analysis (5).
- Rejected: the kind set `('seat','fixture','floor','chair')` — conflicts with D151 / OQ-110 / OQ-112 (custom items are
  furniture / wall / floor and never desks or chairs); the spec wins. Optional partial index
  `map_items_org_custom_idx` — not needed at ≤ 400 rows per org. High-water-mark trigger on `custom_seq` — not added
  (rows are never deleted, the PK prevents a live duplicate, SIM-140.4 allocates under the row lock; Assumption A6).
  `limit + 1` truncation logging — not added (the cap is a safety bound above the 200 limit + library; L2 pins it).
- Open questions: 1 → A2; 2 → A6; 3 → A3; 4 → A5; 5 → refused until later (OQ-112, permanent); 6 → derived from
  `kind` (no `layer` column).

## Assumptions
Each is a decision against the scope sources that Ming can confirm or change at plan approval.
- **A1 Column name `kind` (consults disagree).** Ticket scope lists `kind`; spec :778/:811 "**kind** (OQ-110)" and
  "new rows store kind, blocks and directional"; D151 "the Admin picks kind (furniture / wall / floor)". So the column
  is `kind text` with values `furniture` / `wall` / `floor` (not the architect's `layer`). The values equal the draw
  `Layer` names, so code maps `layer = kind` and `ItemSpec.kind = kind === 'floor' ? 'floor' : 'fixture'`; a column
  comment states it is not `ItemSpec.kind` or `layout_fixtures.kind`. In TypeScript it is nested as `custom.kind`
  (`CustomItemKind`), so it never collides with `MapItemDto.kind`.
- **A2 `created_by` (consults disagree).** Required (NOT NULL) for custom rows and null for library rows, plain uuid
  with no FK: it holds the creating actor's Identity `sub` (like `org_settings.updated_by`, `rooms.disabled_by`), so
  member removal never nulls it and no composite FK to `members` is needed. Not exposed in any DTO.
- **A3 List limit 400 (consults: 400 vs 500).** 77 library rows (permanent, will grow) + 200 custom (D151) = 277; 400
  leaves 123 rows of headroom for new library keys. `MAP_ITEM_LIMITS.customMax = 200` is the single constant SIM-140.4
  uses for `item_limit`; L2 fails the build if library growth eats the headroom.
- **A4 PATCH / reset / art writes for custom rows (consults disagree).** In this ticket only the image **GET** accepts
  a `custom.<n>` key (needed so an uploaded custom image draws). `updateMapItem`, `resetMapItem`, `setMapItemArt`,
  `setMapItemImage`, `removeMapItemImage` keep the `libraryItem` gate and answer 404 for custom keys (pinned by C12).
  Reason: SIM-140.4's scope owns "Existing edit routes for custom rows: no reset to library defaults; art replaceable,
  not removable" (spec :792-796), and nothing can create a custom row before SIM-140.4, so opening the writes here
  would ship unreviewed rules (removal) with no user value. This reads the ticket's "art routes gate on 'catalog row
  exists'" as the read route. Alternative if Ming prefers: also accept custom keys in `setMapItemImage` /
  `setMapItemArt` (non-null sprite) here and refuse removal with 422 `not_allowed` (~30 more lines and tests).
- **A5 Custom floors.** A custom floor is non-blocking (D151), 1×1 (spec :778) and non-directional (floor zones have no
  rotation; library floors are non-directional by definition, `item-spec.ts:127`). Enforced by
  `map_items_custom_floor_check` and by `customItemSpec` (fail closed). Wall and furniture items may block or not and
  be directional or not (OQ-110).
- **A6 Counter.** `map_item_catalogs.custom_seq` only; no trigger keeping `custom_seq >= max(n)`. Test-inserted rows
  bump it themselves (C helper). SIM-140.4 allocates `custom_seq + 1` under the catalog row lock, after
  `map_items_seed`, then locks items in key order.
- **A7 Route pre-check precedence.** For a payload with a `custom.<n>` floor or fixture, a refusal can now come from the
  save (404 / 409 `layout_stale` / 409 `layout_seats_changed` before 422) instead of a 422 at the route. Library-only
  payloads are unchanged (V3; validator goldens untouched). Seats are never deferred.
- **A8 DTO shape.** `custom` is optional and omitted on library rows, so the JSON of every existing row and every
  existing exact-equality test stays identical. No `origin` field in the DTO (presence of `custom` says it); SIM-140.5
  can add one if the page needs it.
- **A9 Future library seeds.** Custom names share `map_items_org_name_key` with library names; a future built-in
  backfill that clashes twice aborts its migration (`20261206120000_map_items_more_floors.sql:95-97`). More likely
  with 200 Admin names; noted in the README bullet for whoever writes the next library migration (follow-up FU3).
- **A10 Hotspots.** No other ticket in `IN_PROGRESS` / `REVIEW`; GAME-027 is `DONE` and touches none of these files.
  No rebase expected.
- **A11 Branch.** The session's mandated branch `claude/epic-clarke-u95zsa` is used instead of `ticket/SIM-140.3`.
- **A12 Size.** Product code about 250-300 changed lines (migration ~45, README ~12, `item-spec.ts` ~50,
  `map-items.ts` ~45, `save.ts` ~35, `validate/layout.ts` ~20, others < 10 each); `schema-check.mjs` ~120; tests
  ~550. One implement/review cycle.

Follow-ups for the orchestrator (not done here):
- **FU1** SIM-140.2 debt F1-F3 stay open (legacy `FootprintLookup` wrappers, `nextRotation`/`rotationAllowed`,
  `paletteEntries()`); untouched by this ticket.
- **FU2** (architect Q4 / F11) Check that an org switch in one tab clears the client map-item image cache
  (`src/ui/roomlayout/catalog-images.ts:24-42`, keyed `{key,dir}@version`); `custom.1@v1` exists in many orgs.
- **FU3** (A9) Next library-key migration: handle custom-name clashes in its backfill.
- **FU4** SIM-140.4 must use `MAP_ITEM_LIMITS.customMax`, allocate via `custom_seq`, map 23505
  `map_items_org_name_key` and 23514 custom checks, and decide the art-write rules for custom rows (A4).

## Blocking questions
None.

## Split proposal
None.
