# Consult — frontend-developer — GAME-026 (2026-12-07)

## Findings
Spec: LAY-03 seed list (l.647-652), LAY-07 *Sittable items* (l.723-732), LAY-01 walking rule (l.632-634), OQ-123/124 (l.2238-2243). D152 (`work/decisions.md` l.159) not read.
- **Library:** `src/lib/map-items/library.ts` builds `LIBRARY_ITEMS` from the sprite registry; group and directional flag from `keys.json` via `spriteInfo`.
- **Seat-set chairs:** `CHAIR_ITEMS = ["chair.office"]` (l.17). `kindOf` in `src/lib/sprites/item-spec.ts` (l.113-119): group `chair` → kind `chair`, `desk` → `seat`, `FIXTURE_GROUPS` → `fixture`.
- **Group "seating":** not in `FIXTURE_GROUPS` (item-spec.ts l.41-63); add it, else the key is not placeable, not in the palette, `kindOf` null.
- **Fixed size:** `make()` sets `fixedSize: kind !== "fixture"`, so a fixture `chair.public` would be resizable; the spec says fixed size → needs an explicit rule (per-key override or fixed-size set).
- **Art fallback:** registry and `keys.json` have only `chair.office.{n,e,s,w}` (group `chair`). `chair.public.{n,e,s,w}` need registry entries in group "seating" reusing `chair.office` frames (no new pixels; `sprites:pack` output unchanged). Check alias vs duplicate keys.json entries.
- **Migration template:** `db/migrations/20261206120000_map_items_more_floors.sql`: part 1 replaces `map_items_seed` (full body); part 2 backfills via `insert … select from map_item_catalogs … on conflict (org_id, builtin_key) do nothing`, " (built-in)" suffix on name clash (`map_items_org_name_key` unique on `(org_id, device_type_key(name))`).
- **Seed body:** 77 rows → 78; order matches `LIBRARY_ITEMS`; a test probably pins it.

## Recommendations
1. (AC1) `db/migrations/<ts>_map_items_chair_public.sql` from the template; part 1 all 78 rows with `('chair.public','chair public','seating',1,1)`, same signature; part 2 backfill with the clash handling. Order: fixtures sort by group then key, so "seating" between "screen" and "shelf". `pnpm test:db`: new org has the row, existing org backfilled, rerun adds nothing, clash → "(built-in)".
2. (AC2, AC4) `chair.public.n/e/s/w` in `keys.json` and `registry.ts`, group "seating", sharing `chair.office` frames; "seating" in `FIXTURE_GROUPS`; update the palette test and golden validator snapshot deliberately.
3. (AC2) Fixed size without kind `chair`: a library-level `fixedSize` override list shared by `library.ts` and every `fixedSize` reader; validator and editor refuse resize.
4. (AC3) Keep `CHAIR_ITEMS` = `chair.office` only; tests: `chair.public` absent from seat-set chair choices and `seat-sets/art.ts` roles; validator refuses a seat with `chair.public`; golden: `chairseat chair.public` must not appear.
5. Sofa and `chair.public` sit spots follow GAME-025's metadata shape; GAME-026 only declares data (tile, facing per rotation) and does not touch walking.
6. Key and name permanent (D152); migration comment notes the previous image ignores unknown keys.
7. Palette: check for a hard-coded group order/list.

## Risks
- Golden snapshot and "77 rows" order tests change; easy to get wrong silently.
- "Never a seat": seat-set path takes the chair key from the DB (`toSeatShape`, `chairKey`); check server-side seat-set validation refuses any `chairKey` not in the chair list (not verified).
- "Blocks walking except as a sit spot" (AC2) is enforced in GAME-025; plan should say GAME-026 provides item + metadata only.
- Name clash "chair public": suffix covers it; a second clash aborts (very low risk).
- High path (migration): plan approval.

## Open questions
- Sit-spot metadata shape in GAME-025 (per-rotation offsets vs computed from footprint and direction)?
- Sofa spot count follows resized width (OQ-123 yes) — GAME-025 resolver, not a catalog change?
- Is `fixedSize` stored in the DB? If code-only, the override is code-only.
- `keys.json` / sprites: hand-edited or generated? Decide alias vs duplication from the tooling.
