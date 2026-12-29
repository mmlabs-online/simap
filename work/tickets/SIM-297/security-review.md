## Attempt 1

**Security review SIM-297, attempt 1: no 🔴, no 🟡. Three 💭 notes; none blocks PASS from the security side.**

This was a static read only. I ran no tests or checks and did not view the git diff. I compared the seed bodies by reading them.

### Findings

💭 **1. `scene_limit` counts keys, not artwork** (CWE-840, cosmetic, Admin only)
- **Where:** `src/lib/map-items/art.ts:25-36`, `src/lib/validate/layout.ts:189`
- **Risk:** `spriteAllowedFor` accepts any placeable frame of a catalog group. An Admin can therefore set the `scene.tet` frame on another fixture of at least 3 x 2, such as a `custom.<n>` item, and place several. They look like scenes but don't count toward the limit. No data or privilege is affected, and the kiosk, arena, xì dách and tug keys are limited by key in the same way.
- **Fix, only if the spec means the look and not the item:** refuse `isSceneKey(frameKey)` in `spriteAllowedFor` unless the item is that scene.

💭 **2. Small backfill race for an org being seeded during the migration**
- **Where:** `db/migrations/20261229120000_map_items_scene_tet.sql:136-146`
- **Risk:** If a transaction runs the old seed body and commits after the backfill takes its snapshot, that org never gets the `scene.tet` row. The seed only runs once per org. The effect fails closed: placing the scene there gives 422 `layout_unknown_sprite`. The SIM-290 backfill has the same pattern.
- **Fix:** none needed in this ticket. After deploy, check that this returns no rows:
  `select org_id from map_item_catalogs c where not exists (select 1 from map_items m where m.org_id = c.org_id and m.builtin_key = 'scene.tet')`

💭 **3. A double name clash aborts the migration**
- **Where:** same file, lines 7-11 and 133-135
- **Risk:** An org that already has both "Tết corner" and "Tết corner (built-in)" raises 23505 and blocks the deploy. This is deliberate, fails safe and is documented in the header.
- **Fix:** run the header's pre-check query on production before deploying.

### Checked, no issue
- **Seed body:** all 103 rows of `20261229110000_tug.sql` are present and unchanged, and `scene.tet` is the only addition (104). `sql-sync.test.ts:130-132` also compares the latest seed with `LIBRARY_ITEMS`.
- **Migration safety:** it changes no tables or constraints and updates or deletes no existing row. The ledger trigger and checks from SIM-290 are not touched.
- **Org scoping:** the backfill takes `org_id` from `map_item_catalogs`, and its name-clash check is limited to the same org. `on conflict (org_id, builtin_key) do nothing` makes a re-run safe. `device_type_key` folds the "ế" in "Tết", so differences in case are caught.
- **`src/server/map-items/edit.ts`:** queries go through `orgQuery` with `org_id = $1` and bound parameters. Reset takes the name from the server-side library, not from input. Resizing the scene is refused with 422 `item_fixed_size`.
- **`scene_limit` on the server:** it is enforced twice, in `parseLayoutSave` (`src/app/api/rooms/[id]/layout/route.ts:36`) and again under the room row lock before any write (`src/server/layout/save.ts:175-181`). `baseVersion` plus the lock stops two concurrent saves from combining. `save.ts` is the only non-test code that inserts into `layout_fixtures`. The PUT route needs the `admin` tier.
- **R7:** `scene_limit` is a 422 domain refusal, not a late 401/403. The `error.ts` change only adds the code and exposes no internal detail.
- **AI layout:** `scene.` is excluded in `brief.ts:23-28`, so `scene.tet` is not offered to the model. If the model names it anyway, the "every key is visible" gate in `compile-gate.ts:158-160` refuses it. `scene_limit` maps to `limit`.
- **`/dev/tet-scene`:** the demo is imported only when `NODE_ENV === "development"`; otherwise the page calls `notFound()`. `page.test.tsx` covers production and test mode. The demo uses only made-up data and calls no org API. The changed `/dev/arena-limit` page has the same guard.
- **Secrets:** none in the files I read.

### Follow-ups (out of scope)
- None beyond the optional art rule in note 1.
