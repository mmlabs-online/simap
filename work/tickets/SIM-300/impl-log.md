## Attempt 1 — 2026-12-29

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261229130000_map_items_scene_tet_bench.sql` (new), `db/migrations/README.md` | AC1: seed (105 rows) and backfill; a diff against the SIM-297 file shows only the bench row added in both |
| `src/lib/sprites/scene.ts`, `keys.json`, `sit-spots.ts`, `src/lib/map-items/library.ts` | AC1, AC3, AC4 |
| `scripts/sprites/tet-bench.mjs` (new), `assets/art/export/scene.tet.bench.png` (new) | AC5 art |
| `scripts/sprites/tet-scene.mjs` | `export` on `layer` only; no pixel change |
| `scripts/sprites/placeholders.mjs` | Placeholder branch for the key |
| `public/sprites/office.png`, `office.json`, `src/ui/announcements/officeScene.ts` | Re-pack, atlas version and moved prop frames |
| `scripts/sprites/fixtures/atlas-before-sim-300.json` (new) | 894 frame digests, taken before `keys.json` changed |
| `src/app/dev/tet-scene/BenchDemo.tsx` (new), `TetSceneDemo.tsx` | Dev demo on the real `RoomMap` |
| `package.json`, `CLAUDE.md`, `docs/art/style-guide.md` | Command and art inventory; one new wall yellow `#f7da7e` in §3 |
| `scripts/schema-check.mjs` | Counts, bench check, key lists |
| Tests and golden snapshots | See below; snapshot diffs are additions only |
| `work/tickets/SIM-300/screenshots/*.png` | UI PR rule |

### Art rounds (canvas rows, seen on `/dev/tet-scene` with the real seated frames)
1. First draft: trunk behind the right head, back rail across the chins, blossoms looked like lumps, weave invisible.
2. Trunk moved into the gap between the middle and right heads; rail lowered; new five-petal blossoms; diamond weave.
3. Lantern moved off the mirror; scroll cords added; pebbles lowered to show the bamboo legs.
4. Bench height, three variants compared. A (mat 113-120, front pole 120-123) hid the legs of the bench. B (mat 112-116,
   pole 116-118) read as a bench but the mat was too thin. **C chosen**: back rail 107-109, mat 111-117 (red border,
   weave 112-116), front pole 118-120, bench legs 119-125, pebbles 124-127. Sitters' hips (115) and feet (119) rest on
   the mat and its front edge, with open space under the bench.

The wall yellow is new because `#f2c14e` (mai) on a gold wall merged and `#d4b46a` is khaki; the crown is also outlined.

### Tests added / changed
- `scene.test.ts`, `sit-spots.test.ts`, `walk-path.test.ts` (back row blocked, three spots, middle spot needs its front tile)
- `library.test.ts`, `item-spec.test.ts`, `sql-sync.test.ts`, `registry.test.ts`, `placeholders.test.ts`, golden counts
- `validate/layout.test.ts`, `place-tool.test.ts`, `palette.test.ts`, layout `route.test.ts`, `brief.test.ts`, `compile.test.ts`
- `placement.test.ts` (draw op, occluder, hides a seated member)
- `map-items.db.test.ts`, `map-items-edit.db.test.ts`, `layout.db.test.ts`, `positions.db.test.ts` (three sitters)
- `tet-bench.test.ts` (new), `committed-atlas.test.ts` (894 frames unchanged, bench equals `drawTetBench()`)

### Checks (actual output summary)
- typecheck: `pnpm typecheck` exit 0; `pnpm check:layers` 2951 files, no violations
- format:check: all matched files use the correct format (exit 0)
- test: 1156 files passed, 1 skipped; 12654 tests passed, 7 skipped. One earlier run had a single timeout in the
  unrelated `live match equals tugReplay: cat, hold mode, 50 seeds` (5142 ms > 5000 ms); it passed alone and in the rerun.
- build: `pnpm build` exit 0
- test:db (throwaway PostgreSQL 16, `C.utf8`, stopped and removed afterwards): 116 files, 2059 tests passed
- schema:check (same server): `schema check ok`

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- With three adjacent sitters the name tags truncate each other and cover the lower part of the mirror (existing tag
  layout). The tag of a member hidden behind a backdrop still shows over it (existing).
- A large pet of the middle sitter covers part of the gap beside its owner and stands over the pebbles (existing VIS-08).
- `origin/main` moved during this attempt (SIM-288, project-kit v1.3.0). No migration or atlas overlap; `CLAUDE.md`
  changed on both sides, so check it on rebase. Not rebased here.

### For the PR body
- G2: the middle place is reached only from the tile in front of it, so keep the row in front of the bench free.
- No screenshot of the real layout editor: it needs a sign-in.
- Before the production deploy, run the name-clash query in the migration header; place the bench only after rollout.

### Scope self-check
- Could the diff be smaller? No. About 150 lines are the copied seed, the rest is art, demo and the planned tests.
- Diff size: +491 / -52 in code, tests and docs (tracked files, without `public/`, snapshots and `work/`), plus the new
  art script, demo, art test, fixture and migration.
