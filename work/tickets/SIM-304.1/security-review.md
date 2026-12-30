# Security review: SIM-304.1

**Security review SIM-304.1: no blockers, no should-fix.** Static read only: I had no `git diff` and ran no tests.

**Findings**
- 🟢 **Retired table:** `src/server/layout/save.ts:302,318-319` refuses more copies than the room stores (`layout_item_hidden`), under the room lock. The Admin-only PUT never passes `offered` (`src/app/api/rooms/[id]/layout/route.ts:38,42`), and `save.ts:230` is the only fixture insert in non-test server code.
- 🟢 **Two tables:** `src/lib/validate/layout.ts:185` counts both keys together. It runs at parse and again under the lock (`save.ts:177`).
- 🟢 **Old rooms:** saving, moving and swapping an old table are covered in `src/server/layout/layout.db.test.ts:952-988`. A room already holding two must drop one (existing rule).
- 🟢 **Custom art:** refused for the set in `src/server/map-items/edit.ts:237` and `image.ts:71,143`, through `src/lib/map-items/art.ts:23-32`.
- 🟢 **Names:** plain React text (`src/ui/roomlayout/XidachNames.tsx:81,89`), no raw HTML. Tags need an existing follower (`RoomMap.tsx:1105`), so they reuse names already on this map. Round names come from the room read, gated by org and room visibility (`src/server/xidach/read.ts:75`). The spec has no hidden presence (`docs/spec-v1.md:2038`).
- 🟢 **Dev pages:** `src/app/dev/xidach/map/page.tsx:10,25` and `src/app/dev/gaming/page.tsx:23,40` return 404 outside development.
- 🟢 **Secrets:** none matched a pattern search of the touched source folders; docs and screenshots not searched.

**Follow-up (release, not security)**
- 💭 An org without the `table.xidach.large` catalog row might be unable to place either table. Run query 2 of M-302 before release, as planned.
