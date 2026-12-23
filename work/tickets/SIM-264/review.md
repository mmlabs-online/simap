## Attempt 1 — 2026-12-23
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0
- `pnpm typecheck && pnpm check:layers` — exit 0; 2660 files, no violations
- `pnpm test` — exit 0; 1044 files passed, 1 skipped; 11296 tests passed, 7 skipped
- `pnpm build` — exit 0
- `pnpm test:db` — exit 0; 102 files, 1754 tests passed
- All counts match impl-log.

**Independent probes** (scratch copy of the repo with a throwaway database; nothing left in the project):
- *Chaos*, 5 passes of 25 s: 6 workers and 9 members in 3 arena rooms, through the real route handlers. They sent doubled opens, accepts and give-ups, moves from every member at once, cancels, gifts, overdue rounds, balance reads and an unordered member lock like the sync. Each pass started 38 to 47 matches. Results: no 5xx, no balance below 0, every finished match had 2 stakes plus 1 payout to the winner or 2 refunds (sum 0), every running match had exactly 2 stakes, and the org's total cookies were conserved.
  - Earlier versions of this probe failed three times on unmodified code. Two of those logs show an uncaught `40P01` in `sendGift` (existing code with no retry, hit by the probe's own unordered lock); the first failure's error was not captured. The probe now tolerates only that error, on gifts only.
  - The final probe fails when the accept member lock, the match lock or the spectator stake rule is removed.
- *Secrecy over HTTP*: with one move pending, no answer or refusal gave the move to the opponent, a spectator or a D86 account, on room, `me`, `[id]`, settings, open, accept, cancel, moves and (opponent and spectator only) give-up. The stake never reached the spectator or D86 while the match ran, nor the spectator afterwards. A move left pending by a give-up stays hidden.
- *Overdue*: each of the 8 battle handlers and settings GET, called alone by a third member, settled the match and refunded both. `points/me` settles it with points off too.
- *Mutations against the shipped tests*: removing the accept member lock, the match lock or the `status = 'running'` guard makes shipped tests fail each time.

### Acceptance criteria
- [x] 1. Refusals before any write, server checks, challenger recheck — `challenge.db.test.ts` *refusals* and *challenger recheck*; `gates.test.ts`; `challenge.ts` `accept`. No domain refusal uses 401/403.
- [x] 2. Both stakes or none, one match, never in two, never below 0 — *escrow*, *parallel*, *locks*; chaos and check-in switch probes. See Issue 1 for the test gap.
- [x] 3. Pays once, sum 0, also in parallel — `play.db.test.ts` *results*, *parallel*; `settle.db.test.ts` *single payout*; chaos probe.
- [x] 4. Pending move and stake secrecy — `view.test.ts`, `play.db.test.ts` *secrecy* (answers, signal, log, audit), `read.db.test.ts` *spectator*; HTTP probe.
- [x] 5. Overdue rounds resolve on any battle request or own balance read — `settle.db.test.ts`, `routes.test.ts`, `points-routes.test.ts`; overdue probe.
- [x] 6. Switching off stops new matches, the running one pays — *switched off* in `challenge.db.test.ts` and `play.db.test.ts`.
- [x] 7. Replays and org scope — *replay* in `challenge.db.test.ts` and `play.db.test.ts`; `read.db.test.ts` *org scope*; doubled requests in the chaos probe.

### Deviations judged
- **Two parallel cases that "cannot happen" because of check-in: the claim is too strong, the code is safe.** A member can change check-in after the first accept has passed its reach check. I held that accept at its pet foreign key, moved the member to the second arena and sent the second accept: 201 and `already_in_battle`, one stake taken. The member row lock plus the slot check (`challenge.ts` `accept`, `inBattle`) serialise the two, and the `pet_battle_fighters` key is the backstop. Crossed ids: accept locks both members in id order, which the *locks* test proves.
- **`respond.ts`** (out of plan): justified, one mapping instead of seven.
- **Shared reads in `store.ts`**: fine.
- **Trigger disabled in `read.db.test.ts`**: acceptable, in one transaction of the throwaway database.

### Issues
#### Issue 1 — 🟡 should-fix (does not block) — test coverage
- **Where**: `src/server/pet-battle/challenge.db.test.ts`, *one member accepting on two arenas, and opening while accepting: one match*
- **Expected**: the parallel case (GAM-10 *Tests*) reaches the one-match guard.
- **Actual**: the losing request is refused by the reach check, so this test still passes with the accept member lock removed. The guard is covered only by sequential `already_in_battle` cases, the key mapping in `tx.test.ts` and the SIM-260 schema.
- **Fix instruction**: add a test. Give `b` a different pet from `a`; hold that `wardrobe_items` row `for update` on another connection; start `accept(b, first)` and wait with `waitForLockWait`; `moveTo(b, roomB)`; start `accept(b, second)`; release. Expect 201 and `already_in_battle`, and a balance reduced by one stake. Correct the "cannot both pass" sentence in impl-log.

### Rules (CLAUDE.md)
No violations found (R1 to R7 checked; `members.tier` is never read by the battle code).

### Blockers from review agents
`security-review.md` was not present when this was written. The `src/server/` trigger applies, so the orchestrator must add its result before DONE.

### Nits (do not block)
- 💭 The branch diff also carries `work/tickets/SIM-265*`, `SIM-266` and `SIM-267` planning files from the batch. They are documents only, but not in this plan; name them in the PR body or land them separately.

### Follow-ups (out of scope)
- Order the member lock in `src/server/identity/sync.ts` (High path). `sendGift` has no deadlock retry, so an unordered member lock can also fail a gift with a 500; this exists today.
- Database guard on `stake`, pets and `room_id` of a running match (High path).

### Ming verification after merge
None (plan).

## Attempt 2 — 2026-12-23
Verdict: PASS

Reviewed the delta `HEAD~1..HEAD` (810925fa): security findings 1 (part), 3, 7 and 8, and Issue 1 of attempt 1.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0
- `pnpm typecheck && pnpm check:layers` — exit 0; 2660 files, no violations
- `pnpm test` — exit 0; 1044 files passed, 1 skipped; 11296 tests passed, 7 skipped
- `pnpm build` — exit 0
- `pnpm test:db` — exit 0; 102 files, 1758 tests passed
- All counts match impl-log.

**Independent probes** (scratch copy, real route handlers, throwaway database; all passed in 3 runs of 3):
- *Unrelated overdue match locked*: room read, open, cancel, accept, move and give-up elsewhere each took at most 32 ms. The held match was untouched, then settled once by the next request after release (4 ledger rows, sum 0).
- *Money under load*, 25 s per run, with that unrelated match locked throughout and 16 random 1.3 s locks per run on matches in play or member rows: 24 to 46 matches started per run. No 5xx, no negative balance, every finished match paid once with sum 0, total cookies conserved. `lock_timeout` fired only once across these runs, so the timed-out paths rest on the next two probes.

### Questions from the coordinator
- **Can a stake be lost?** No. With a fighter's member row held, settlement hit `55P03` in the middle of the payout. Rounds, match and ledger were unchanged, the match stayed `running`, and a later request settled it.
- **Can a match settle twice?** No. Skipping changes nothing in the match; each settlement still locks the row and checks `running`.
- **Can an opener or accepter be wrongly refused?** Only briefly, when a lock on a match that blocks them lasts over 1 s. A 300 ms lock: 201. A 1.6 s lock: `arena_busy` or `already_in_battle` after about 1 s, with no stake taken and the challenge still open, and 201 on a retry after release. Acceptable: the alternative is holding a pool connection longer.
- **Can a fighter act on a stale match?** No. `chooseMove`, `giveUpMatch` and `cancelChallenge` wait for their own row, then read the state and clock under the lock. A late move sent while settlement was blocked got `round_closed`, and the match ended void with both refunds.

### Acceptance criteria
- [x] 1 to 7 still hold: the attempt 1 evidence was rerun in `pnpm test` and `pnpm test:db`. Criterion 5 now relies on "skip, then the next request settles", shown by the probes above and `settle.db.test.ts` *locked matches*.

### Issues
None open. Issue 1 of attempt 1 is fixed: the new two-arena test gets both accepts past the reach check, and fails when the slot check and the key mapping are both removed. The impl-log statement is corrected.

Mutations: a sweep that always waits, and removing `lock_timeout`, each fail a shipped *locked matches* test.

### Delta notes
- `read.ts`: the two room reads share one repeatable-read snapshot, so a match cannot fall between them.
- `tx.ts`: the log adds only the match id; no move, stake or name.

### Rules (CLAUDE.md)
No violations found. No High path and no out-of-plan file in the delta.

### Blockers from review agents
None. `security-review.md` (attempt 1) has no 🔴. It has not been rerun on this delta.

### Nits (do not block)
- 💭 If a member row is held (the member sync) while an overdue match itself is free, the request that takes that match still waits up to 1 s, even for an unrelated member (measured 1008 ms on `me`). Several such matches add up, as impl-log says. Requests arriving meanwhile skip it.

### Follow-ups (out of scope)
- Before any org turns battles on: the rate limit on open and cancel (security finding 2) and the index for finished matches by room (finding 1). Both wait for Ming.
- The attempt 1 follow-ups stand.
