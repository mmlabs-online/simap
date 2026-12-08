# Review — SIM-150

## Attempt 1 — 2026-12-08
Verdict: REWORK

### Checks (run by reviewer)
Local throwaway Postgres 16 (`DATABASE_URL=postgres://simap@127.0.0.1:55432/simap`), branch `claude/epic-clarke-u95zsa`, diff vs `origin/main`.
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1718 files, no violations".
- `pnpm test`: exit 0, "Test Files 684 passed | 1 skipped (685)", "Tests 7028 passed | 7 skipped (7035)".
- `pnpm build`: exit 0.
- `pnpm test:db`: exit 0, "Test Files 47 passed (47)", "Tests 743 passed (743)".
- `pnpm migrate` (run twice): "up to date" both times (the DB already had `20261208140000` applied).
- `pnpm schema:check`: exit 0, "schema check ok"; all `30 …` checks pass, plus `31 seat_sets_seed takes the per-org advisory lock`, `31 seed holds the org lock until the transaction ends`, `31 lock released after rollback`.
- `pnpm migrate:smoke`: exit 0, "migrate smoke ok".
- My own pre-lock/post-lock race check (a one-off script in the scratchpad, run against a copy of the DB at `template simap` that I dropped afterwards). Each round: two clients, `begin`, `Promise.allSettled`, and each client commits right after its own statement. 100 rounds per case:
  - post-lock: catalog-but-no-default seed 0/100 failed; first-member insert 0/100 failed; always exactly 1 default.
  - pre-lock (with the SIM-121 body restored via `create or replace`): catalog-but-no-default seed **45/100 failed with 23505 `seat_sets_org_name_key`**; first-member insert 0/100 failed.
  - This matches the impl-log pre-lock record and the README wording.

### Acceptance criteria
- [x] AC1, two concurrent first-member inserts both succeed with one default (separate clients, `Promise.all`). Evidence: `seat-sets.db.test.ts › seat sets concurrency (db) › two first members of a new org on separate clients both succeed with one default (deterministic barrier)` and `› parallel first members of fresh orgs never fail (20 rounds, Promise.all)` are green in `pnpm test:db`. The stress test uses `Promise.allSettled` rather than `Promise.all` so it can report each failure, as the plan asked. That is fine.
- [x] AC2, no re-created default, and a non-default "Standard" clash still fails loudly. Evidence: the SIM-121 hardening tests are unchanged (the diff only appends after line 327) and green. `› parallel member inserts in an org that has a default add no set` is green. schema-check `30 non-default Standard with no default: seed raises 23505 seat_sets_org_name_key` and `30 member insert in an org with a renamed default adds no set` pass.
- [x] AC3, expand-only (R2). Evidence: `db/migrations/20261208140000_seat_sets_seed_lock.sql` contains only `set local lock_timeout = '5s'` and one `create or replace function seat_sets_seed(p_org uuid) returns void`. A `diff` of the function block against `20261208130000_seat_sets_harden.sql` shows only the two added lines (the comment and `perform pg_advisory_xact_lock(hashtext('seat_sets_seed'), hashtext(p_org::text));`). There is no table, index or trigger DDL. The applied migration is untouched: `git diff --name-status` shows only `A` for the new file and `M` for README.md. No app code calls `seat_sets_seed` directly (grep `src`), so the previous image sees the same trigger and signature. schema-check `30 previous-image member insert succeeds` passes. `migrate:smoke` is green.
- [x] AC4, the README note matches the real behaviour. Evidence: the new bullet in `db/migrations/README.md` is appended after the SIM-121 bullet, and the diff has no removed lines. It uses the "fix" wording, with the race scoped to "catalog but no default". It says the first-member path was already serialized by `members_seed_map_items_trg`, and that the two first-member tests passed pre-lock. My independent pre-lock run confirms both statements. The quoted test names match the code exactly. The SQL header comment uses the same "fix" choice.
- [x] AC5, schema:check covers the new seed. Evidence: block 31 (`scripts/schema-check.mjs` after block 30) checks the `prosrc` lock text, that the lock is held in the transaction (with the `& 4294967295` mask), and that it is released after rollback. All three pass.

On the test redesign, which you asked about: committing each client right after its own statement does not weaken the pre-lock evidence. In the plan's original shape, both clients committed only after both statements resolved. Pre-lock, the loser's name-index unique check waits on the winner's uncommitted row, and the winner's commit was gated on the loser, so the test hung until the 5 s statement timeout. That hides the 23505 instead of exposing it. The redesign lets the winner commit, so the loser reaches its real error. My 45/100 pre-lock failures with the same shape confirm it reproduces. The deterministic barrier test was not changed in shape, and the other-org test still guards against a global key, because a global key would make c2 block past 2 s.

