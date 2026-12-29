**Findings** (differences from SIM-297 only)
- **Seed:** copy `db/migrations/20261229120000_map_items_scene_tet.sql:20-131`, the newest. Add `(p_org, 'scene.tet.bench', 'Tết bamboo bench', 'decor', 3, 2)` after `scene.tet` (:47), and copy the backfill (:136-146). That gives 105 rows. `sql-sync.test.ts:17` finds the newest seed itself.
- **Already generic:** `scene_limit`, its copy, the `scene.` AI exclusion and reset (`edit.ts`). Only `SCENE_KEYS` (`scene.ts:9`) and the name/fixed-size maps (`library.ts:22-42`) need the key.
- **Sit:** add `"scene.tet.bench": { dir: "s" }` (`sit-spots.ts:15`). The whole item draws behind front-row sitters (`placement.ts:949-975`), so no bench art can cover their legs.
- **Middle spot:** reachable only from the tile south of it; its sides are sit spots and its back is blocked (`walk-path.ts:76-80,188-201`). On a room's bottom row the client says unreachable, though the server accepts it (`walkTarget` only).
- **Old image:** positions are memory-only (`server/realtime/positions.ts:8`), so a restart clears all sitters. A later `sit: true` on a tile the old image sees as free gets 422 (`positions.ts:186`). An old tab cannot seat remote sitters and drops the override (`remote.ts:94-105`). The next layout save deletes the bench (`save.ts:220`).

**Recommendations**
- **Migration** (AC1): new file sorting after `…120000`, README entry, header pre-check for `('tết bamboo bench','tết bamboo bench (built-in)')`, "ế" in NFC.
- **Counts:** 104→105 in `library.test.ts:83-85,289`, `item-spec.test.ts:56-57`, `placement.golden.test.ts:93`, `layout.golden.test.ts:141`, `map-items.db.test.ts:789` (:788 86→87). Fixtures 78→79 (`library.test.ts:94`).
- **Lists:** `sql-sync.test.ts:150-165` (plus a bench backfill test), `sit-spots.test.ts:62`, `scene.test.ts`, `registry.test.ts:86,144-146`, `placeholders.test.ts:49`, `placeholders.mjs:463`.
- **Atlas:** new `atlas-before-sim-300.json`; add `SIM_300_KEYS` to `committed-atlas.test.ts:129,991,1296,1325,1361,1413,1446` and the SIM-297 case (:1476). Do not copy the transparent-front-row assertion.
- **schema-check.mjs:** :1712-1744 (104→105, 103→104), bench check beside :1747, `newKeys` :1777, exclusion :7279.
- **New cases** (copy SIM-297's): library, item-spec, palette, validate (tet + bench, two benches), place-tool, brief, compile, `map-items.db` (new org, backfill twice, clash), `map-items-edit.db`, `layout.db`.
- **Three people**, `positions.db.test.ts`, like `sofaWorld` (:321) with a free row south and a third R1 member (`world()` has two):
  - all three sit concurrently; list shows three `sit: true`
  - taking a held spot gives 409 `spot_taken`; a back-row tile gives 422
  - changing spot frees the old one
  - saving without the bench drops all three; then `sit: true` gives 422
- **Old-image unit test** (`walkGrid`): specs returning null for the key leave no sit spots and six free tiles.

**Risks**
- Rollback loses bench placements at the next save; place only after rollout.
- A bench with its front against a wall or furniture has unusable spots.

**Open questions**
- None blocking. Default for the unreachable middle spot: accept, as with other sittable items.
