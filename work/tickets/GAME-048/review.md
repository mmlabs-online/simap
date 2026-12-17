## Attempt 1 — 2026-12-17
Verdict: PASS

### Checks (run by reviewer)
Run on the branch at `71cc5111` (implementation `f34508de`). DB checks used a reviewer-started throwaway Postgres 16 on 127.0.0.1:54331 (fresh `initdb`, stopped and deleted afterwards; no shared DB, no `.env*` read).
- `pnpm format:check` — "All matched files use the correct format.", exit 0
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 2554 files, no violations"
- `pnpm test` — Test Files 1008 passed | 1 skipped; Tests 10702 passed | 7 skipped (matches impl-log)
- `pnpm build` — exit 0
- `pnpm migrate:smoke` — "migrate smoke ok", exit 0
- `pnpm schema:check` — "schema check ok", exit 0, 0 failures; includes "1 later run applies wardrobe_pets_boys", section 46 at 9 pets, 46b, and all four 46c checks
- `pnpm test:db` — Test Files 95 passed; Tests 1588 passed (matches impl-log)

### Acceptance criteria
- [x] Runs only after GAME-047 and GAME-049 are merged. Evidence: the plan's DM-5 says both are MERGED. `scripts/sprites/pets.test.ts` now checks `expect(PET_IDS).toEqual([...LIB_PET_IDS])`, which ties the lib list to the art script list, and it passes in `pnpm test`.
- [x] Every existing and new org has exactly one Chibi boy and one Coat boy, each at 500, visible and not recolourable. Evidence: the migration `db/migrations/20261217180000_wardrobe_pets_boys.sql` has a 9-row function body (:16-25) and the per-key backfill (:32-37). In schema:check, section 46 passes "every pre-existing org (union) … exactly the 9 bundled pets", "previous-image member insert seeds 7 clothing items and 9 pets" and "46c boyOrg: … exactly 2 boy rows at sort 7, 8, price 500, visible, not recolourable". In `pets.db.test.ts`, "a new org's first member seeds 9 pets…" passes, along with "GAME-048 backfill…" and "GAME-048 an unmarked org … gets all 9".
- [x] Re-running the seed, or an org that already has a key, adds nothing and keeps Admin edits. Evidence: `pets.db.test.ts › GAME-048 re-running the migrations adds nothing`, `› GAME-048 an org with an Admin-edited coat_boy … one coat_boy row` and `› idempotent: … keep 9 pets` all pass. In schema:check, "46c coatOrg keeps its edited coat_boy (one row) …" and "46b no org has a duplicate (org_id, builtin_key)" pass. The backfill uses `on conflict do nothing` and never updates a row.
- [x] Another org's pet rows are never visible or editable (R6). Evidence: `pets.db.test.ts › GAME-048 R6 backfill …` passes. In it, B's list has none of A's ids, B's PATCH of A's `chibi_boy` gives 404 `not_found`, B's reorder with A's ids gives 422 `invalid_order`, and A's edited `coat_boy` survives. Every inserted row takes `org_id` from its own catalog row (migration :33-36).
- [x] The migration is forward-only and the previous image keeps working with the new rows (R2). Evidence: no DDL beyond `create or replace` with the same name and signature. A diff against `20261217140000_wardrobe_pets_more.sql` shows the 7 old rows are byte-identical, with only 2 rows added and the backfill keys and comment changed. The applied GAME-045 file is untouched. The README entry (`db/migrations/README.md:469-478`) has a rollback note. In schema:check, the previous-image member insert gives 7 clothing items and 9 pets. I accept the plan's *Previous image* analysis: no runtime filter on `PET_IDS`. `PET_IDS` is not imported under `src/server/**` or `src/ui/**`.

Ming verification after merge (not verified here, carry to the PR):
- Before the release, take the pre-release DB backup.
- After the release, in a real org, check Configurations → Characters → Items → Pets. Chibi boy and Coat boy should follow Snowman at 500 cookies each, and the shop should show the same. Buy one, equip it, and see it on the map. Rename or hide one, then reload.

### Issues
None.

### Scope
- Every changed file is in the plan's file list except two DB test files: `src/server/character-options/character-options-edit.db.test.ts` (:301, :312) and `src/server/wardrobe/wardrobe.db.test.ts` (:145-166). impl-log lists and justifies both under *Out-of-plan files*. Each changed a hard-coded 7-pet count (14 items) to 9 (16), and the change follows directly from the seed change. Without it, `pnpm test:db` fails. This is justified.
- The only High path changed is `db/migrations/**` (the new migration and the README), and the plan names both. The plan was approved by Ming on 2026-12-17.
- `BUNDLED_ITEMS`, `seedIfMissing` and the routes are not changed. The plan justifies this under *Not changed, on purpose*, and I agree.

### Rules (CLAUDE.md)
No violations found. Checks by rule:
- R1: lib stays pure. Only the `*.db.test.ts` reads migration files.
- R2: forward-only, with no edit to an applied migration.
- R6: rows are scoped per org, and the R6 db test passes.
- R3 and R7: not touched.
- R4: no unjustified out-of-plan changes.
- R5: checks are green and the new behaviour has db and schema-check tests.

### Blockers from review agents
None.

### Nits (do not block)
- The branch is one merge behind `origin/main` (SIM-229.2, #533). That merge adds no migration (the newest on `origin/main` is `20261217170000`), so `20261217180000` still sorts last. Still, re-check the timestamp right before opening the PR.
- Schema-check stage 13 copies every file `< 20261217180000`, so stage 12's `lottery_interval_minutes` now applies during the stage 13 run instead of the final run. The stage 12 data checks and the "later run applies lottery_interval_minutes" check still pass, because `laterOnly` includes `stage13Lines`. This is the same pattern as the earlier stages. It is only a note for whoever adds stage 14.

### Follow-ups (out of scope)
- DM-6: if a third pet seed ticket comes, generalise the per-key backfill into a helper.
