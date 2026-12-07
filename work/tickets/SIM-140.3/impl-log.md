# Implementation log — SIM-140.3

## Attempt 1 — 2026-12-07

### Files touched
| File | Required because |
|---|---|
| db/migrations/20261207120000_map_items_custom.sql (new) | Expand-only migration: origin/kind/blocks/directional/created_by, four named null-safe checks, custom_seq + check (ticket scope 1, R2) |
| db/migrations/README.md | Migration entry (R2 convention) |
| src/lib/sprites/item-spec.ts | CustomItemKind, CustomSpecInput, CUSTOM_KEY_RE, isCustomKey, customItemSpec (fail closed); catalogSpecs builds custom specs |
| src/lib/map-items/types.ts | MAP_ITEM_LIMITS.list 400, customMax 200; optional `custom` on MapItemDto |
| src/server/map-items/map-items.ts | Row/COLS columns, customOf, SPEC_COLS, specRowOf, toDto custom branch |
| src/server/layout/layout.ts | catalogSpecs fed through specRowOf (layout read) |
| src/server/layout/save.ts | Catalog read selects SPEC_COLS; refuseNewHidden resolves stored floors through the catalog (SIM-140.1 A3) |
| src/lib/validate/layout.ts | `opts.defer` on checkLayoutBasics / parseLayoutSave (floors and fixtures only) |
| src/app/api/rooms/[id]/layout/route.ts | Passes `registrySpecs, { defer: isCustomKey }` |
| src/server/map-items/image.ts | Image GET gate: library key or custom key, row check stays |
| scripts/schema-check.mjs | Section 11 compares stage-2 columns only; new section 29 |
| src/server/layout/save.test.ts | Statement-kind regex follows the new select column list (existing test, text-only change) |

### Tests added / changed
- src/server/layout/custom-items.db.test.ts (new): C1-C6, C8-C12
- src/lib/sprites/item-spec.test.ts: S3-S7
- src/lib/map-items/library.test.ts: L1-L2
- src/lib/validate/layout.test.ts: V1-V3
- src/app/api/rooms/[id]/layout/route.test.ts: RT1
- src/lib/validate/seat-sets.test.ts: SS1
- scripts/schema-check.mjs: section 29 (20 checks) and fixed section 11

### Checks (actual output summary)
Local Postgres 16, DATABASE_URL=postgres://simap@127.0.0.1:5432/simap (env var only).
- format:check: exit 0 (1716 files)
- typecheck: exit 0
- check:layers: 1612 files, no violations
- test (CI=true): 636 files passed, 6567 tests passed, 7 skipped
- build: exit 0
- migrate:smoke: "migrate smoke ok"
- migrate: applied 20261207120000_map_items_custom; then up to date
- schema:check: "schema check ok" (section 29 and fixed section 11 pass)
- test:db: 46 files, 705 tests passed
- Goldens: `git diff --stat src/**/__snapshots__` empty; no `-u` used.

### Out-of-plan files
- src/server/layout/save.test.ts: its recorded-statement matcher hard-coded the old select column list (`select builtin_key, w, h, hidden from map_items`); updated the regex only.

### Deviations
- C7 (editor round trip: editorSpecs/draftFromLayout/savePayload) is not written; C2 and C5/C6 cover save/read/walk/draw from DB rows, and the editor receives the same DTOs (`custom` flows through catalogSpecs). Left as a follow-up.
- In `refuseNewHidden` the stored-floor keys are extracted from the room's stored `floor_zones` JSON (sprite strings) to feed the catalog select.
- C9 asserts the hidden-floor resave and the hidden custom fixture count rule; the "custom.1 hidden" variant uses custom.2 (same code path).
- C10 other-org check uses a fresh org's scope (no row) instead of a second seeded org.

### Follow-ups (noticed, not done)
- C7 editor round-trip test.
- FU2-FU4 from plan.md unchanged.

### Scope self-check
- Could the diff be smaller? No; each file is in the plan's list (plus the one-line save.test.ts regex).
- Diff size: see `git diff --stat` (product ~+230 lines, tests/schema-check the rest).

## Attempt 2 (REWORK)

Fixes review Attempt 1, Issue 1 (missing C7).

### Files touched
- src/server/layout/custom-items.db.test.ts: added "C7 round trip (R-I)". Required because plan.md:173 lists it. It saves the C2 body, reads it, builds `initEditor(view, palette)` from the read, asserts both custom fixtures stay in the draft, runs `savePayload`, saves it through the route pre-check plus `saveRoomLayout`, re-reads, and expects the same fixtures (sprite, x, y, rotation) and floors.

### Result
- C7 passed on the first run; it exposed no product bug. The "not written" deviation and follow-up above are resolved.

### Checks
- format:check: pass. typecheck: pass. check:layers: 1612 files, no violations.
- `CI=true pnpm test`: Test Files 636 passed | 1 skipped; Tests 6567 passed | 7 skipped.
- `pnpm build`: pass.
- `pnpm test:db` (local DB, env var only): Test Files 46 passed; Tests 706 passed.

### Out-of-plan files
- None.
