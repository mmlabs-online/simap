## Attempt 1 — 2026-12-18
Verdict: PASS

### Checks (run by reviewer)
Run on branch `claude/zen-newton-sm297o` at implementation commit `5893a156`, compared with `origin/main` (`ee9fb5f9`). DB checks used `DATABASE_URL=postgres://simap@127.0.0.1:5432/simap` (local only).
- `pnpm format:check`: "All matched files use the correct format." exit 0
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: "check-layers: 2579 files, no violations" exit 0
- `pnpm test` (full): Test Files 1016 passed | 1 skipped; Tests 10902 passed | 7 skipped, exit 0
- `pnpm build`: exit 0
- `pnpm migrate:smoke`: "migrate smoke ok" exit 0
- `pnpm schema:check`: "schema check ok", 0 FAIL lines. It includes "1 later run applies wardrobe_pets_snake_white" and all five 46d checks pass.
- `pnpm test:db src/server/wardrobe/pets.db.test.ts`: 1 file, 26 tests passed, exit 0
- Extra: `pnpm test:db src/server/wardrobe/wardrobe.db.test.ts src/server/character-options/character-options-edit.db.test.ts`: 2 files, 23 tests passed. These files are also changed in this branch.

### Acceptance criteria
- [x] Runs only after GAME-050 is merged. Evidence: `origin/main` head `ee9fb5f9` "board — GAME-050 MERGED". `scripts/sprites/pets.test.ts:85` now checks `expect(PET_IDS).toEqual([...LIB_PET_IDS])`, and the prefix and slice assertions are gone. The full `pnpm test` is green.
- [x] Every existing org and every new org has exactly one White snake: visible, not recolourable, 500. Evidence:
  - The migration's seed row is at `db/migrations/20261218120000_wardrobe_pets_snake_white.sql:26` and the per-key backfill at `:33-37`.
  - schema-check 46 runs `petsOk` with 10 pets for every org in the union, the previous-image member insert and a bare org. 46d checks `whiteOrg`, `unmarkedOrg3` and the older-stage orgs.
  - These db tests pass: `pets.db.test.ts:377` (backfill), `:423` (unmarked org), and the new-org and previous-image tests at 10 rows.
- [x] Re-running, or an org that already has the key, adds nothing and keeps Admin edits. Evidence:
  - `pets.db.test.ts:398` (re-run deep-equal) and `:407` (an edited 'Pearl' row, hidden, 50, sort 10, is kept as one row).
  - schema-check "46d whiteEditOrg keeps its edited snake_white (one row) and its other rows".
  - The global "no duplicate (org_id, builtin_key)" check passes.
  - The backfill and the seed use only `on conflict do nothing` and never update a row (`:27`, `:37`).
- [x] R6. Evidence: `pets.db.test.ts:435`. B gets its own `snake_white` with an id that is not A's, and A's 'Pearl' row survives. B's list has none of A's ids. B's PATCH of A's row gives 404 `not_found`, and B's reorder with A's ids gives 422 `invalid_order`. Each backfilled row takes `org_id` from its own `character_option_catalogs` row (`:34`).
- [x] Forward-only, and the previous image works with the new row (R2). Evidence:
  - The file is new, and no applied migration is changed (`git diff --stat` touches only the new file and `README.md` under `db/migrations`).
  - It has no DDL apart from `create or replace` of `wardrobe_pets_seed`, with the same name and signature.
  - `20261218120000` sorts after the newest file on `origin/main` (`20261218090000`).
  - `migrate:smoke` passes. schema-check stage 15 then the later run, and the "46 previous-image member insert seeds 7 clothing items and 10 pets" check, pass.
  - Runtime `PET_IDS` users outside tests are only `src/lib/wardrobe/seed.ts` and `src/app/dev/roommap-busy/*`. None is under `src/server/**` or `src/ui/**`, so the previous image does not filter the new row.
  - The 9 old `values` rows are the same as GAME-048's apart from spacing (see Issue 1).

D229 → D230 consistency: D230 is recorded at `work/decisions.md:237`. Every new citation uses D230:
- the migration (`:1`)
- `db/migrations/README.md:479`
- `docs/spec-v1.md:2805` and `:4970`
- `src/lib/sprites/wardrobe.ts:59`
- `src/lib/wardrobe/seed.ts:29`
- `src/lib/wardrobe/seed.test.ts:40`

Every `D229` in the code, spec and README is about Tết (spec :1464, :1532, :1586, :5284). The only "White snake" + D229 mentions left are in the approved `plan.md` (historical; DM-7 said "next free D-number"), and the impl-log records the deviation.

Scope: all 16 changed files are in the plan's file list. `work/decisions.md` and `work/ming-todo.md` were assigned to the orchestrator in the plan. The impl-log lists them as orchestrator-requested, and their content matches DM-7 and the *Ming verification* text (M-G51 at `work/ming-todo.md:15`).

### Issues
#### Issue 1 — 🟡 should-fix — migration header accuracy (High path, permanent once applied)
- **Where**: `db/migrations/20261218120000_wardrobe_pets_snake_white.sql:2` and `:17-25`
- **Expected**: The plan says: "Keep the GAME-048 column alignment for the existing 9 rows so the diff shows only the added row". AC 5's verification asks for the 9 old rows to be "byte-identical" with `20261217180000_wardrobe_pets_boys.sql:17-25`. The header says "the GAME-048 body, 9 rows byte for byte + 1".
- **Actual**: The 9 old rows were realigned (one extra space after each key and name), so they are not byte for byte. When spaces are squeezed they are identical (checked with `diff` after `tr -s ' '`), so the behaviour is the same.
- **Fix instruction** (before merge, while the file is unapplied): either put back GAME-048's exact spacing on lines 17-25 (the `snake_white` row may stay unaligned, as the plan allows), or change the header on line 2 to "the GAME-048 body, 9 rows unchanged apart from spacing, + 1". Do not touch any other line.

### Rules (CLAUDE.md)
No violations found.
- R1: lib changes are pure.
- R2: new forward-only file; the README entry is at :479.
- R6: inserts are per org from that org's catalog row; the db test covers it.
- R3 and R7: not touched.
- R4: in plan.
- R5: tests were added and are green.

### Blockers from review agents
None.

### Nits (do not block)
- `work/tickets/GAME-051/impl-log.md`, *Checks*, says "test (full): see final report" and does not record the result. The reviewer's run is green (10902 passed).
- The `-- Unmarked orgs` comment (`:39`) now names `20261217180000` as the union source, which is correct. GAME-048's own comment named `20261217140000`, so the reference chain is fine.

### Ming verification after merge (not verified here, carry to the PR)
- Before the release: take the pre-release DB backup (M-G51).
- After the release, in a real org: Configurations → Characters → Items → Pets shows White snake after Coat boy at 500 cookies, and the shop shows the same. Buy it, equip it, and see the white snake on the map on the light and the dark floor. Rename or hide it, then reload.

### Follow-ups (out of scope)
- A generic per-key pet backfill helper. This is the third copy of the pattern (DM-8, carried over from GAME-048).

## Orchestrator fix after review (2026-12-18)
- Should-fix applied: migration header line 2 now says "its 9 rows unchanged apart from column spacing + 1" (was "byte for byte"). Comment only; no SQL change.
