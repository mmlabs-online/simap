# Consult — database-optimizer — SIM-140.3 (2026-12-07)

## Findings (SIM-140.3 DB consult, read-only)

- Table today: `db/migrations/20261125200000_map_items.sql:6-49`. PK `(org_id, builtin_key)` (:28). Key check `^[a-z0-9]+(\.[a-z0-9]+)*$`, <=100 chars (:29-30), so `custom.<n>` already passes it. Name uniqueness is the unique index `(org_id, device_type_key(name))` (:49). There is no `kind`, `blocks` or `directional` column. `kind`/`directional` are derived from the library registry in `toDto` (`src/server/map-items/map-items.ts:40-62`).
- FKs `(org_id, sprite_key) -> map_items(org_id, builtin_key) on delete restrict` exist on `seats` and `layout_fixtures` (:150-152) and on `seat_sets` (`20261203120000_seat_sets.sql:25-27`). They already give the R6 cross-org refusal for placements, so a custom key of another org fails with 23503 or is refused by the catalog lookup.
- Drop points that need custom support:
  - `toDto` returns null for non-library keys (`map-items.ts:41-42`). `listMapItems` then silently filters those rows out (:78).
  - `catalogSpecs` returns null for any key without a registry spec (`src/lib/sprites/item-spec.ts:172-173`). The `custom?` input is typed but ignored.
  - Layout read passes only `{builtinKey, w, h}` (`src/server/layout/layout.ts:212-215`).
  - Layout save selects only `builtin_key, w, h, hidden` and builds specs from that (`src/server/layout/save.ts:155-170`).
  - The layout read `LayoutItem` list also goes through `toDto` (`layout.ts:226-227`).
  - Art routes gate on `libraryItem(key)` at `src/server/map-items/image.ts:68,140,195` and `edit.ts:175,235,269`.
  - The seat-set paths use `libraryItem` at `src/lib/validate/seat-sets.ts:69` and `src/lib/seat-sets/art.ts:44`. Check whether custom keys should be accepted there, or explicitly refused until a later ticket.
- `MAP_ITEM_LIMITS.list = 200` (`src/lib/map-items/types.ts:10`), applied as `limit` in `map-items.ts:75`. The seed currently inserts 77 library rows, so 77 + 200 = 277.
- `schema-check.mjs` inserts non-library keys such as `x.size` with only the basic columns (:1132), so those inserts must keep working with `origin` defaulting to `library`. It also compares whole `select *` row snapshots (:151, :1024), which new columns will change. It lists tables at :295.

## Recommendations

1. **Migration (new file, forward-only, no begin/commit, no concurrently, per `db/migrations/README.md:6-16`).**
   - `alter table map_items`:
     - `add column origin text not null default 'library'`. On PG 11+ this is metadata-only, and the old image's inserts (the seed) still work.
     - `add column kind text null`
     - `add column blocks boolean null`
     - `add column directional boolean null`
     - `add column created_by uuid null`
   - Named checks:
     - `map_items_origin_check`: `origin in ('library','custom')`.
     - `map_items_custom_key_check`: `(origin = 'custom') = (builtin_key ~ '^custom\.[1-9][0-9]{0,8}$')`. This ties both directions and fixes the number format. Note it means a library row can never use the `custom.` prefix, which supports the lib test that no library key starts with `custom.`.
     - `map_items_custom_cols_check`: `origin = 'custom'` requires `kind in ('seat','fixture','floor','chair')`, `blocks`, `directional` and `created_by` not null. `origin = 'library'` requires `kind`, `blocks`, `directional` and `created_by` all null. This matches "null for library rows, required for custom rows" and keeps library rows unchanged.
   - `created_by`: use a plain uuid with no FK. Members are removable (`20261202120000_member_removal.sql`), and an FK needs `unique(org_id,id)` plus a composite FK. If you want an FK, make it `(org_id, created_by) -> members(org_id, id) on delete set null`, which needs the column to be nullable for custom rows and so conflicts with "required". Prefer no FK and a "may be null after member removal" rule, or drop `created_by` from the required set.
2. **Never-reused counter.** Add a column on the existing per-org row `map_item_catalogs` (`:52`): `custom_seq integer not null default 0`. Allocate it with `update map_item_catalogs set custom_seq = custom_seq + 1 where org_id=$1 returning custom_seq`. This row lock also serialises concurrent creates, the same pattern as `rooms.seat_counter` (D30, README:32). It is never decremented, so a deleted `custom.n` is never reused. This ticket only adds the column, and 140.4 does the allocation. An org with no catalog row cannot allocate, so allocate after the `map_items_seed` safety net (`save.ts:142`). Add `check (custom_seq between 0 and 999999999)` to match the key regex.
   - A DB-level guard is worth adding: a trigger or check that `custom_seq >= max(n)`. It is not strictly needed, because the test-inserted rows in 140.3 bypass the counter, so the test should bump `custom_seq` itself. Document this.
