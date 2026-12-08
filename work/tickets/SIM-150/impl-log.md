# Impl log — SIM-150

## Attempt 1

### Pre-lock run (current SIM-121 `seat_sets_seed`, no migration yet)
PG 16.15. Run 4 times (`vitest run -c vitest.db.config.ts src/server/seat-sets`).
- `two first members ... (deterministic barrier)`: pass (4/4).
- `parallel first members of fresh orgs never fail (20 rounds, Promise.all)`: pass (4/4). Confirms the first-member path is already serialized by `members_seed_map_items_trg`.
- `concurrent seeds in an org with a catalog and no default end with one default (20 rounds)`: FAIL 4/4. Error 23505, constraint `seat_sets_org_name_key`, failing rounds 2, 4, 17, 10.
- `parallel member inserts in an org that has a default add no set`, `seeds of different orgs do not wait on each other`, all existing tests: pass.
- Test-design note: the first run of the two stress tests timed out (5 s) because both clients waited to commit until both statements finished, so the second blocked on the first. Fixed in the test (each client commits right after its own statement), not to hide a failure.
Result: a real race exists (fix, not hardening) but only for an org with a catalog and no default.

### Post-lock run
After `20261208140000_seat_sets_seed_lock.sql`: `pnpm migrate` twice (applied, then "up to date"); seat-sets DB file run 4 times: 46/46 pass each time.

### Files touched
- `db/migrations/20261208140000_seat_sets_seed_lock.sql` (new): required by ticket scope, AC 3.
- `db/migrations/README.md`: new SIM-150 bullet (SIM-121 bullet unedited), AC 4.
- `src/server/seat-sets/seat-sets.db.test.ts`: `seat sets concurrency (db)` describe, 5 tests, AC 1/2.
- `scripts/schema-check.mjs`: block 31, AC 5.

### Checks
- `pnpm format:check`: all matched files use the correct format.
- `pnpm typecheck && pnpm check:layers`: ok, "1718 files, no violations".
- `pnpm test`: 47 files, 743 tests passed.
- `pnpm build`: ok.
- `pnpm test:db`: exit 0.
- `pnpm schema:check`: "schema check ok" (31 x3 pass).
- `pnpm migrate:smoke`: "migrate smoke ok".

### Out-of-plan files
None.

### Follow-ups
None.

### Scope self-check
Only plan files changed; the migration is a single `create or replace function` with the SIM-121 body plus the lock line.

## Attempt 2 (REWORK)

Fixes review blocker 1 (impl-log mismatch). No code changes.

### Checks (re-run)
- `pnpm test`: exit 0. "Test Files  684 passed | 1 skipped (685)", "Tests  7028 passed | 7 skipped (7035)".
- `pnpm test:db` (local DATABASE_URL): exit 0. "Test Files  47 passed (47)", "Tests  743 passed (743)".
- Correction: the Attempt 1 line "`pnpm test`: 47 files, 743 tests passed" was wrong; those are the `pnpm test:db` numbers.

### Files touched
None (impl-log.md only).

### Out-of-plan files
None.

### Follow-ups
None.

### Scope self-check
Only impl-log.md changed.
