# BUG-031 security review

BUG-031 security review: no blockers. Nothing needs fixing before merge.

Limits: I had no Bash or git, so I could not run `git diff`. I read `work/tickets/BUG-031/impl-log.md` and all of `src/server/points/ranking.db.test.ts` directly. "No product code changed" rests on the impl-log's claim of one test file and no migration. I did not check it against the diff. I did not read any `.env*`.

🟢 Passes
- Rollback: `src/server/points/ranking.db.test.ts:285-297` opens `begin` and always reaches `rollback` in `finally`. `c.release()` sits in a nested `finally`, so the connection is released even if the rollback throws. The drops at `:288` cannot be committed. The index names are constants (`:245-249`), so the `drop index ${name}` interpolation is not an injection risk.
- Test DB guard: `assertTestDb(pool)` runs in `beforeAll` (`:8-11`) on a pool from `testPool()`. Every query, including `explainWithout`, goes through that pool.
- Secrets and personal data: none. The data is fake (`member "A"`, `randomUUID()` refs, fixed dates).
- Org scoping (R6): nothing was weakened. The EXPLAIN tests seed a fresh org with `newOrg()`/`setup()` and pass that `orgId` as `$1` to `RANKING_SQL` (`:289`). The `readRanking` tests at `:229-243` are still org-scoped. I could not diff, so I cannot confirm that no earlier R6 assertion was removed in the rewrite.

🟡 Notes (non-blocking)
- `:288`: `drop index` takes an ACCESS EXCLUSIVE lock on `points_ledger` until the transaction ends. If the test DB is shared across parallel vitest workers, other tests that touch `points_ledger` would wait. `lock_timeout = '5s'` at `:286` bounds the wait, but it could cause flaky timeouts. The impl-log reports 10 repeat runs and a full `test:db` run, all green, so this looks fine in practice.
- `:292-296`: if the `rollback` itself fails, the connection goes back to the pool with the transaction aborted. `c.release(true)` would destroy it instead. Unlikely, and it affects test hygiene only.
- `:302`: `toEqual([TARGET_IDX])` still depends on planner statistics. `points_ledger_org_id_key` and `points_ledger_org_member_source_ref_key` cannot be dropped. The impl-log already records this as residual risk, and the control test at `:305-308` reduces it.

## Orchestrator check (2026-12-12)
`git diff --stat origin/main...HEAD`: only `src/server/points/ranking.db.test.ts` and `work/tickets/BUG-031/*` changed. No product code.
