## Attempt 1 — 2026-12-06

Not committed (working tree only, as instructed). Plan assumptions A1-A5 followed as written.

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/keys.json` | 18 new `floor.*` registry keys (floor block re-sorted, pure additions) |
| `scripts/sprites/floors.mjs` (new) | code-drawn port of the 13 seasonal tiles; confetti teal `#14b8a6` -> `#4fb3ac` (A4) |
| `scripts/sprites/placeholders.mjs` | 5 pastel `FLOORS` entries `[base, line]`; `DRAW.floor` calls `drawFloorTile` first |
| `scripts/sprites/recolour.mjs` | 5 pastel roles (3 tones) + 11 seasonal roles (new colours only; sparse holly and frost2027 add none) |
| `assets/art/palette/simap-style2.hex`, `.gpl` | the same 56 new colours |
| `docs/art/style-guide.md` | section 3 rows (5 pastel + 11 seasonal), section 7 Floors row lists 22 keys |
| `assets/art/sprite-map.json` | `missing` entry for the 18 drawn floors |
| `public/sprites/office.png`, `office.json` | regenerated: `pnpm sprites:pack --keep-atlas` -> 405 frames (387 + 18) |
| `scripts/sprites/fixtures/atlas-before-sim-135.json` (new) | frame digests of all 387 pre-change frames (AC4) |
| `db/migrations/20261206120000_map_items_more_floors.sql` (new, High path) | seed function with 77 rows + backfill of the 18 rows; generated from LIBRARY_ITEMS via a temporary vitest (deleted) |
| `scripts/schema-check.mjs` | counts 59 -> 77 / 58 -> 76, 18 keys excluded from "existing rows unchanged", new SIM-135 presence check |
| `src/ui/roomlayout/FloorPicker.tsx` | scroll wrapper `max-h-64 overflow-auto` around the radio list (A3), CSS only |

### Tests added / changed
- `scripts/sprites/floors.test.ts` (new): 32x32 opaque via drawPlaceholder, FURNITURE_PALETTE only, spot pixels, deterministic, 4 old floors unchanged
- `scripts/sprites/committed-atlas.test.ts`: total count `+ 18`, new "every pre-SIM-135 frame is unchanged"
- `scripts/sprites/registry.test.ts`: SECTION_7 + 18 keys
- `src/lib/map-items/library.test.ts`: 59 -> 77, last-5 keys, new "SIM-135 library keys"
- `src/server/map-items/sql-sync.test.ts`: SIM-042 test minus frozen 18 keys, new SIM-135 backfill test
- `src/server/map-items/map-items.db.test.ts`: new-org defaults; backfill once / twice / "(built-in)" clash
- `src/lib/layout-editor/floor-options.test.ts`: 22 floors in catalog order
- `src/ui/roomlayout/FloorPicker.test.tsx`: 22 radios in one scroll list, Mixed status outside it

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck + check:layers: exit 0; "check-layers: 1544 files, no violations"
- test: Test Files 608 passed | 1 skipped; Tests 6104 passed | 7 skipped
- test:db (local Postgres 16, throwaway cluster, since stopped): Test Files 44 passed; Tests 680 passed
- schema:check: "schema check ok" (incl. "11 SIM-135 rows are present on pre-existing orgs")
- build: exit 0

### Commands
- Fixture (before any change): `.cache/sim135-fixture.mjs` using `frameDigest` over every frame of the committed atlas (387).
- Review sheet: `node .cache/sim135-sheet.mjs` -> `/home/user/simap/.cache/sim-135-floors.png` (all 22 floors 5x4 with desk, monitor, two chairs and the mine tint; `.cache` is git-ignored).
- Palette: `.cache/sim135-palette.mjs` (56 new hexes, written to SECTION3, .hex, .gpl, style guide).

### Readability notes for Ming (art not changed)
Dark chair and teal tint are clearly readable on all tiles except mildly weaker contrast on `floor.newyear.night` (dark chair on dark blue) and `floor.xmas.gingerbread.house` (chair on mid brown); plaid and candycane are busy but legible. Evening/night tint not checked.

### Out-of-plan files
None. (A tooling note: the `.cache/` scripts are not committed.)

### Follow-ups (noticed, not done)
- `assets/art/palette/simap-style2.png` swatch not regenerated (no generator, A8).
- Manual `pnpm dev` check of AC3 (pick mint / plaid, Save) not run here; covered by unit tests only.

### Scope self-check
- Could the diff be smaller? No; most lines are generated data (seed list, fixture, office.json, palette).
- Diff size: 18 files modified (+1093 / -290 incl. office.json) plus 4 new files.