### Issues
#### Issue 1 — 🔴 blocker — impl-log does not match the reviewer's run
- **Where**: `work/tickets/SIM-150/impl-log.md`, `### Checks`, the line `` `pnpm test`: 47 files, 743 tests passed. ``
- **Expected**: the real `pnpm test` summary. My run gives "Test Files 684 passed | 1 skipped (685)" and "Tests 7028 passed | 7 skipped (7035)".
- **Actual**: 47 files and 743 tests are the `pnpm test:db` numbers, so the `pnpm test` result is not recorded. The `pnpm test:db` line says only "exit 0". Under the reviewer rules, a mismatch between impl-log and the reviewer's run is a blocker.
- **Fix instruction**: re-run `pnpm test` and record its real "Test Files … / Tests …" summary lines. Record `pnpm test:db` with its own summary ("47 passed (47)", "743 passed (743)" or whatever the re-run prints). Do not change any code.

### Rules (CLAUDE.md)
No violations found. R2: a new forward-only, expand-only migration, and the applied file is not edited. R6: the function stays scoped by `p_org`, and the lock key is per org. R1 and R7: no app code changed. R5: the new behaviour has DB tests and scripted checks.

### Blockers from review agents
None.

### Nits (do not block)
- 💭 The diff vs `origin/main` also carries orchestrator board edits: `work/backlog.md` (SIM-150 IN_PROGRESS, BUG-022 MERGED), `work/tickets/BUG-022/ticket.md` and `work/ming-todo.md` M-150. These are workflow files, not implementer scope, but make sure the PR is meant to carry them.
- 💭 The impl-log pre-lock section does not record where c2 waited in the deterministic test. The plan marked this optional.

### Follow-ups (out of scope)
- None beyond the existing SIM-121 follow-ups: a truncate guard, an org-purge migration and `search_path` hardening.

## Attempt 2 — 2026-12-08
Verdict: PASS

### Checks (run by reviewer)
Local throwaway Postgres (`DATABASE_URL=postgres://simap@127.0.0.1:55432/simap`), HEAD `64f4df78`, diff vs `origin/main`.
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck`: exit 0. `pnpm check:layers`: exit 0, "check-layers: 1718 files, no violations".
- `pnpm test`: exit 0, "Test Files 684 passed | 1 skipped (685)", "Tests 7028 passed | 7 skipped (7035)".
- `pnpm build`: exit 0.
- `pnpm test:db`: exit 0, "Test Files 47 passed (47)", "Tests 743 passed (743)".
- `pnpm migrate:smoke`: exit 0, "migrate smoke ok".
- `pnpm schema:check`: exit 0, "schema check ok"; `31 seat_sets_seed takes the per-org advisory lock`, `31 seed holds the org lock until the transaction ends` and `31 lock released after rollback` pass.

### Change since attempt 1
`git diff c7969803..HEAD --stat`: only `work/tickets/SIM-150/impl-log.md` (+21, commit `0e2a8778`) and `work/tickets/SIM-150/ticket.md` (State REWORK -> REVIEW, orchestrator commit `64f4df78`). No code, migration, test or script changed, so the attempt 1 code review, the AC evidence and the pre-lock race reproduction (45/100 failures with 23505 before the lock, 0/100 after) still hold.

### Attempt 1 blocker
- Issue 1 (impl-log check summaries): fixed. impl-log `## Attempt 2 (REWORK)` → `### Checks (re-run)` records `pnpm test` as "684 passed | 1 skipped (685)" / "7028 passed | 7 skipped (7035)" and `pnpm test:db` as "47 passed (47)" / "743 passed (743)". Both match my run exactly. It also records that the attempt 1 `pnpm test` line was wrong (those were the `test:db` numbers).

### Acceptance criteria
- [x] AC1 to AC5: unchanged from attempt 1, and the evidence was re-confirmed by this run (the `seat sets concurrency (db)` tests are green in `pnpm test:db`; schema-check blocks 30 and 31 pass; `migrate:smoke` is green). Ming verification after merge: none listed in plan.md.

### Rules (CLAUDE.md)
No violations (same as attempt 1; nothing in code changed).

### Blockers from review agents
None.

### Nits (do not block)
- 💭 The attempt 1 `### Checks` block in impl-log still has the wrong `pnpm test` line. The attempt 2 correction is enough, since the log is append-only.
- 💭 The board edits (`work/backlog.md`, `work/ming-todo.md`, `work/tickets/BUG-022/ticket.md`) are in the diff vs `origin/main`. The orchestrator confirmed they are intended for the PR.

### Follow-ups (out of scope)
- None beyond the existing SIM-121 follow-ups (a truncate guard, an org-purge migration, `search_path` hardening).
