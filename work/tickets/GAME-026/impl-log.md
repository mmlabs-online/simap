# Impl log — GAME-026

## Attempt 1

### Files touched
- `db/migrations/20261207120000_map_items_chair_public.sql` (new): `map_items_seed` body with 78 rows (chair.public after screen.projector) plus one-row backfill with rename guard. Required because AC 1 (R2, expand-only). Newest migration before it was 20261207090000.
- `src/lib/sprites/keys.json`, `types.ts` (`artOf`), `registry.ts` (REQUIRED excludes `artOf`), `art-fallback.ts` (new), `src/ui/roomlayout/loadAtlas.ts`, `scripts/sprites/pack.mjs` (skip `artOf` keys without art, selfCheck skips them): fallback art, AC 4.
- `src/lib/sprites/item-spec.ts` (`seating` in `FIXTURE_GROUPS`), `src/lib/map-items/library.ts` (`FIXED_SIZE_FIXTURES`), `src/lib/sprites/sit-spots.ts` (`chair.public` rule): AC 2.
- Tests and snapshots: art-fallback, loadAtlas, pack, scripts registry, sprite-manifest, library, item-spec, sit-spots, walk-path, layout, layout.golden (+snap), seat-sets, seat-sets-state, place-tool, sql-sync, map-items.db, map-items-edit.db, `scripts/schema-check.mjs` (77->78, 76->77, new GAME-026 check).

### Adaptations (code differed from the plan)
- SIM-140.2 moved item behaviour to `item-spec.ts`; only the one `FIXTURE_GROUPS` entry was needed, as planned. `sit-spots.ts` already existed (GAME-025) so the plan's edit applied directly.
- Extra test files needed beyond the plan list because the committed manifest has no `chair.public` frames and new library rows show up in goldens: `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap` (regenerated; only chair.public lines added), `src/lib/sprites/__snapshots__/placement.golden.test.ts.snap` (regenerated, only additions: 184 lines for chair.public), `placement.golden-harness.ts` and `placement.test.ts` (their manifest is wrapped in `withArtFallbacks`, as at runtime), `placement.golden.test.ts` and `item-spec.test.ts` (77->78), `src/lib/validate/sprite-manifest.test.ts` (optional-keys case also excludes `artOf`).
- No `optional` flag on the new registry keys (an existing scripts/registry test pins optional keys to avatar keys); `artOf` keys are excluded from required keys instead, as planned.
- Sofa sit spots: no change (GAME-025 already ships `SIT_RULES.sofa`).

### Check results
- `pnpm format:check`: clean. `pnpm typecheck`: ok. `pnpm check:layers`: "1619 files, no violations".
- `pnpm test`: Test Files 640 passed | 1 skipped; Tests 6624 passed | 7 skipped.
- `pnpm build`: ok.
- Throwaway DB simap_g026 (dropped after): `pnpm migrate` applied the new migration; `pnpm schema:check` "schema check ok" incl. "11 GAME-026 chair.public on pre-existing orgs"; `pnpm migrate:smoke` "migrate smoke ok"; `pnpm test:db` 45 files, 696 tests passed.

### Out-of-plan files
See Adaptations (goldens, harness, sprite-manifest test).

### Follow-ups
- Dedicated chair.public art later: remove `artOf` and pack real frames.

### Scope self-check
Only plan files plus the golden/test files forced by the new library row. No server source, no atlas change (`public/sprites/office.*` untouched).
