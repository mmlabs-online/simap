## Attempt 1 — 2026-12-23

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261223120000_pet_battles.sql` (new) | Four tables, slot trigger, `map_items_seed` (96 rows), backfill, ledger sources (AC 1-3, 5) |
| `db/migrations/README.md` | Repo convention: previous image, rollback, later widenings |
| `src/lib/points/sources.ts` | Three sources: not earned, not reversible; only `battle_stake` negative; `SPEND_SOURCES` unchanged (AC 3, 4) |
| `src/ui/copy/points.ts` | Three labels (`satisfies Record<PointsSource, string>`) |
| `src/lib/sprites/arena.ts` (new), `src/lib/sprites/keys.json` | `ARENA_KEY` and the registry entry (AC 5) |
| `src/lib/map-items/library.ts` | Fixed size |
| `src/lib/layout-ai/brief.ts` | AI generator never offers the arena (approved widening, AC 7) |
| `public/sprites/office.png`, `office.json` | `pnpm sprites:pack --keep-atlas`: 741 frames, placeholder arena 96 x 80 |
| `src/ui/announcements/officeScene.ts` | Atlas version and the five x values after the re-pack |
| `scripts/schema-check.mjs` | Counts, `newKeys`, the "rows survive" exclusion, new section 50 |
| Test and snapshot files (below) | Tests in the plan; counts; goldens iterate over the library |

The seed body was copied from `20261223110000_map_items_tet.sql` (plan said SIM-255's migration; it was renamed). Counts
are from the current code: library 95 -> 96, fixtures 71 -> 72, atlas 740 -> 741.

### Tests added / changed
- `src/server/pet-battle/schema.db.test.ts` (new, 10 tests): one live match per room; per member (four role crossings);
  parallel transactions; challenger = opponent; state, outcome and winner checks; ended rows and fighters fixed; rounds;
  settings; org scope; a deleted room keeps the battle
- `points.db.test.ts` › battle sources (db), 2 tests
- `ranking.db.test.ts` › pet battle rows on the boards
- `reversals.db.test.ts` › battle rows -> 422 not_reversible
- `map-items.db.test.ts` › SIM-260 new org; SIM-260 backfill; SIM-135 counts 78 / 96
- `sources.test.ts`, `sql-sync.test.ts`, `library.test.ts`, `item-spec.test.ts`, `walk-path.test.ts`, `brief.test.ts`,
  `palette.test.ts`: arena / battle source cases and counts
- `placement.golden.test.ts`, `layout.golden.test.ts`: library count; three snapshots updated (additions only)
- `committed-atlas.test.ts` (`SIM_260_KEYS`), `placeholders.test.ts` (`arena.pet` row)

### Checks (actual output summary)
- format:check: "All matched files use the correct format." (2755 files)
- typecheck + check:layers: exit 0, "check-layers: 2613 files, no violations"
- test: "Test Files 1032 passed | 1 skipped", "Tests 11179 passed | 7 skipped". The first run had 1 failure
  (placement golden snapshot not yet updated); updated, then the full run passed.
- build: exit 0
- schema:check: "schema check ok"
- migrate:smoke: "migrate smoke ok"
- test:db: "Tests 1678 passed (1678)"; `src/server/pet-battle` alone: 10 passed

### Previous-build check (criterion 1), tag v0.6.6
Copy from `git archive v0.6.6` in the scratchpad, own database `simap_prev` (dropped afterwards).
1. Old tree: `pnpm install --frozen-lockfile`, `pnpm migrate`, `pnpm seed:dev`, `pnpm build`: all exit 0.
2. Ticket tree `pnpm migrate` on that database: applied `20261223100000_wardrobe_pets_six`,
   `20261223110000_map_items_tet`, `20261223120000_pet_battles`. Each seeded org then had 96 map items, one `arena.pet`.
3. Old standalone server on the migrated database: `/api/readyz` 200, `/api/healthz` 200, `/` 200.
   **Signed-in flows were not run** (no Identity sign-in here: layout save, editor palette, points and boards, gift,
   grant and reverse). The API routes tried answer 503 `identity_config_invalid` without it. Step 4 covers the SQL.
4. Old `pnpm test:db` against the new schema:
   - tag migrations only (baseline): 1653 passed (1653).
   - tag + `pet_battles` only: 1647 passed, 6 failed, all map item counts.
   - tag + all three newer migrations: 1638 passed, 15 failed: the same 6 plus 9 starter-pet count tests in
     `server/wardrobe/pets.db.test.ts` (13 vs 19, 10 vs 16; from `wardrobe_pets_six`, not this ticket).
   - The 6 (the old library has 89 rows; the new seed has 96 = 89 + six Tết + arena):
     `custom-items.db.test.ts` › C11 list limit; `layout.db.test.ts` › a save in an org with no member seeds the
     catalog; `map-items.db.test.ts` › first visit seeds the library catalog once; list returns only the caller's org
     rows; a row with a builtin_key not in the library is not listed; the SIM-135 backfill adds the 18 floors once.
     With `pet_battles` alone they read 96 because the old tree's copy of the seed is replaced by the 96-row body.

### Screenshot
None. The only visible change is the arena in the editor palette and on a map, which needs a signed-in editor. No dev
demo page shows the palette or takes arbitrary fixtures, and adding one is outside the plan. The art is a placeholder
until SIM-262. The PR body should say this.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- SIM-255 slice 2, or any later seed change, must copy this 96-row body.
- SIM-264: settle overdue rows before opening or accepting; an expired challenge holds its slots until its status changes.
- Until SIM-263 an Admin can place two arenas in one room (accepted at plan approval).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: tracked +1603 / -1039 (about 1000 each way is `office.json`), plus 685 new lines (migration, DB test, key).
