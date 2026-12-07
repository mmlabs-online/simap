Status: READY

# Plan — GAME-026: Sittable `chair.public` catalog item and sofa sit spots

High path: `db/migrations/**` (expand-only seed migration). Ming approves this plan in the batch 2026-12-07-2 round
(never auto-merged as High). Builds on GAME-025's plan (`work/tickets/GAME-025/plan.md`, not built yet); see Assumptions.

## Scope summary
- Spec LAY-07 *Sittable items* (docs/spec-v1.md l.723-732): "A library item may declare **sit spots** (tile and facing
  per rotation); this is a library property, not an Admin setting. Two items have them:
  - `chair.public`, a new standalone public chair: a placeable fixture (shown in palette, group "seating"), 1 × 1,
    directional, fixed size (like `chair.office`), one sit spot on its own tile facing its direction. Its art falls
    back to the `chair.office` sprite until it has its own (OQ-124). It is never a seat, never owned, assigned,
    requested or reserved, and is never offered as a seat-set chair (LAY-07 phase 2 lists only group `chair`).
  - `sofa` (all variants): one sit spot per tile of its seating row, facing the sofa's direction; a resized sofa gets
    one per tile of its width; back-row tiles stay blocking (OQ-123).
  Placement and overlap rules are those of any fixture (LAY-01)."
- Spec LAY-03 (l.647-652): "Each org starts with a catalog seeded with one row per base key ... and `chair.office`;
  with PRE-09 also `chair.public` (LAY-07 *Sittable items*; existing orgs get the row by an expand-only seed migration,
  R2); each row has the library's group, a readable name from the key ..., the library footprint as its size and no
  custom art. Existing layouts keep drawing exactly as before."
- Spec LAY-01 PRE-09 (l.632-634): "A sittable item (LAY-07 *Sittable items*) blocks walking through it, but its sit
  spots are walk destinations."
- OQ-124 (l.2241-2243, answered D152): "library key `chair.public`, fixture group "seating", 1 × 1, directional, fixed
  size, shown in palette for every org (seeded by an expand-only migration), art falls back to the `chair.office`
  sprite until a dedicated sprite or Admin custom art exists."
- OQ-123 (l.2238-2240, answered D152): "one spot per tile of the seating row facing the sofa's direction, one per tile
  of width when the Admin resized it; back-row tiles block."
- D152 (work/decisions.md l.159): "... sofa sit spots per seating-row tile; new library key `chair.public` (group
  "seating", seeded by an expand-only migration) ..."
- Sofa sit spots: GAME-025's plan already ships `SIT_RULES.sofa` (`sofa: { dir: "s" }`) and its tests. GAME-026 adds no
  sofa logic; it only pins that `sofa` and `chair.public` are the two keys with sit rules (LAY-07 "Two items have them").
- Out of scope (ticket): server occupancy (GAME-033), dedicated chair art.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A new org and every existing org have a `chair.public` catalog row after migrate; the previous image keeps working with the row present | `map-items.db.test.ts` › "GAME-026: a new org gets chair.public ..." and "GAME-026 backfill adds chair.public once ..."; `sql-sync.test.ts` › latest seed = LIBRARY_ITEMS and GAME-026 backfill rows = the `chair.public` row; `pnpm schema:check` › "11 GAME-026 chair.public on pre-existing orgs"; previous image: existing `map-items.db.test.ts` › "a row with a builtin_key not in the library is not listed" (unchanged) + migration is inserts and a same-signature function body only (read the SQL) |
| 2 | The editor can place, rotate and remove `chair.public`; the saved layout validates; it blocks walking except as a sit spot | `place-tool.test.ts` › "chair.public is a placeable fixture in all 4 rotations"; `layout.test.ts` › "chair.public fixture validates at 0/90/180/270 and blocks overlap with a blocking fixture"; `library.test.ts` › chair.public row (fixture, fixedSize); `map-items-edit.db.test.ts` › chair.public resize → 422 `item_fixed_size`; `sit-spots.test.ts` › "chair.public: one spot on its own tile facing ROTATION_TO_DIR[rotation]"; `walk-path.test.ts` › "chair.public tile is blocked for pass-through and is a sit target" |
| 3 | `chair.public` never appears in seat-set chair choices and never becomes a seat | `seat-sets.test.ts` (lib/validate) › "seatSetItemOk('chair', 'chair.public') is false; nextSeatSet refuses it (seat_set_item_invalid)"; `seat-sets-state.test.ts` › "seatSetOptions(chair) excludes chair.public"; `layout.test.ts` › "chair.public as a seat is refused"; golden snapshot diff adds only `fixture/seat chair.public` lines, no `chairseat chair.public` |
| 4 | The map draws it (fallback art) in all 4 rotations | `art-fallback.test.ts` › "withArtFallbacks adds chair.public.<d> = chair.office.<d> frame with registry blocks" and "buildDrawList draws a chair.public fixture at 0/90/180/270 with the chair.office.<s/e/n/w> pixels, no placeholder, nothing in unknown"; `loadAtlas.test.ts` › "loaded atlas carries the chair.public fallback frames" |
| 5 | `pnpm migrate:smoke` and `pnpm schema:check` pass | run both against the local Postgres (`docker compose -f compose.dev.yml up -d`) |
| 6 | Checks | `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm test`, `pnpm test:db` |

