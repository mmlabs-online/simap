# Review — SIM-121

## Attempt 1 — 2026-12-08
Verdict: PASS

Reviewed commit 1b555523 (diff `origin/main...HEAD`). High tier (`db/migrations/**`): Ming merges.
DB checks run against the throwaway local Postgres 16 (`127.0.0.1:55432/simap`) only.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0 (next typegen + tsc --noEmit).
- `pnpm check:layers` — exit 0, "1687 files, no violations".
- `pnpm test` — exit 0, 671 files passed / 1 skipped; 6949 tests passed / 7 skipped.
- `pnpm build` — exit 0.
- `pnpm test:db` — exit 0, 47 files, 738 tests passed. Verbose run of `seat-sets.db.test.ts`: 19 passed, including all
  7 "seat sets hardening (db)" tests.
- `pnpm schema:check` — exit 0, "schema check ok"; all 9 section-30 lines pass.
- `pnpm migrate:smoke` — exit 0, "migrate smoke ok".
- Migration pre-check (plan's one-off scripted check, not run by the implementer for lack of Postgres; run here): the
  `do` block from `20261208130000_seat_sets_harden.sql:7-16`, executed in one transaction that is rolled back,
  passes (`DO`) on the current data, then after inserting an org with `map_items_seed` + a non-default "Standard" and
  no default it raises `SIM-121: an org has members or seat sets but no default seat set; fix the data first`.
  Rolled back; afterwards 0 seat sets without a default in their org.
- impl-log vs. reviewer: impl-log honestly records the DB checks as NOT RUN; all now run green here. No mismatch.

### Acceptance criteria
- [x] Deleting the default seat set, or setting its `is_default` to false, is refused by the database — evidence:
  guard `20261208130000_seat_sets_harden.sql:19-37` (`before delete or update of is_default, org_id`, 55000
  `seat_sets_default_kept`; `is_default` is `not null`, so `not new.is_default` cannot be bypassed with NULL);
  tests "deleting the default set is refused (55000 seat_sets_default_kept)", "un-defaulting the default set is
  refused", "moving the default set to another org is refused" — pass; schema-check "30 default set delete / un-default
  / org move refused" — pass.
- [x] A member insert in an org that already has (or had) a default set does not insert another "Standard" — evidence:
  seed `20261208130000_seat_sets_harden.sql:41-49` (`where not exists (... is_default)` + `on conflict (org_id) where
  is_default`); test "a member insert after the default was renamed adds no Standard" and existing "a new member seeds
  exactly one Standard default set" / reseed tests — pass; schema-check "30 member insert in an org with a renamed
  default adds no set" — pass. "Had = has" holds because the guard makes the default undeletable and unmovable, and the
  pre-check proves it held before.
- [x] A non-default set named "Standard" does not make the seed skip silently — evidence: test "seed in an org with a
  non-default "Standard" and no default raises 23505 seat_sets_org_name_key" (direct seed and member insert, member not
  created) — pass; schema-check "30 non-default Standard with no default: seed raises 23505" — pass.
- [x] The previous image keeps working (expand only) — evidence: migration has only a read-only pre-check, a new
  function + trigger, and `create or replace` of `seat_sets_seed(uuid) returns void` with the same signature; no table,
  column, index, constraint or data change. No non-test code in `src/`, `scripts/` or `db/` deletes a seat set or writes
  `is_default`/`org_id` of one (grep: only reads in `src/server/layout/save.ts:106`, `layout.ts:97`); `edit.ts` updates
  name/mode/keys/hidden only. Test "a non-default set can still be deleted and renamed; the default can still be renamed
  and edited" and schema-check "30 previous-image edit of the default", "30 non-default set delete succeeds", "30
  previous-image member insert succeeds" — pass. R2 expand/contract: no contract step needed.

Batch 2026-12-08-1 answers (all at defaults): Q17 no truncate guard — none added (README says "No truncate guard");
Q18 fail loudly on the name clash — the seed raises 23505 and the member insert fails; Q19 loud deploy failure
acceptable — the pre-check raises 55000 before any change, in the migrator's single transaction.

### Ming verification after merge
- Before the release is deployed, run the plan's Q3 query on the shared Postgres and confirm it returns no rows:
  `select o.org_id from (select org_id from seat_sets union select org_id from members) o where not exists (select 1
  from seat_sets d where d.org_id = o.org_id and d.is_default)`. Otherwise the `migrate` container fails with the
  SIM-121 message and nothing changes.

### Issues
None.

### Scope
Changed files match the plan's file list. Only difference: migration timestamp `20261208130000` instead of
`20261208120000` (taken by SIM-089's `20261208120000_presence_status.sql`), recorded in impl-log and anticipated by the
plan's Assumptions; README names the new file. `work/backlog.md`, `work/batches/2026-12-08-1.md` and the ticket files
are workflow bookkeeping.

### Rules (CLAUDE.md)
No violations found. R2: new forward-only, expand-only migration; `20261203120000_seat_sets.sql` untouched; README has
the rollback note. R6: guard and seed act per row / per `p_org`. R7: no route change; no API path can reach the new
errors. R1/R3: not touched. R4: within plan. R5: checks green, new DB tests and schema-check section.

### Blockers from review agents
None.

### Nits (do not block)
- `scripts/schema-check.mjs:2849` — `defCount` counts all of the org's seat sets, not only defaults; the name reads as
  "default count". The check is still correct (it should be exactly one set). A name like `setCount` would be clearer.
- `work/tickets/SIM-121/impl-log.md:9` says 6 tests; the describe block has 7.

### Follow-ups (out of scope)
- Pin `search_path` on the plpgsql functions (already out of scope in the ticket).
- Optional `truncate seat_sets` guard, if ever wanted (Q17 default: no).
