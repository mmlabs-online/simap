# Security review — SIM-300

## Attempt 1

**No 🔴 or 🟡 findings.** Two 💭 notes, neither needing a change in this ticket. This was a static read; I ran no tests, SQL or build.

### Findings

💭 **`src/server/positions/positions.ts:179` (existing behaviour): the server does not check that a tile can be walked to.**
- `walkTarget` checks that the destination is a real sit spot, not that a path leads to it. A checked-in member who posts directly to the API can take the middle bench place even when the tile in front of it is blocked. The impl-log (G2) says that place is reachable only from there.
- Impact is cosmetic: it is still a real bench spot, in the member's own room, one person per tile. The same applies to every free tile and sofa today.
- Fix: none here. If Ming wants it enforced, make it a separate ticket that adds a path check on the server.

💭 **`db/migrations/20261229130000_map_items_scene_tet_bench.sql:138-148` (same pattern as SIM-297): small race for a brand-new org.**
- If an org's first seed runs with the old function body and is still uncommitted when the backfill reads `map_item_catalogs`, that org misses the bench row. `map_items_seed` will not add it later, because the catalog row already exists.
- Impact: the bench is missing from that org's palette, and a save containing it gets 422 `layout_unknown_sprite`. No data exposure.
- Fix: none needed in the file. After the deploy, this should return no rows; if it does, re-run the idempotent backfill insert:
  `select c.org_id from map_item_catalogs c where not exists (select 1 from map_items m where m.org_id = c.org_id and m.builtin_key = 'scene.tet.bench');`

### What I checked

**Migration**
- I compared the seed body by reading it against the SIM-297 file. The only difference is the added `scene.tet.bench` row; signature, `on conflict` handling and the `if found` guard are unchanged.
- It is the newest file that defines `map_items_seed`, so no later migration overrides it.
- The backfill takes `org_id` from `map_item_catalogs`, and the name-clash lookup is limited to the same org. It only inserts, and re-running adds nothing.
- A double name clash aborts the migration rather than skipping silently. The pre-check query in the header covers that case, so run it before the production deploy.

**Who can hold a bench spot**
- *Not on the bench:* the server works out the spots from the saved layout. Only the three front-row tiles count as sit spots, and the back row is refused as `position_invalid`. The client's `sit` flag cannot override this: a mismatch gives 422.
- *Another room:* refused with 422 `not_checked_in_here`, because the active check-in must be in that room.
- *Another org:* the room, member and check-in queries are all scoped by the token's org, and the position store and grid cache are keyed by org and room.
- *Two people on one spot:* the check and the store run with no `await` between them, so the second gets 409 `spot_taken`. This relies on positions living in one process's memory, as today.
- *Bench removed or moved:* old positions are re-checked against the new layout on the next read or sit, and invalid ones are cleared.

**`scene_limit` on save**
- It is enforced twice on the server: in the route (`src/app/api/rooms/[id]/layout/route.ts:36`, Admin only) and again inside the save transaction (`src/server/layout/save.ts:175`).
- It counts both scene keys together, so corner plus bench and two benches are both refused with 422.
- `defer` skips only `custom.<n>` sprite checks, not the count.

**Library:** the bench is fixed size (`src/lib/map-items/library.ts:33`), so an Admin cannot resize it to create more sit spots.

**AI generator:** the `scene.` prefix is excluded on the library key, not the Admin-editable name or group (`src/lib/layout-ai/brief.ts:23-42`), so renaming the item does not bypass it.

**Dev page**
- `src/app/dev/tet-scene/page.tsx:5` loads the demo only when `NODE_ENV === "development"`; otherwise it calls `notFound()`. The page test covers production and test mode.
- `BenchDemo` is imported only by `TetSceneDemo`, uses fixture data and a stub API that always returns 404, and contains no secrets.
- I did not inspect a production bundle.

**Art script:** `scripts/sprites/tet-bench.mjs` has no network calls or subprocesses (searched, not read in full).

### Follow-ups
None required beyond the two optional notes above.
