## Attempt 2 (re-review of rework 1, 9481ab16) — 2026-12-12
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: exit 0, "2268 files, no violations"
- `pnpm test`: exit 0, Test Files 893 passed | 1 skipped (894); Tests 9255 passed | 7 skipped (9262)
- `pnpm build`: exit 0
- `pnpm test:db` (full, local `simap` DB): exit 0, Test Files 76 passed (76); Tests 1186 passed (1186)
- Load loop: 30x `pnpm test:db src/server/seat-sets/seat-set-art.db.test.ts` while `pnpm build` and `pnpm test` (unit) ran in parallel loops (7 builds and 1 full unit run finished during the loop; loadavg 2.4 to 5.2 on 4 cores). **30/30 passed**, 13/13 tests each run. Across attempt 1 and 2 I ran 80 loop runs in total, all green.

### Issue 1 from attempt 1: resolved
- `seat-set-art.db.test.ts:272-283`: `slow.connect` now returns `{ query, release }`. `query` gates the insert and then delegates to `c.query(t, v)` (`:280`); `release` delegates to `c.release()` (`:282`). Nothing assigns to the pooled client any more (a grep for `as any).query` finds nothing). The client goes back to the pool unmodified, so pg-pool's callback-form `client.query(text, values, cb)` (pg-pool `index.js:467`) works on it again.
- Scratch proof (outside the repo, not committed), run against the same `pg`:
  - New shape (wrapper; begin/select/commit; release): `hasOwnProperty(c, "query")` is false, three parallel `pool.query` calls resolve, and `pool.end` completes.
  - Old shape (control, re-run): "pool.query HUNG (callback dropped)" and "pool.end() HUNG".
- The implementer's in-test one-off proof (3 parallel `pool.query` calls after the lock-wait test resolve) agrees.

### withTx client contract
- `TxClient` is `{ query(text, values?): Promise<{ rows }>; release(): void }` (`src/server/db/tx.ts:3-6`).
- `withTx` calls only `client.query("begin"/"commit"/"rollback")` and `client.release()` with no argument (`tx.ts:12-26`). Dropping `release`'s optional `err` therefore changes nothing.
- Inside the art tx, the client is passed only to `orgQuery` (`src/server/http/org-scope.ts:15-25`, calls `db.query`), `writeAudit(c, …)` (`src/server/audit/write.ts:7`, `Db`) and `loadSetArt(c, …)` (`src/server/seat-sets/seat-sets.ts:36`, `Query`). These are query-only types, and the wrapper provides `query`.
- The full typecheck passes.

### Acceptance criteria
- [x] The test no longer relies on a fixed sleep. Evidence: the `reached` signal plus the bounded race (`:289-297`). The only `setTimeout` is the 5 s bound (`:292`), which is cleared.
- [x] A failing assertion releases the gate and `afterAll` does not hang. Evidence: the `finally` with `hold()` + `Promise.allSettled` (`:306-310`). impl-log attempt 2 shows the forced failure ending in 716 ms with no hook timeout. A client can no longer be left poisoned in the pool (above).
- [x] The file passes in a repeated loop under load. Evidence: impl-log 20/20 (loadavg up to 7.9); reviewer 30/30 (above).
- [x] All checks pass (above).

### Scope / rules
- The diff against origin/main touches only `src/server/seat-sets/seat-set-art.db.test.ts` and the ticket's work files. No product code, no fixtures, no config (R4).
- R5: checks green. No other rule touched. No violations found.

### Nits (do not block)
- None new.

### Follow-ups (out of scope)
- None. The implementer's "next test timed out" follow-up is explained by attempt 1's Issue 1, which is now fixed. No other DB test patches a pooled client's `query`.

## Attempt 1 — 2026-12-12
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: exit 0, "2268 files, no violations"
- `pnpm test`: exit 0, Test Files 893 passed | 1 skipped (894); Tests 9255 passed | 7 skipped (9262)
- `pnpm build`: exit 0
- `pnpm test:db` (full, local `simap` DB): exit 0, Test Files 76 passed (76); Tests 1186 passed (1186); 38.5 s
- Loop 1: 20x `pnpm test:db src/server/seat-sets/seat-set-art.db.test.ts` with a parallel `pnpm build` loop. 20/20 passed, each run 13/13 tests. The builds were cached (about 5 s each, loadavg about 2 on 4 cores), so this was light load.
- Loop 2: 30x the same file with parallel `pnpm build` and `pnpm test` (unit) loops, loadavg rising to 5.5 on 4 cores. 30/30 passed, each run 13/13 tests.
- I could not reproduce the implementer's 2 failures of the next test in 50 runs.

### Acceptance criteria
- [x] The lock-wait test no longer relies on a fixed sleep. Evidence: `seat-set-art.db.test.ts:276-279` signals `reached()` at the gated insert. `:289-296` waits on it with a 5 s bound and a clear message, and the timer is cleared. `setTimeout(r, 100)` is gone; the only `setTimeout` left is the bound at `:291`.
- [x] A failing assertion in that test releases the gate. Evidence: `:305-309` runs `finally { hold(); await Promise.allSettled(...) }`. impl-log has the forced-failure proof: the unfixed file hit the 60 s `afterAll` hook timeout, while the fixed file failed fast in 696 ms. The code agrees: `withTx` always releases its client in `finally` (`src/server/db/tx.ts:24-26`).
- [ ] The file passes in a repeated loop under load. FAILED, see Issue 1. My 50/50 runs are green. But the implementer's own evidence has 2 failures in 80 runs, both with the exact symptom pair this ticket is meant to remove: a 15 s test timeout and then a 60 s `afterAll` hang. The test still contains a mechanism that produces that pair.
- [x] All checks pass (above).

