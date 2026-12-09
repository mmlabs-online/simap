# Implementation log — SIM-167

## Attempt 1 — 2026-12-09

### Commands
- Fixture before any change: one-off `node` module importing `frameDigest` (pack.mjs) and `decodePng`, over the committed `public/sprites/office.{png,json}` -> `scripts/sprites/fixtures/atlas-before-sim-167.json` (406 keys, `{w,h,anchor,head?,tiles,blocks,source,sha}`).
- `pnpm sprites:pack --keep-atlas` -> `sprites:pack: 414 frames (3 export, 323 map, 88 placeholder)` (406 + 8 new).
- Snapshots regenerated with `pnpm vitest run -u ...` (the path filter did not narrow the run, so the whole suite ran with -u); `git diff` of the three `.snap` files shows additions only (693 insertions, 0 deletions).
- `pnpm sprites:contact` -> `.cache/sprites/contact.png` (not committed; attach to the PR).
- Migration seed values were produced by inserting the five rows into the SIM-153 body at the LIBRARY_ITEMS sort positions; `sql-sync.test.ts` confirms the 84-row order equals `LIBRARY_ITEMS`.

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/keys.json` | 5 new keys (8 frames), AC1 |
| `src/lib/sprites/item-spec.ts` | `counter`, `picture`, `rug` added to `FIXTURE_GROUPS` |
| `src/lib/map-items/art.ts` | `spriteAllowedFor` compares group `floor` (rug is a floor-layer fixture) |
| `scripts/sprites/placeholders.mjs` | drawers for rug, picture, counter, cactus, tall plant |
| `public/sprites/office.png`, `office.json` | repacked atlas, 414 frames |
| `scripts/sprites/fixtures/atlas-before-sim-167.json` (new) | pixel-identity guard |
| `scripts/sprites/committed-atlas.test.ts`, `registry.test.ts`, `placeholders.test.ts` (new) | atlas totals and guard, §7 list, drawer tests |
| `assets/art/sprite-map.json` | `missing` note |
| `db/migrations/20261209120000_map_items_decor.sql` (new), `db/migrations/README.md` | seed (84 rows) and backfill; docs (High path) |
| `scripts/schema-check.mjs` | counts 79->84, 78->83, `newKeys`, new SIM-167 check |
| `src/server/map-items/sql-sync.test.ts`, `map-items.db.test.ts` | seed/backfill sync, new-org and backfill tests, counts 66/84 |
| `src/lib/map-items/library.test.ts`, `art.test.ts`, `src/lib/sprites/item-spec.test.ts`, `placement.golden.test.ts`, `src/lib/validate/layout.golden.test.ts` | counts and new tests |
| the three `.snap` files (placement, layout, editor goldens) | regenerated, additive |
| `src/lib/validate/layout.test.ts`, `src/lib/sprites/walk-path.test.ts`, `placement.test.ts`, `src/lib/layout-editor/palette.test.ts`, `src/ui/mapItems/map-item-art.test.ts` | new tests / knock-on group rule |
| `docs/art/style-guide.md` §7, `docs/spec-v1.md` | inventory and spec lines |

### Tests added / changed
- placeholders.test.ts: 8 frames (canvas, anchor, non-empty, §3 palette + outline only); rug has no outline.
- committed-atlas.test.ts: every pre-SIM-167 frame is unchanged (406 keys); totals.
- sql-sync.test.ts: SIM-167 backfill rows equal the five LIBRARY_ITEMS rows.
- map-items.db.test.ts: new org gets the five rows; backfill once, twice, name clash (CI only).
- library, item-spec, art, palette, layout, walk-path, placement tests as listed in the plan.
- Not written as separate case: "a seat's chair spot" in the rug overlap test (tables, sofa and plants are covered).

### Checks (actual output summary)
- typecheck: `pnpm typecheck` exit 0
- check:layers: `1839 files, no violations`
- format:check: `All matched files use the correct format.`
- test: `Test Files 732 passed | 1 skipped (733); Tests 7546 passed | 7 skipped (7553)`
- build: `pnpm build` exit 0
- DB-only (not run, no local Postgres): `pnpm migrate`, `pnpm migrate:smoke` (needs DATABASE_URL), `pnpm schema:check`, `pnpm test:db` — CI only.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Rugs under desks need a D61 amendment (A1); rotatable rug (A3); editor selection preferring non-floor items (A4).
- Ming: run the pre-deploy clash query (db/migrations/README.md) on production before deploying.

### Scope self-check
- Could the diff be smaller? No; registry, art and migration are coupled by sql-sync and atlas tests.
- Diff size: about +494 / -33 hand-written lines (excl. snapshots, atlas, fixture).
