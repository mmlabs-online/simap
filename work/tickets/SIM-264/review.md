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
