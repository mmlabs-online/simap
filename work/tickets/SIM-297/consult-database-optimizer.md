**Findings**

- **Latest seed body:** `db/migrations/20261229110000_tug.sql:124-234` has 103 rows. It is the newest migration and nothing later redefines `map_items_seed`. The backfill pattern is at `:239-249`.
- **Default name would be wrong:** `library.ts:50` derives names with `mapItemName(key)`, so `scene.tet` becomes "scene tet", not "Tết corner" (spec `:920`).
- **Reset has the same problem:** `src/server/map-items/edit.ts:275` also uses `mapItemName(key)`.
- **Name clashes:** there is a unique index on `(org_id, device_type_key(name))` (`20261125200000_map_items.sql:49`). The function lowercases Vietnamese letters and collapses spaces but keeps diacritics (`20261124160000_device_types.sql:7-11`). An Admin row or custom item called "tết corner" clashes; "Tet corner" does not.
- **Key format:** `scene.tet` passes `map_items_builtin_key_check` (same file, `:29-30`). The only other `scene.` key I saw is the sign-in vignette `scene.signin`, which is not in the registry (`scripts/sprites/registry.test.ts:136-140`).
- **Limits:** jukebox, kiosk, arena, xì dách and tug limits all sit in the shared rules, `src/lib/validate/layout.ts:179-186`, counting fixtures by sprite key. There is no DB rule, except the kiosk's per-org unique index.

**Recommendations**

1. **Migration** (AC1), e.g. `20261229120000_map_items_scene_tet.sql`:
   - `set local lock_timeout = '5s'`.
   - `create or replace` the full tug body plus `(p_org, 'scene.tet', 'Tết corner', 'decor', 3, 2)`, placed after `decor.xmas.tree` and before `door`.
   - Backfill from `map_item_catalogs` with the `(built-in)` suffix and `on conflict (org_id, builtin_key) do nothing`.
   - No DDL and no ledger changes.
   - Header: pre-check for orgs with two or more rows matching `('tết corner','tết corner (built-in)')`, plus rollback and release notes.
2. **Name** (AC1): add a per-key name override in `library.ts` and use the library name in `resetMapItem`. Test that reset restores "Tết corner".
3. **Limit** (AC3): in `validate/layout.ts`, refuse more than one fixture with the scene key using `scene_limit`. If "a second scene" should cover future scenes, match the `scene.` prefix, which I recommend. No DB index, because the limit is per room, like the arena.
4. **Wire the code** into:
   - `src/lib/api/error.ts:32-36`
   - `src/lib/layout-editor/save-errors.ts:16-20`
   - `src/lib/layout-ai/compile-gate.ts:69-73`
   - `src/ui/copy/api.ts:34-39`
   - `src/ui/copy/roomlayout.ts:120-124`
   - Optionally the `src/app/dev/arena-limit` demo, for screenshots.
5. **AI** (AC5): add `scene.` to `AI_EXCLUDED_PREFIXES`, with `brief.test.ts` and `compile.test.ts` cases.
6. **Unit tests:**
   - `src/server/map-items/sql-sync.test.ts`: read the new file, add a backfill-row test, and add `scene.tet` to the `later` set (`:151-163`).
   - `library.test.ts:83-85,274`, `item-spec.test.ts:57`, `validate/layout.golden.test.ts:142` and `sprites/placement.golden.test.ts:94`: 103 to 104.
   - Add limit tests, including a route 422 and the editor's place-tool refusal.
   - Expect editor golden snapshot and atlas test updates.
7. **DB tests:**
   - `map-items.db.test.ts:740-741`: 85 to 86 and 103 to 104.
   - Add new-org, backfill-once and name-clash cases like `:359-405`.
   - Add a `scene_limit` save case in `layout.db.test.ts`, near `:860`.
8. **`scripts/schema-check.mjs`:**
   - `:1712-1744`: 103 to 104 and 102 to 103.
   - `:1767`: add `scene.tet` to `newKeys`.
   - `:7269-7270`: exclude `scene.tet`.
9. **Docs:** `db/migrations/README.md` (after `:644-653`), the `docs/art/style-guide.md` item table (near `:182`), and, if you add a sprite script, `CLAUDE.md` Commands and `loop.config.md`.

**Risks**

- **Old image:** per `tug.sql:6-7` and the README, it ignores the unknown catalog key. A placed scene is dropped on read and deleted at that room's next save. Admins should place it only after rollout, and a rollback after placement loses placements. I relied on those notes and did not re-check the old read path. No ledger rows are involved.
- **Two name clashes in one org** raise 23505 and abort the migration, so run the pre-check in production.
- **Later seed migrations** must keep this row. `sql-sync.test.ts:129-132` catches an omission.

**Open questions**

- Should the limit cover any `scene.` key (recommended) or only `scene.tet`? The error copy "A room can have only one scene." fits either.
