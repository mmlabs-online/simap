## Attempt 1 — 2026-12-29

Branch `claude/beautiful-maxwell-pskw4c` (origin/main has no newer commit). Plan defaults G1 to G5.

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261229120000_map_items_scene_tet.sql` (new, High path) | AC1: seed body with 104 rows and the backfill row |
| `db/migrations/README.md` | Migration convention |
| `scripts/sprites/tet-scene.mjs` (new), `scripts/sprites/tet.mjs` | AC4: art and review sheet; `canvas` and `paintBranch` are now exported (no pixel change) |
| `assets/art/export/scene.tet.png`, `public/sprites/office.{png,json}` | AC2, AC4: export and `pnpm sprites:pack --keep-atlas` (894 frames) |
| `src/ui/announcements/officeScene.ts` | Atlas version and moved prop positions after the re-pack |
| `scripts/sprites/placeholders.mjs` | Placeholder for the new key, front row empty |
| `scripts/sprites/fixtures/atlas-before-sim-297.json` (new) | Frame digests taken before `keys.json` changed (893 frames) |
| `src/lib/sprites/scene.ts` (new), `keys.json`, `src/lib/map-items/library.ts` | AC1, AC3: key, registry entry, name "Tết corner", fixed size |
| `src/server/map-items/edit.ts` | Reset restores "Tết corner" |
| `src/lib/validate/layout.ts`, `src/lib/api/error.ts`, `src/lib/layout-editor/save-errors.ts`, `src/lib/layout-ai/compile-gate.ts`, `src/ui/copy/{api,roomlayout}.ts` | AC3: `scene_limit` |
| `src/lib/layout-ai/brief.ts` | AC5: `scene.` excluded |
| `src/app/dev/tet-scene/*` (new), `src/app/dev/arena-limit/page.tsx` | Screenshots without a sign-in |
| `scripts/schema-check.mjs` | 104 rows, new key, check of the name in an older org |
| `package.json`, `CLAUDE.md`, `docs/art/style-guide.md` | Art command and inventory |
| `work/tickets/SIM-297/screenshots/*.png` | PR screenshots |

### Tests added / changed
- New: `src/lib/sprites/scene.test.ts`, `scripts/sprites/tet-scene.test.ts`, `src/app/dev/tet-scene/page.test.tsx`.
- New cases: `library`, `item-spec`, `sql-sync`, `palette`, `layout` (validate), `place-tool`, `save-errors`, `brief`, `compile`, `placement`, layout `route`, `map-items.db`, `map-items-edit.db`, `layout.db` tests; two cases in `committed-atlas`.
- Updated: counts in `library`, `item-spec`, golden tests, `map-items.db`; key lists in `registry`, `placeholders`, `committed-atlas`.
- Snapshots (editor, placement, layout goldens): additions only (111 lines added, 0 removed).

### Checks (actual output summary)
- typecheck: `pnpm typecheck` exit 0; `pnpm check:layers` "2887 files, no violations".
- format:check: exit 0, "All matched files use the correct format."
- test: exit 0, 1125 files passed, 1 skipped; 12288 tests passed, 7 skipped.
- build: `pnpm build` exit 0.
- test:db: exit 0, 116 files, 2054 tests passed.
- schema:check: exit 0, "schema check ok".
- Database: Docker daemon not available, so a throwaway local PostgreSQL 16 (UTF-8, port 5433) was used; `compose.dev.yml` and CI use 17. A first cluster made without a UTF-8 locale failed diacritic tests; the results above are from the UTF-8 cluster.

### Screenshots (`work/tickets/SIM-297/screenshots/`)
- `review-sheet.png` (1x, 2x, 4x on a light and a dark floor), `room-walled-{1x,2x}.png`, `room-lobby-{1x,2x}.png`, `scene-limit-message.png`, taken with deviceScaleFactor 2.
- No screenshot of the real editor palette: it needs an Identity sign-in. The palette listing is covered by `palette.test.ts`.
- The standing people on the dev page are dev drawing only. With the standard standing frame on the front row, their heads stay below the backdrop step, so nothing of the art is covered.
- The walled room shows BUG-046: the seated member behind the scene is painted over it. The standing people behind are hidden correctly.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- BUG-046 should be fixed before Admins place the scene (G4).
- Before the production deploy, run the name-clash query in the migration header. Place the scene only after the new image is live everywhere.
- SIM-298: the plan assumes a front-row person covers about y 80 to 127 of the canvas; today's standing frame covers only the front row. Check this when the standing spots are drawn.

### Scope self-check
- Could the diff be smaller? No: the seed body is a required copy, and the rest is the plan's art, rules and tests.
- Diff size: about +1.3k / -50 lines without the atlas, snapshots, fixtures and assets.
