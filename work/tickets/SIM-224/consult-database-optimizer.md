# SIM-224 consult — database-optimizer

**Report: widening `kiosk.lottery` from 1×1 to 2×1 in the database (SIM-224 consult)**

I did not read decisions D214/D210, spec LAY-07 or GAM-03 directly. The findings below come from the ticket, migrations and code.

**Findings**
- **A placed kiosk stores no size.**
  - `layout_fixtures` stores only `sprite_key`, `tile_x`, `tile_y` and `tile_rotation`. The `w`/`h` columns (`db/migrations/20261120150000_init.sql:177-178`) are legacy and unused for tile placements. The constraint is at `20261122120000_room_tile_layout.sql:32`.
  - `findKiosk` (`src/server/lottery/kiosk.ts:28`) selects only `tile_x` and `tile_y`.
  - There is nothing to `UPDATE` in `layout_fixtures`. Widening the library row widens every placed kiosk.
- **The library row is the source of the size.**
  - `catalogSpecs` (`src/lib/sprites/item-spec.ts:219-221`) builds the spec as `{...registry, w: row.w, h: row.h}`, so the row's `w` and `h` override the registry footprint.
  - The registry footprint comes from the atlas (`public/sprites/office.json:5503`, `tiles [1,1]`, art 32×48). `pnpm sprites:pack` with 64×48 art should give `tiles [2,1]`; confirm after packing.
- **The seed function** `map_items_seed` was last redefined in `db/migrations/20261216110000_lottery_schema.sql:201-293`. The kiosk row is at line 216 and is the only row to change. `20261216120000_wardrobe_pets.sql` does not redefine it.
- **The backfill** (`lottery_schema.sql:297-307`) inserted the row once with `on conflict do nothing`.
- **No precedent.** No earlier migration changes an existing item's footprint (grep for `update map_items` and `set w` found nothing).
- **Migrator rules** (`db/migrations/README.md:7-10`):
  - Forward-only, no down files.
  - One transaction per file.
  - No `begin`, `commit` or `create index concurrently`.
  - Use `set local lock_timeout = '5s';`.
  - Document rollback in the file header and add a README entry (see the SIM-214 entry near line 420).
- **1×1 is hard-coded in two places:** `src/server/lottery/near.ts:62` and `src/lib/lottery/panel.ts:58`. `isNearKiosk` and `chebyshevToRect` (`src/lib/lottery/near.ts:9-17`) already take a rect with any `w` and `h`, so they need no change.
- **Uniqueness:** the partial unique index `layout_fixtures_org_kiosk_lottery_key` (`lottery_schema.sql:310`) is on `(org_id)` only and is unaffected.
- **Existing tests that assert 1×1** and must be updated:
  - `src/server/lottery/schema.db.test.ts:731-738`
  - `scripts/schema-check.mjs:6443`
  - `scripts/sprites/committed-atlas.test.ts:66`
  - the editor golden snapshot
  - the 1,1 rows in `compile.test.ts`, `brief.test.ts` and `test-catalog.ts`

**Recommendations**
1. **New file** `db/migrations/<timestamp later than 20261216120000>_lottery_kiosk_wide.sql`. It has three parts:
   - `update map_items set w = 2, h = 1 where builtin_key = 'kiosk.lottery' and (w, h) <> (2, 1);`
     - It covers every org, including a renamed row, because it matches on the key.
     - It is idempotent through the `where` clause.
     - It does nothing for an org with no row.
     - Consider also filtering on `origin = 'library'`, if that column exists (the db test mentions an origin column).
   - `create or replace function map_items_seed`. Copy the 85-row body from `lottery_schema.sql:201-293` verbatim and change only line 216 to `'games', 2, 1`.
   - No `layout_fixtures` update.
2. **Keep the previous image working.**
   - The old image reads the widened row and treats a placed kiosk as 2×1 for collision and blocking, with no crash.
   - It draws 32 px art in the left tile and leaves the right tile as an empty blocked tile. Its near check covers the left tile only, which is stricter, not unsafe.
   - **To verify:** that a layout save by the old image accepts a `fixedSize` kiosk whose row is 2×1 against registry `tiles [1,1]`. I did not check the map-items service for this.
3. **Overlap:** keep it, as the ticket says. Add no constraint and no move.
   - **Risk:** a kiosk on a room's last column would have its right tile outside the room, and a later layout validation or save could fail. I did not find where room bounds are checked in `src/lib/validate/layout.ts`.
   - Decide whether the migration shifts such a kiosk left, or the save path tolerates it. This needs an answer before the plan is approved.
4. **Position cache:** widening changes the walk grid, but `rooms.layout_version` is not touched. `memberTile` (`src/lib/lottery/near.ts:23`) keys in-memory positions on that version. Bumping `layout_version` for rooms that hold a kiosk is optional. Without it, a few members may stand on the newly blocked tile until their next move.
5. **Server code:**
   - Add `w` and `h` to the `Kiosk` type and to `findKiosk`. Prefer `join map_items m on m.org_id = f.org_id and m.builtin_key = f.sprite_key`, which keeps it R6-scoped. Alternatively, import a constant from `src/lib/sprites/kiosk.ts`.
   - Use `{x, y, w, h}` at `near.ts:62` and `panel.ts:58`.
   - The kiosk cannot be rotated (the golden snapshot shows `layout_bad_rotation`), so there is no w/h swap to handle.
6. **Tests (`pnpm test:db`).** Extend the "kiosk (db)" block in `schema.db.test.ts` (it has a `seed(orgId)` helper):
   - A fresh `map_items_seed` gives 2×1.
   - An org seeded at 1×1, then migrated, gives 2×1. Run the migration SQL twice and expect no change the second time.
   - A placed kiosk keeps `tile_x` and `tile_y`, with no error even when a neighbour overlaps.
   - Other orgs and other items are unchanged. `whiteboard` stays at 2×1.
   - Unit tests: `isNearKiosk` with `w` 2 from both sides at reach 2 and 3. Also a `too_far` case for the right tile in the buy or near tests.
7. **Docs and checks:**
   - Update `scripts/schema-check.mjs:6443` and `schema.db.test.ts:731`.
   - Add a README entry with a rollback note: a later `update` back to 1×1 plus the old seed body.
   - `pnpm schema:check` must pass.

**Open questions**
- Is a placed kiosk on a room's last column in scope, and if so how is it moved?
- Does the old image's layout save accept a 2×1 row against registry `tiles [1,1]`?
- Does the packed atlas give `tiles [2,1]` and the correct footprint in the editor palette?