3. **Indexes.** The PK `(org_id, builtin_key)` already serves the list and the save lookup. A partial index for the per-org cap count is optional: `create index map_items_org_custom_idx on map_items (org_id) where origin = 'custom'`. It is cheap, `org_id` leads (R6), and it makes the 200-cap count in 140.4 cheap. Skip it if 140.4 counts via the counter. No new unique index is needed, because the name uniqueness index already covers custom names. Note that a custom name clashing with a library name is a 23505 on `map_items_org_name_key`, and 140.4 must map it.
4. **R6.** All new reads stay under `orgQuery` with `org_id = $1`. Extend `COLS` (`map-items.ts:34`) with `origin, kind, blocks, directional` (never a Drive id) and add them to the save-path select (`save.ts:163`). Build `catalogSpecs` rows with `custom` populated from the columns when `origin = 'custom'` (the layer comes from the kind: floor goes to the floor layer, etc.), and from the registry when `origin = 'library'`. The `catalogSpecs` branch should key off `custom` being present, not off a registry miss. A custom key requested from another org has no catalog row in the caller's scope. `save.ts:167-173` then gives `layout_unknown_sprite` (422), which is the correct refusal (R7: it is a domain refusal, not 403).
5. **Rollback/compat with the previous image.**
   - New columns are all nullable or defaulted. The old image's seed (`map_items_seed`) inserts only the six existing columns with `on conflict do nothing` and still works.
   - Do not redefine `map_items_seed` in this ticket. If you must, keep the insert list unchanged. The seat-set README warns against redefining it (README:124).
   - The old image's `toDto` drops custom rows from list and layout read. The layout save (delete-all and re-insert, `save.ts:216-219`) would drop custom fixtures on an old editor, but the FK `on delete restrict` is not hit, because the fixtures are deleted rather than the items. This confirms the architect's "live one release before 140.4" rule. Nothing can create custom rows until 140.4, so the window is safe.
   - Layout read on the old image drops rows from `resolveLayout` for unknown keys (per `layout.ts:212`), which is acceptable.
   - Add a README entry in `db/migrations/README.md` after line 71 describing the columns, the checks, the counter, and the rollback note.
6. **`pnpm schema:check` (`scripts/schema-check.mjs`).** Extend it with these checks:
   - New columns exist.
   - A library row with `kind` set is refused (23514 `map_items_custom_cols_check`).
   - A `custom.1` row with `origin='library'` is refused, and a non-custom key with `origin='custom'` is refused (`map_items_custom_key_check`).
   - A custom row missing `directional` is refused.
   - `custom.01` and `custom.0` are refused.
   - A custom row is not purged by the seed.
   - Update the `select *` snapshot comparisons (:151, :1024) if they now include the new columns.
   - An "old shape" insert (6 columns, as `insItem` at :1132) still succeeds.
7. **List limit.** The limit is a safety cap, not pagination. Set `MAP_ITEM_LIMITS.list` to 400, or 500 if you want more headroom: 77 library rows now, more later (they are permanent once released), plus the 200 custom cap (D151). Keep it as one constant shared with the 140.4 cap. Cross-check any UI or test that assumes 200: grep `list` and `200` in `src/ui/mapItems` and the tests. Add a DB test with 77 + 200 rows that asserts all 277 are returned in order. The `order by lower(name) collate "C", builtin_key` stays valid. A truncated list would silently hide items, so consider fetching `limit + 1` and logging when it is exceeded.
8. **Art routes.** Gate on "catalog row exists for `(org_id, key)`" (use `orgQuery` and `for key share` where it writes). Keep the library-only behaviours (reset to default sprite, size locks via `lib.fixedSize`) behind `origin = 'library'`. For custom rows, a row without art should be treated as undrawn, because `art_*_sprite` is a nullable sprite name. Decide what a custom row with all art null renders as: the constraint at `:34-38` only validates when the value is non-null.
9. **Tests.**
   - A lib test iterating `LIBRARY` keys and asserting none start with `custom.`.
   - DB tests (`pnpm test:db`): a custom row inserted by the test is listed, its fixture saves, reads, walks (with `blocks = true`) and draws. A custom key from another org is refused.
   - Unit test `catalogSpecs` with `custom` set: a `blocks` flag respected, and a custom row shadowing no registry key.

## Risks
- A custom row reaching the old image's `toDto` is silently filtered, not a crash. The hazard is the old editor's delete-all and re-insert in `save.ts:216-219`, which loses custom fixtures. This is the architect R-I reason for the one-release gap, so make sure 140.4 stays gated on it.
- The never-reused counter on `map_item_catalogs` depends on every new org having a catalog row. A late-seeded org needs the `map_items_seed` safety net first.
- The expression check `(origin='custom') = (key ~ ...)` makes any future library key beginning `custom.` impossible. That is intended, but document it.
- The existing 5-minute-long `for key share` lock in save and a counter row update in 140.4 both touch catalog rows: keep lock order consistent (counter row first, then items by sorted key) to avoid deadlocks.
- A catalogs row lock for the counter serialises all custom creates per org. That is acceptable at this volume.
- A custom item name clashing with a library name hits 23505 (`map_items_org_name_key`). The seed backfills in the migrations use a " (built-in)" suffix, and a custom name could one day collide with a future new library key. A future library-key backfill that hits a second clash aborts the migration (`20261206120000_map_items_more_floors.sql:96-97`). With 200 admin-made names this risk rises, so it should be raised in the plan.

## Open questions
1. Should `created_by` have an FK to `members`, or be a plain nullable uuid that survives member removal? (I recommend plain, with a null allowed after removal, and the check requiring it only at creation.)
2. Counter: column on `map_item_catalogs` (recommended) or a separate table? Is a counter high-water-mark guard trigger wanted, or is trusting the creator in 140.4 enough?
3. List limit: 400 or 500?
4. `kind` set: is `chair` allowed for custom items, and are `floor` items allowed to be `directional`? (This affects the check constraint.) Is `blocks` meaningful for floor/chair kinds?
5. Do seat-set shape keys (`validate/seat-sets.ts:69`, `seat-sets/art.ts:44`) accept custom keys in this ticket, or explicitly refuse them until later?
6. Should the layer for custom items come from the kind only, or does the plan want a `layer` column? (I assumed it is derived from the kind, since the scope lists no `layer` column.)