### Investigation: can the rewritten test leave state that slows the next test?
I read `art.ts:63-127`, `edit.ts:146-200`, `tx.ts`, `seats.ts:56` (`inTx`) and pg-pool 3.14.0.
- **No open transaction or lock after a passing run.** On the pass path, `art` and `upd` are awaited (`:302-303`) before the test returns. Both go through `withTx`, which commits (or rolls back) and then releases the client in `finally` (`tx.ts:12-26`). The art tx's `for share` lock ends at its commit.
- **No timers left.** The race timer is cleared (`:295`). `waitForLockWait` polls with 25 ms sleeps until it returns.
- **`upd` always settles.** The `finally` at `:308` settles `art` and `upd`. On the pass path both are already settled.
- **A poisoned pool client is left behind (real hazard; the line already exists on origin/main and the rewrite keeps it).** `:275` replaces `query` on the pooled client with `async (t, v) => ...`. That client then goes back to the pool through `withTx`'s `client.release()`, and it is still patched. pg-pool's `pool.query` calls `client.query(text, values, callback)` (`node_modules/.pnpm/pg-pool@3.14.0_pg@8.23.1/node_modules/pg-pool/index.js:467`). The wrapper drops the callback, so a later `pool.query` that gets this client never resolves and never releases it. `pool.end()` then waits forever.
  - Shown with a scratch script (not committed) that uses the same pg: patch, release, then `pool.query` gives "pool.query HUNG (callback dropped)" and "pool.end() HUNG".
  - That is exactly the reported failure: the next test times out at 15 s, then `afterAll` hits the 60 s hook timeout.
  - Nothing else on the next test's path can hang forever. `createPool` sets `statement_timeout: 5000` and `connectionTimeoutMillis: 3000` (`src/server/db/pool.ts:15-18`). A lock wait or a slow connect therefore fails within seconds instead of holding `pool.end()` for 60 s.
- **Trigger not reproduced.** pg-pool hands out idle clients LIFO (`index.js:158` pop, `:427` push). The patched client is released before the `upd` client, so it sits second in the idle stack. A purely sequential next test normally reuses only the top client. The poisoned client is reached as soon as two clients are needed at once, or the top client is dropped (a release with an error, a backend error). That is rarer under load but possible. It matches the observed rate (2 in 80 runs, 0 in my 50).
- **Conclusion.** The rewritten test can leave a client in the pool that hangs the next `pool.query` that gets it, and this is the only path I found that explains the observed next-test timeout plus `afterAll` hang. It sits inside the test this ticket rewrites, and it defeats the ticket's Expected ("`afterAll` still closes the pool"). That makes it a blocker, not a follow-up.

### Issues
#### Issue 1 — 🔴 blocker — test leaves a patched client in the pool (can hang a later test and `afterAll`)
- **Where**: `src/server/seat-sets/seat-set-art.db.test.ts:271-283` (`slow.connect`, the mutation at `:275`, `return c` at `:282`).
- **Expected**: The test's gate wrapper never outlives the art transaction. Every client returned to `pool` behaves like a normal `pg` client, so `pool.query` and `pool.end()` cannot hang after this test.
- **Actual**: `(c as any).query = async (t, v) => ...` permanently replaces `query` on a pooled `pg` client, and `withTx` returns it to `pool` in that state. pg-pool's `pool.query` uses the callback form (`client.query(text, values, cb)`, pg-pool `index.js:467`), and the wrapper ignores `cb`. Any later `pool.query` that gets this client hangs forever and leaves it checked out, so `afterAll`'s `pool.end()` hangs. This is the implementer's open item: the next test timed out twice in 80 runs, each time followed by an `afterAll` hook timeout.
- **Fix instruction**: Do not mutate the pooled client. In `slow.connect`, return a small wrapper object. `withTx` only needs `query` and `release` (`TxClient`, `src/server/db/tx.ts:3-6`):
  ```ts
  connect: async () => {
    const c = await pool.connect();
    return {
      query: async (t: string, v?: unknown[]) => {
        if (/insert into seat_set_art/.test(t)) {
          reached();
          await held;
        }
        return c.query(t, v);
      },
      release: () => c.release(),
    };
  },
  ```
  Keep everything else in the rewrite as is.
  - Re-run the forced-failure check (fixed file fails fast, no hook timeout) and the load loop, and record both in impl-log.
  - Optional one-off proof for impl-log (not committed): after the lock-wait test, run `await Promise.all([pool.query("select 1"), pool.query("select 1"), pool.query("select 1")])` inside a 3 s race. Before the fix it should hang; after the fix it should resolve.

### Rules (CLAUDE.md)
- No violations found. R4: only the planned test file and the ticket's work files changed (`git diff origin/main...HEAD --stat`). R5: checks green. R1/R2/R3/R6/R7 are not touched.

### Blockers from review agents
None.

### Nits (do not block)
- `:299` `waitForLockWait` counts any `Lock` wait in the database (the plan already notes this). That is fine with `fileParallelism: false`.

### Follow-ups (out of scope)
- None. A grep for `(c as any).query =` / `.query = async` in `src/**/*.db.test.ts` finds only this file, so no other DB test poisons its pool this way.