## Ming verification after merge
- After deploy: an existing org's Map items page lists "chair public" in group "seating" (shown); place one in a room in
  all 4 rotations and see the office-chair art on /checkin. (Reviewer covers this by tests; the visual look is Ming's.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261207120000_map_items_chair_public.sql` (new) | (1) `create or replace function map_items_seed(p_org uuid)` with all 78 rows in LIBRARY_ITEMS order (`chair.public` after `screen.projector`); (2) one-row backfill for every `map_item_catalogs` org with the " (built-in)" rename guard and `on conflict (org_id, builtin_key) do nothing` | AC 1 | **Yes** |
| `src/lib/sprites/keys.json` | Add `chair.public.{e,n,s,w}` after `chair.office.w` (l.2504): group `seating`, dir, layer `furniture`, tiles `[1,1]`, `blocks: true`, `shadow: true`, `artOf: "chair.office.<d>"` | AC 2, 4 | No |
| `src/lib/sprites/types.ts` | `RegistryEntry.artOf?: string` (doc: draws with that key's manifest frame until it has its own; never packed, never required) | AC 4 | No |
| `src/lib/sprites/registry.ts` | `REQUIRED_FRAME_KEYS` (l.13) also excludes keys with `artOf` | committed manifest stays valid without the new frames | No |
| `src/lib/sprites/art-fallback.ts` (new) | `withArtFallbacks(manifest): SpriteManifest` | AC 4 | No |
| `src/lib/sprites/art-fallback.test.ts` (new) | Fallback + draw tests | AC 4 | No |
| `src/ui/roomlayout/loadAtlas.ts` | l.60: return `withArtFallbacks(checked.value)` | AC 4 (only manifest loader, used by `useAtlas`) | No |
| `src/ui/roomlayout/loadAtlas.test.ts` | One case | AC 4 | No |
| `scripts/sprites/pack.mjs` | `Entry` typedef `artOf?`; l.178 also skip `artOf` keys without export/map art (no placeholder); `selfCheck` l.296 skips `artOf` keys | committed atlas stays byte-identical (`committed-atlas.test.ts` keep-atlas test) | No |
| `scripts/sprites/pack.test.ts` | l.179-181: expected keys exclude `artOf` keys; one case "an artOf key without art gets no frame" | pack change | No |
| `scripts/sprites/registry.test.ts` | One case: `artOf` keys are exactly `chair.public.{e,n,s,w}`, each names an existing non-artOf key of the same dir and tiles | registry rule | No |
| `src/lib/sprites/item-spec.ts` | Add `"seating"` to `FIXTURE_GROUPS` (l.41-63, between `screen` and `shelf`) | AC 2 (palette, place tool, `kindOf` → fixture) | No |
| `src/lib/map-items/library.ts` | `FIXED_SIZE_FIXTURES = ["chair.public"]`; l.41 `fixedSize: kind !== "fixture" \|\| FIXED_SIZE_FIXTURES.includes(builtinKey)` | AC 2 (spec "fixed size") | No |
| `src/lib/sprites/sit-spots.ts` (GAME-025) | Add `"chair.public": { dir: "rotation" }` to `SIT_RULES` | AC 2 | No |
| `src/lib/sprites/sit-spots.test.ts` (GAME-025) | chair.public cases; rule keys are exactly `chair.public`, `sofa`, all LIBRARY_ITEMS keys | AC 2 | No |
| `src/lib/sprites/walk-path.test.ts` | One case for a placed chair.public | AC 2 | No |
| `src/lib/map-items/library.test.ts` | 77→78, fixtures 53→54, `chair.public` row case, kind/fixedSize case | AC 2, 3 | No |
| `src/lib/sprites/item-spec.test.ts` | l.51-52: 77→78 | count | No |
| `src/lib/validate/layout.golden.test.ts` + `__snapshots__/layout.golden.test.ts.snap` | l.141-142: 77→78; regenerate snapshot (`pnpm vitest run -u src/lib/validate/layout.golden.test.ts`); diff must only add `chair.public` lines | AC 2, 3 | No |
| `src/lib/validate/layout.test.ts` | chair.public fixture / seat cases | AC 2, 3 | No |
| `src/lib/validate/seat-sets.test.ts` | chair.public refused as a seat-set chair | AC 3 | No |
| `src/ui/mapItems/seat-sets-state.test.ts` | `seatSetOptions` excludes it | AC 3 | No |
| `src/lib/layout-editor/place-tool.test.ts` | chair.public placeable and rotatable | AC 2 | No |
| `src/server/map-items/sql-sync.test.ts` | Read the new migration; SIM-042 test also excludes `chair.public`; new "GAME-026 backfill rows equal the chair.public LIBRARY_ITEMS row" | AC 1 | No |
| `src/server/map-items/map-items.db.test.ts` | l.186 77→`LIBRARY_ITEMS.length`; l.230-231 59→60, 77→78; two GAME-026 cases | AC 1 | No |
| `src/server/map-items/map-items-edit.db.test.ts` | l.124-127: add `chair.public` to the fixed-size list | AC 2 | No |
| `scripts/schema-check.mjs` | l.971-985, 1003: 77→78, 76→77; l.1019 add `'chair.public'` to `newKeys`; new check for the row on pre-existing orgs | AC 5 (schema:check counts rows) | No |

Not changed: `assets/art/sprite-map.json`, `public/sprites/office.{png,json}` (no `pnpm sprites:pack` output change),
`src/lib/sprites/placement.ts`, `item-art.ts`, `palette.ts`, `place-tool.ts` (source), `src/server/**` source,
`src/lib/validate/seat-sets.ts` (`seatSetItemOk` already checks `group === "chair"`, l.68-72).

## Data model / migration
`db/migrations/20261207120000_map_items_chair_public.sql`, copied from `20261206120000_map_items_more_floors.sql`:
- Header: GAME-026 (D152, OQ-124). Expand-only: no table, column, constraint or index change; only the body of
  `map_items_seed` is replaced (same signature); inserts only, no update or delete. The key `chair.public` is permanent
  once released (`layout_fixtures.sprite_key` references it). The previous image ignores rows whose `builtin_key` is not
  in its library.
- Part 1: `create or replace function map_items_seed(p_org uuid)`: identical to the template's body (l.9-93) plus
  `(p_org, 'chair.public', 'chair public', 'seating', 1, 1),` between `screen.projector` (l.35) and `shelf.books`
  (l.36): 78 rows, exactly `LIBRARY_ITEMS` order (pinned by `sql-sync.test.ts`).
- Part 2: the template's backfill (l.98-125) with one values row `('chair.public', 'chair public', 'seating', 1, 1)`,
  rename guard `device_type_key(m.name) = device_type_key(v.name)` → `'chair public (built-in)'`, `on conflict
  (org_id, builtin_key) do nothing` (re-run adds nothing; a second clash raises 23505 by design).
- `group_name` "seating" needs no schema change (`20261125200000_map_items.sql` only checks non-blank, max 40).
- Downgrade: none (forward-only, R2). Rollback to the previous image is safe: it lists only library keys.

## API contract
None (no endpoint change; existing map-items, seat-sets and layout routes carry the new key as data).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| map-items.db.test › GAME-026: a new org gets chair.public (name "chair public", group seating, 1x1, not hidden, kind fixture, directional, fixedSize) | AC 1 |
| map-items.db.test › GAME-026 backfill adds chair.public once to an org seeded without it; a second run adds none; a row named "Chair Public" makes it "chair public (built-in)" (slice from `-- 2.` like l.201-241) | AC 1 |
| sql-sync.test › latest map_items_seed equals LIBRARY_ITEMS (existing, now 78) ; GAME-026 backfill rows equal the chair.public row | AC 1 |
| map-items-edit.db.test › fixed-size items incl. chair.public → 422 item_fixed_size | AC 2 |
| library.test › chair.public: fixture, group seating, 1x1, directional, fixedSize true, name "chair public"; 78 rows, 54 fixtures | AC 2 |
| place-tool.test › chair.public is a placeable fixture in 0/90/180/270 | AC 2 |
| layout.test › chair.public fixture validates at each rotation; overlapping cabinet.filing refused (blocks); as a seat → layout_unknown_sprite (or the current seat refusal code) | AC 2, 3 |
| sit-spots.test › chair.public at rotation 0/90/180/270: one spot on (x, y) facing s/e/n/w | AC 2 |
| sit-spots.test › SIT_RULES keys are exactly ["chair.public", "sofa"] and each is a LIBRARY_ITEMS key | LAY-07 "two items" |
| walk-path.test › a placed chair.public: its tile is blocked and not free, `sitSpots` has it, `walkTarget` gives `sit` with its dir, `pathTo` ends on it and no path crosses it | AC 2 |
| validate/seat-sets.test › seatSetItemOk("chair", "chair.public") false; nextSeatSet with chairKey chair.public → seat_set_item_invalid | AC 3 |
| seat-sets-state.test › seatSetOptions(items incl. chair.public, "chair") has chair.office only | AC 3 |
| art-fallback.test › withArtFallbacks: missing chair.public.<d> filled from chair.office.<d> with blocks true; an own frame (source not placeholder) is kept; a missing source adds nothing; input not mutated | AC 4 |
| art-fallback.test › buildDrawList (committed office.json + withArtFallbacks) draws a chair.public fixture at each rotation with key chair.public.<d>, frame rect = chair.office.<d>, `unknown` empty | AC 4 |
| loadAtlas.test › loaded atlas has chair.public.{n,e,s,w} | AC 4 |
| pack.test › an artOf key without export/map art gets no frame and no selfCheck error | pack |
| registry.test (scripts) › artOf keys = chair.public.{e,n,s,w}; each target exists, same dir and tiles, has no artOf | registry |
| golden snapshot (regenerated) | AC 2, 3 |

## Approach
1. Migration (above). Run `pnpm migrate`, `pnpm migrate:smoke`, `pnpm schema:check`, `pnpm test:db` locally.
2. Registry: `artOf` on `RegistryEntry`; four `chair.public.*` entries in `keys.json` (blocks true: placement and overlap
   like any blocking fixture, LAY-01/LAY-07); `REQUIRED_FRAME_KEYS` excludes `artOf` keys; `pack.mjs` skips `artOf`
   keys that have no export/map art (so `office.json`/`office.png` and the committed-atlas tests are unchanged) and
   `selfCheck` does not require them. When dedicated art arrives, a later ticket removes `artOf` and packs real frames.
3. `art-fallback.ts` (lib; imports `./registry`, `./types` only): `withArtFallbacks(m)` returns a copy where, for every
   registry key with `artOf`, if `m.frames[key]` is absent or `m.meta?.sources[key] === "placeholder"` and
   `m.frames[artOf]` exists, `frames[key] = { ...m.frames[artOf], blocks: REGISTRY[key].blocks }`. `loadAtlas` applies
   it after `validateSpriteManifest`. The draw path (`resolveItemArt` → `frames[libraryKey]`, `addItem` →
   `REGISTRY[key]`, `frameSource` → atlas rect) then draws the chair.office pixels with no renderer change.
4. `FIXTURE_GROUPS` gains `seating` → `kindOf` = fixture, palette and place tool accept it, `LIBRARY_ITEMS` gains it
   among fixtures (group then key order). `library.ts` marks it `fixedSize` (server `edit.ts:177` and the Map items UI
   already read `lib.fixedSize`; nothing stored in the DB).
5. Never a seat: no code change. Seat-set chairs come from `seatSetItemOk` (group must be `chair`), seats from
   `anyDeskOrChair` (`spec.kind` seat/chair) in `validate/layout.ts:78`; `CHAIR_ITEMS` stays `["chair.office"]`. Tests pin it.
6. Sit spots: one entry `"chair.public": { dir: "rotation" }` in GAME-025's `SIT_RULES`. Blocking for pass-through and
   the sit destination come entirely from GAME-025's `walkGrid` / `walkTarget` / `pathTo`; GAME-026 adds no blocking path.
7. Update hard-coded counts (77→78 etc.) and regenerate the golden snapshot; review that its diff only adds
   `chair.public` lines.
Rules: R1 (lib → lib; `loadAtlas` ui → lib; no server import), R2 (forward-only, expand-only), R3 n/a, R4 (files above
only), R5 (tests listed), R6 (no query change; backfill is a migration over all orgs by design, like SIM-135), R7 n/a.

## Specialist input used
- database-optimizer: adopted the template copy (full 78-row body, backfill with rename guard, `on conflict do
  nothing`), name "chair public", tests for fresh/backfill/rerun/clash, updating hard-coded 77s, no `group_name` schema
  change, previous image ignores unknown keys (existing test). Its open "D152 contents" is answered above (quoted).
- frontend-developer: adopted `seating` in `FIXTURE_GROUPS`, explicit fixed-size override in `library.ts`, keep
  `CHAIR_ITEMS` = chair.office, seat-set and seat refusal tests, golden snapshot updated deliberately, GAME-026 only
  declares sit data. Changed: art fallback is a registry `artOf` alias resolved at manifest load, not duplicated frames
  packed into the atlas, because the source sheets (`assets/art/sources/imersa-office/*`) are not in the repo and every
  new atlas frame would break the byte-for-byte keep-atlas and SIM-135 "only floors added" fixture tests.

## Assumptions
- GAME-025 contract used exactly as its plan states: `src/lib/sprites/sit-spots.ts` with `SitRule = { dir: Direction |
  "rotation" }`, `SIT_RULES` keyed by library key, `sitSpotsOf`, `walkGrid(...).sitSpots`, `walkTarget`, `pathTo`.
  GAME-026 adds `chair.public: { dir: "rotation" }` to `SIT_RULES` and must not add a second blocking path. GAME-025
  must be merged first; GAME-026 branches after it. GAME-025's sofa defaults (sofa faces south with the bottom row as
  seating row; extra rows block; sit tiles block pass-through) are pending Ming's answer in the batch approval round;
  if Ming changes them, GAME-025 absorbs the change and this plan is unaffected.
- `chair.public` sits facing `ROTATION_TO_DIR[rotation]` (0→s, 90→e, 180→n, 270→w), the same direction as the frame it
  draws (`itemArtDir`).
- `chair.public` frames are packaged-sprite choices for other catalog items once `seating` is an allowed group
  (`map-items/art.ts:8`); they resolve through the fallback, so this is harmless.
- Rollout: during the window where the migration has run but the old image still serves, the old image never shows
  the row; a `chair.public` fixture placed by the new image is unknown to the old image (same accepted risk as SIM-135).
- Hotspots: `sit-spots.ts`, `walk-path.test.ts` (GAME-025, GAME-027/028 import from `walk-path.ts`);
  `item-spec.ts`, `place-tool.test.ts`, palette (SIM-140.2, PLANNING, touches `placement.ts`, `item-art.ts`,
  `palette.ts`, `place-tool.ts`). GAME-026 does not edit those sources except `item-spec.ts` (one array entry), so rebases
  should be trivial. The migration timestamp `20261207120000` must stay after any migration merged first; rename it if
  another lands later on the same day (none planned in this batch).
- Size: about 400 changed lines, most of it the mechanical 78-row SQL copy, keys.json entries and tests. No split.

## Blocking questions
None blocking; planned with these defaults for Ming's batch approval round:
1. Art fallback mechanism. Default: a registry alias (`artOf`) resolved when the manifest loads; `office.png/json`
   unchanged. Alternative: pack four duplicate frames into the atlas (needs the licensed source sheets and regenerated
   fixture tests).
2. `chair.public` blocks placement overlap like a cabinet (cannot share a tile with another blocking item; non-blocking
   items such as `clock.wall` may overlap). Default: yes (`blocks: true`; spec "placement and overlap rules are those of
   any fixture" and "blocks walking through it").
3. Default catalog name "chair public" (the LAY-03 key-to-name rule), group "seating", shown in palette. Default: yes
   (OQ-124 answered); Admins may rename.

## Split proposal
None.
