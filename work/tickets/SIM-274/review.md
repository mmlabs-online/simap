## Attempt 1 — 2026-12-23
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format"
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, "2750 files, no violations"
- `pnpm test` — exit 0, `Tests 11759 passed | 7 skipped (11766)` (same as impl-log)
- `pnpm build` — exit 0
- `pnpm test:db src/server/pet-battle src/app/api/pet-battles` — exit 0, `Test Files 8 passed`, `Tests 98 passed`;
  `points/history` and `map-items` (also touch pet battles) — `Tests 40 passed`
- The three touched DB files repeated 6 times: `Tests 61 passed (61)` each time, no flake.
- New tests against the old source (`HEAD~1` routes, `challenge.ts`, `play.ts`, `play-flow.ts`, in a scratch copy): all
  7 tests that must fail do fail. `routes.test.ts › over the in-flight cap…` fails by the 5 s test timeout, the two
  `play-flow.test.ts › a busy refusal…` tests by assertion (1 call instead of 2 and of 5), the 4 DB tests as in impl-log.
- Temporary gate fuzz in the scratch copy (300 rounds of 40 calls, two keys, sync throws, rejections, waiter timeouts at
  the same tick as hand-overs): never two running for one key, no timer or map entry left.

### Acceptance criteria
- [x] Another member is still answered during a flood — `flood.db.test.ts › one member's flood holds one connection; another member is answered`: 1 lock waiter, the other member gets 201 while the lock is held.
- [x] A normal fight is never refused — `flood.db.test.ts › double press and re-send wait, none is refused`; `in-flight.test.ts` (4 wait in order); `play.db.test.ts` stays green (both fighters use different keys).
- [x] A refused request writes nothing, clear code, UI message — `routes.test.ts › over the in-flight cap is 429 before any work` (no extra settle or service call); `src/ui/copy/api.ts:219`; both `play-flow.test.ts` busy tests.
- [x] An outsider cannot make a move wait, same answer as today — `play.db.test.ts › a spectator's move and give up…`, `challenge.db.test.ts › a stranger's cancel…`, `› accepting a match that is no longer open…`. The order 404, `not_allowed`, `challenge_gone` is unchanged.
- [x] Checked again after the lock — `play.ts:49-51`, `challenge.ts:273-277`, `:348-351`; `challenge.db.test.ts › the challenger's cancel waits and sees the change made while it waited`.
- [x] The spec states the protection — `docs/spec-v1.md` GAM-09 *Requests at once*, *Refusals*; GAM-10 *Outsiders*.

### Issues
None.

Focus points checked by reading:
- Gate: the slot check and the hand-over are synchronous. A timed-out waiter leaves the queue before it answers, and a
  hand-over removes the waiter and clears its timer, so a slot goes to exactly one caller. There is no abort listener; an
  aborted request finishes and `finally` frees its slot.
- Key: `ctx.scope.orgId` and `ctx.sub`, both from the verified token (R6).
- Before the gate: id, body and pool checks only. The existing D86 audit row of a super-admin write is still written in
  `withAuth` before any 429 (as for every other refusal).
- Settlement: the sweep still runs before the service for a caller the service refuses; a 429 skips it, and the next
  request that passes the gate or any read settles instead. Outsiders were refused before any settlement in the match
  transaction on the old code too.
- Unlocked checks rest on facts the trigger fixes (challenger, set opponent, ended rows). Accept keeps its replay lookup
  before the new status check, so a re-send still gets its stored answer. Finished-match move replays, give-up replays
  and cancel re-sends reach the same code under the lock.
- Client: a refused move is sent again every 500 ms only while the round is open, then "unsent"; give up stops after 5 tries.

### Rules (CLAUDE.md)
No violations found. The 429 is a domain refusal, no 401/403 is added (R7). All changed files are in the plan; no High path.

### Blockers from review agents
See `security-review.md` (written by its own agent).

### Nits (do not block)
- 💭 `challenge.db.test.ts › the challenger's cancel waits and sees the change…`: the holder sets `cancelled`, which is
  also the answer a cancel that used the stale unlocked status would give. It proves the wait, not the recheck. Ending
  the match as `expired` instead would prove both.
- 💭 `answersUnderMatchLock` is copied in two DB test files (explained in impl-log).

### Follow-ups (out of scope)
- The auth wrapper's member-gate query uses a pool connection before the gate (already in impl-log).
