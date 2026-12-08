## Attempt 1 — 2026-12-08

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261208170000_music.sql` (new) | AC 1-4: both tables, never-deleted trigger, `rooms.music_lounge`, 79-row `map_items_seed`, jukebox backfill (`-- 1.` seed, `-- 2.` backfill) |
| `db/migrations/README.md` | R2 docs bullet "Music (SIM-153)" |
| `scripts/schema-check.mjs` | counts 78/77 to 79/78, `jukebox` in `newKeys`, new checks `1 later run applies music`, `11 SIM-153 jukebox ...`, section 32 |
| `src/lib/sprites/keys.json`, `src/lib/sprites/item-spec.ts` | `jukebox` registry key, `music` fixture group (AC 6) |
| `scripts/sprites/placeholders.mjs` | `music` placeholder drawer and `TALL` entry (A11) |
| `public/sprites/office.png`, `public/sprites/office.json` | repack with `pnpm sprites:pack --keep-atlas`; only the `jukebox` frame is new (committed-atlas fixture tests prove all earlier frames unchanged) |
| `scripts/sprites/committed-atlas.test.ts` | frame counts plus `SIM_153_KEYS`, new-key matcher |
| `src/lib/map-items/library.test.ts`, `src/lib/sprites/item-spec.test.ts`, `src/lib/sprites/placement.golden.test.ts`, `src/lib/validate/layout.golden.test.ts` | 78 to 79 (fixtures 54 to 55), new jukebox case |
| `src/lib/sprites/__snapshots__/placement.golden.test.ts.snap`, `src/lib/validate/__snapshots__/layout.golden.test.ts.snap`, `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap` | regenerated with `-u`; diffs are additions only (jukebox lines) |
| `src/server/map-items/sql-sync.test.ts` | `backfill153`, `later` set, new backfill test |
| `src/server/map-items/map-items.db.test.ts` | 60/78 to 61/79, two SIM-153 cases |
| `src/lib/music/types.ts` (new) | shared limits and DTO |
| `src/server/music/tracks.ts` (new) | `toTrackRecord`, `libraryBytesUsed`, `trackById` |
| `src/server/music/tracks.test.ts`, `tracks.db.test.ts`, `sql-sync.test.ts` (new) | R5 |

### Tests added / changed
- `scripts/schema-check.mjs`: `1 later run applies music`; `11 SIM-153 jukebox on pre-existing orgs ...`; section 32 (tables and column, 10 CHECK refusals, boundary accept, never-deleted 55000, duplicate drive file, FK-restrict backstop 23503, pkey and position-key 23505, position 100 and -1, one-statement and deferred swaps, cross-org room and track 23503 both ways, room delete cascade, `music_lounge` false).
- `src/server/map-items/sql-sync.test.ts` › SIM-153 backfill row equals the jukebox LIBRARY_ITEMS row (and the latest seed test covers 79 rows).
- `src/server/map-items/map-items.db.test.ts` › two SIM-153 cases.
- `src/server/music/tracks.test.ts`, `tracks.db.test.ts`, `sql-sync.test.ts` as in the plan.
- `src/lib/map-items/library.test.ts` › jukebox is a resizable 1 x 1 non-directional fixture in group music (SIM-153).
- Count-only updates: `library.test.ts`, `item-spec.test.ts`, `placement.golden.test.ts`, `layout.golden.test.ts`, `committed-atlas.test.ts`, three snapshots (no other test needed a change).

### Checks (actual output summary)
Local Postgres 16 (system cluster started with pg_ctlcluster; no Docker daemon in this sandbox). The `simap` role was given a throwaway password and `DATABASE_URL=postgres://simap:...@127.0.0.1:5432/simap` was used; pg_hba.conf was not changed.
- format:check: exit 0, "All matched files use the correct format."
- typecheck: exit 0
- check:layers: exit 0, "1727 files, no violations"
- test: exit 0, Test Files 688 passed | 1 skipped; Tests 7055 passed | 7 skipped
- build: exit 0
- migrate: applied `20261208170000_music` (21 ms) on a fresh DB with all earlier files
- migrate:smoke: exit 0, "migrate smoke ok"
- schema:check: exit 0, 327 pass, 0 FAIL (includes the generic `2 every FK includes org_id` and unique-key checks)
- test:db: exit 0, Test Files 48 passed; Tests 755 passed
- The bug-ticket "failed before the fix" rule does not apply (feature).

### Out-of-plan files
None. (`src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap` was regenerated as the plan allowed.)

### Follow-ups (noticed, not done)
- `schema-check.mjs` and `README.md` will conflict on rebase with SIM-150/SIM-152 hotspots if those land first.
- The migration section comments use `-- 1.` and `-- 2.` only for the seed and backfill because the DB test slices from `-- 2.`.
- SIM-154: ETag SHA-256 computation, per-org upload lock for the 1 GB race, hide path deleting playlist entries in the same transaction.

### Scope self-check
- Could the diff be smaller? No. The bulk is the copied 79-row seed body and the section 32 checks required by AC 5.
- Diff size: see `git diff --stat main...HEAD`.
