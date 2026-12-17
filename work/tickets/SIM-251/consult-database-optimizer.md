# Consult: database-optimizer (SIM-251)

**Answer: making the existing `sofa` row directional needs no DB change and no migration.** The `directional` flag for library rows is not stored in the DB.

**Findings**
- `map_items` library rows hold only key, name, group, w, h, hidden and the art columns (`db/migrations/20261125200000_map_items.sql:6-47`). `map_items_seed` inserts only `(p_org, key, name, group, w, h)`; the sofa row is `(p_org, 'sofa', 'sofa', 'sofa', 2, 1)`, repeated in every redefinition, latest in `20261217200100_map_items_xmas.sql:60`.
- The `directional` column was added later (`20261207120000_map_items_custom.sql:14`). It is NULL for library rows, enforced by a check (`:27-28`). The README states "all null for library" (`db/migrations/README.md:195`).
- Library `directional` is derived in code from the sprite registry:
  - `src/lib/map-items/library.ts:33-43` takes it from `spriteInfo()`.
  - `src/lib/sprites/item-spec.ts:75-84` marks a base key directional once any `<base>.<dir>` frame exists in `keys.json`.
  - Today `sofa` (`keys.json:3454`) has `dir:null`. Registering `sofa.e` and `sofa.w` flips it to directional automatically, and `LIBRARY_ITEMS` stays name `sofa`, group `sofa`, 2x1.
- `resolveFrameKey` (`src/lib/sprites/frame-key.ts:8-12`) falls back to the plain `sofa` frame when no `sofa.s` or `sofa.n` frame exists. So rotation 0 keeps the current art and footprint, and 180 would also draw the south art. No `sofa.s` frame is needed.
- Rotation is already stored per placed fixture: `layout_fixtures.tile_rotation` is checked to be 0, 90, 180 or 270 (`20261122120000_room_tile_layout.sql:32-34`). Existing sofas are rotation 0 and are unaffected.
- The footprint comes from the frame's `tiles` (`item-spec.ts:92-96`). `sofa.e` and `sofa.w` in `keys.json` must declare tiles `[1,2]`.
- The sql-sync test (`src/server/map-items/sql-sync.test.ts:106-109`) compares the newest `map_items_seed` body to `LIBRARY_ITEMS` on key, name, group, w, h. With no row change it stays green and no new migration is needed.
- If a new library key is added instead (for example `sofa.vertical`):
  - It needs a forward-only migration that redefines `map_items_seed` and backfills existing orgs. The pattern is `20261217200100_map_items_xmas.sql`, which has a seed redefinition plus a backfill of the new rows.
  - It also needs a new frozen-key block and backfill test in `sql-sync.test.ts`, and the "minus later keys" set at `:128-135` must be extended.
  - `library.test.ts:42,52,149` hard-code 89 rows and 65 fixtures.
  - The AI catalog fixture `src/lib/layout-ai/test-catalog.ts:58` would also change.
  - This is more work, and the sofa would be split into two items.
- `sit-spots.ts:15-18` has `sofa: { dir: "s" }`. Changing it to `{ dir: "rotation" }` makes `sitSpotsOf` produce an east-column spot for rotation 90 and a west-column spot for 270. This relies on the `fw`/`fh` the caller passes already being the rotated footprint (the function comment says so), and the 90/270 frames carry that footprint. The chair.public precedent works the same way. The 0 case is unchanged.
- The south sofa's sit row would still be the bottom row. For a rotated resized sofa (OQ-123), the footprint rule at `:36-42` is already generic.

**Recommendations**
1. Choose "existing `sofa` becomes directional via registry frames" and ship no migration. The ticket's "only if the chosen design needs it" applies, so say so in the plan. This also avoids LAY-07 phase 3's rule that `directional` is fixed after creation, since it concerns Admin-made items. Library rows have no stored flag.
2. Make N refused. `rotations.ts:5-16` has the precedent: `NS_ONLY` limits `clock.wall` and `screen.projector` to rotations [0,180]. Add a similar set so `sofa` allows [0,90,270] and `allowedDirs` gives `["s","e","w"]`.
   - `nextRotation` (`rotations.ts:22-25`) must skip 180. Today it steps by 90 and only special-cases NS_ONLY, so the editor turn order needs a case for this.
   - `draft.ts:249` and the validator use `rotationAllowed`, so that is where the refusal comes from.
3. Set `SIT_RULES.sofa` to `{ dir: "rotation" }`. Add unit tests for rotations 0, 90 and 270 on a 2x1 sofa, plus a resized sofa.
4. Update the spec text in LAY-07 *Sittable items*, and the stale `sit-spots.ts:12-13` comment.
5. Check the DB tests `pnpm test:db` and `pnpm schema:check` only as a sanity run. `schema:check` has nothing to verify for this change.

**Risks**
- Rollout, previous image: the old image treats `sofa` as non-directional, so a saved layout containing `sofa` at rotation 90 or 270 would fail its layout validation (rotation must be 0) or render the horizontal art. The DB is safe, since `tile_rotation` accepts 90 and 270 for every fixture. The risk is a rollback after an Admin places a vertical sofa. Consider this acceptable, and note it in the plan.
- Per-org custom art: `art.ts:18-22` uses per-direction slots only for directional items. A library sofa row with art overrides (the `art_*_sprite` / `art_*_drive_file_id` columns) would now expose the e and w slots. Check how `art_s` is used for a non-directional item and whether the row-level art checks need all four directions. The library sofa row's art columns are NULL by default, so nothing breaks.
- Test fixtures that list library or palette entries (palette tests, AI catalog `test-catalog.ts:58` `hidden:true`, golden tests) may assert `directional:false` for `sofa`.
- The layout-AI `brief.ts` and `compile.ts` read `spec.directional` and `rotations`. A vertical sofa becomes available to the AI generator for free, but it would use the "facings" list including n unless `allowedDirs` is updated, so item 2 above covers it.

**Open questions**
- Is it acceptable that a mixed rollout (old image running after a vertical sofa is placed) rejects or renders those layouts wrongly? The usual expand-then-contract argument covers the DB but not the code.
- Does the ticket want N refused outright (my recommendation) or falling back to the south art?
- Does the packer need `sofa.e` and `sofa.w` registered in `keys.json` before `--export`, as the ticket notes? Yes, per the ticket, since the packer errors on unknown keys.

Files: work/tickets/SIM-251/ticket.md, db/migrations/20261125200000_map_items.sql, db/migrations/20261207120000_map_items_custom.sql, db/migrations/20261217200100_map_items_xmas.sql, src/lib/map-items/library.ts, src/lib/sprites/item-spec.ts, src/lib/sprites/frame-key.ts, src/lib/sprites/rotations.ts, src/lib/sprites/sit-spots.ts, src/server/map-items/sql-sync.test.ts
