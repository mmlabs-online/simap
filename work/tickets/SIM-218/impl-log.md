# Impl log — SIM-218

## Attempt 1
Implemented from plan.md; SIM-214 was merged into the branch first (precondition holds).

### Files touched
- Registry/lib: `src/lib/sprites/kiosk.ts` (new), `keys.json`, `item-spec.ts`, `src/lib/map-items/library.ts`, `src/lib/validate/layout.ts`, `src/lib/api/error.ts`, `src/lib/layout-editor/save-errors.ts`, `src/lib/layout-ai/{compile-gate,brief}.ts`.
- UI copy: `src/ui/copy/api.ts`, `src/ui/copy/roomlayout.ts`.
- Server: `src/server/layout/pg-error.ts` (new), `src/server/layout/save.ts` (23505 on the kiosk index -> 422 `kiosk_limit`).
- Sprites (own commit): `scripts/sprites/placeholders.mjs`, `placeholders.test.ts`, `committed-atlas.test.ts`, `public/sprites/office.{png,json}` (`pnpm sprites:pack --keep-atlas`; all earlier frames digest-identical, frame x offsets after the new frame shift).
- Exemptions removed: `SEEDED_AHEAD` (`map-items.db.test.ts`), `+1` (`layout.db.test.ts`), `total - 1` (`custom-items.db.test.ts`), `KIOSK_ROW` and the latest-seed exemption (`sql-sync.test.ts`).
- Tests added/updated: library, item-spec, placement/layout/editor goldens (+ 3 snapshots, additions only), validate/layout, place-tool, palette, save-errors, brief, compile, route, save, layout.db (one kiosk per org, 6 cases), map-items.db (kiosk row), sql-sync (index-name test).

### Out-of-plan files
- `src/ui/announcements/officeScene.ts`: hard-coded atlas x offsets of 4 frames (window.double, whiteboard, lamp.floor, plant.tall) moved because the new frame shifts the packing; `officeScene.test.ts` checks them against office.json. Mechanical update only.

### Checks
- format:check ok; typecheck ok; check:layers "2373 files, no violations"; build ok.
- pnpm test: 9756 passed, 7 skipped, 0 failed.
- pnpm test:db: 83 files, 1323 passed. pnpm schema:check: "schema check ok".

### Not done
- Optional hidden-kiosk db case (plan marked optional).

### Follow-ups
- SIM-220 re-cuts the atlas with real art (frame x offsets in `officeScene.ts` must be re-synced then).

### Scope self-check
Only plan files plus the one out-of-plan file above.
