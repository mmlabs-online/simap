# BUG-030: seat-set-art DB test can time out and hang the pool under load

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S3 |
| Priority | P2 |
| Size | S |
| Areas | db |
| Gate | none |
| Found in | local full `pnpm test:db` during the SIM-209 review (2026-12-12) |
| Introduced in | unknown |
| Depends on | — |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-12 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/460 |

## Report
Seen during batch 2026-12-12-1, not by Ming. In one full `pnpm test:db` run, `src/server/seat-sets/seat-set-art.db.test.ts` failed with a 15 s test timeout and then a 60 s `afterAll` hook timeout. Other worktrees were running checks at the same time. The next full run and two runs of the file alone passed. The SIM-209 diff does not touch this file.

## Environment
Local Postgres 16, `vitest.db.config.ts` (`testTimeout` 15000, `hookTimeout` 60000, `fileParallelism: false`), machine under load.

## Steps to reproduce
Run the full `pnpm test:db` while another heavy job (a build or a second test run) loads the machine. The failure is intermittent.

## Expected
The test passes under load. If it fails, it fails fast with a clear assertion, and `afterAll` still closes the pool.

## Actual
The test times out. Then `afterAll` (`pool.end()`) hangs until the 60 s hook timeout.

## Root cause
Suspected; to be confirmed in the plan. The lock-wait test (around `seat-set-art.db.test.ts:268-290`) works like this:
- It holds the `insert into seat_set_art` query behind a gate.
- It sleeps a fixed 100 ms.
- It then starts `updateSeatSet` and expects `waitForLockWait` to be true before calling `hold()`.

Under load, the art write may not have taken its lock within 100 ms, or the wait check runs out. Then an `expect` throws before `hold()`. The gated client is never released, so `pool.end()` in `afterAll` waits forever.

## Scope
- Make the test independent of the 100 ms sleep. For example, wait until the art write has really reached the gated insert, or until its lock is visible.
- Release the gate in a `finally`, so a failed assertion never leaves a client checked out.

## Out of scope
- Product code (`src/server/seat-sets/**` non-test files).
- Raising the global timeouts.

## Acceptance criteria
- [ ] The lock-wait test no longer relies on a fixed sleep.
- [ ] A failing assertion in that test releases the gate. Check this by forcing a failure locally and seeing that `afterAll` does not hang.
- [ ] The file passes in a repeated loop while the machine is under load (impl-log). With SIM-210 merged, `pnpm test:db <file>` works.
- [ ] All checks pass.

## Technical notes
- Test level: DB tests. Record the loop evidence in impl-log.

## Notes / answers from Ming
- Plan approved (2026-12-12, batch 2026-12-12-2): defaults accepted (D197).
- Merge approved (2026-12-12, batch 2026-12-12-2).

## Handoff
- 2026-12-12 — claude — BACKLOG; created from the batch 2026-12-12-1 follow-ups (Ming: "tạo ticket cho mấy follow-up đó luôn").
- 2026-12-12 — claude (batch 2026-12-12-2) — PLANNING → IN_PROGRESS → REVIEW → REWORK → REVIEW → DONE. Test-only fix of the seat-set-art lock-wait test: a `reached` signal replaces the 100 ms sleep, `try/finally` releases the gate, and (rework 1) `slow.connect` returns a `{query, release}` wrapper instead of patching the pooled client, whose dropped pg-pool callback could hang a later `pool.query` and `pool.end()` (the next-test timeouts seen under load). Re-review PASS; 80/80 load-loop runs green across both review rounds; security: no 🔴, diff confirmed test-only. Agent calls: planner 1 (sonnet), implementer 2, reviewer 2, security 1 (sonnet). Merge approved (D197).
- 2026-12-12 — claude — DONE → MERGED. PR #460 squash-merged by agent (batch 2026-12-12-2; real tier low; merged on Ming's explicit "cho merge cả 2", D197).
