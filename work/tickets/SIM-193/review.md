# Review — SIM-193

## Attempt 1
Verdict: REWORK

Date: 2026-12-13. Diff: `git diff origin/main...HEAD` (16 files, all in the plan's file list).

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 2268 files, no violations".
- `pnpm test`: exit 0, Test Files 893 passed | 1 skipped; Tests 9267 passed | 7 skipped.
- `pnpm build`: exit 0.
- `pnpm test:db src/server/points/unlock.db.test.ts`: exit 0, 17 passed. Full `pnpm test:db`: exit 0, 76 files and 1191 tests passed.

The counts match impl-log.md Attempt 1.

### Acceptance criteria
- [x] AC1 A matching `expectedPrice` succeeds as before (201, one purchase row, one unlock row). Evidence: `src/server/points/unlock.db.test.ts:131` "expectedPrice equal to the price -> 201 as before", passed.
- [x] AC2 A different `expectedPrice` gives 409 `price_changed` and writes nothing. Evidence: `unlock.db.test.ts:140` (ledger and unlock counts are 0), `src/lib/points/shop.test.ts:128`, route mapping in `src/app/api/wardrobe-items/wardrobe-unlock-routes.test.ts:127`. The comparison runs after the item `for share` lock and before any insert (`src/server/points/unlock.ts:98-121`).
- [ ] AC3 An Admin price change racing an unlock, in both orders. Only partly met, see Issue 1. The price-change-first order is covered (`unlock.db.test.ts:162`, which returns `price_changed` with zero purchase rows). The unlock-committed-first order (old price debited, the Admin edit waits) has no test.
- [x] AC4 A bad `expectedPrice` gives 400 `invalid_request`, and omitting it keeps today's behaviour. Evidence: `src/lib/validate/points.test.ts:274` (0, 10001, 1.5, "5", null, NaN, -3, true, plus an extra key) and `wardrobe-unlock-routes.test.ts:85-87` (400 at the route). Omitting it gives `expectedPrice: null` (`points.test.ts:268`, `wardrobe-unlock-routes.test.ts:110`).
- [x] AC5 The picker sends the displayed price, and on `price_changed` it reloads and shows a message. Evidence: `src/ui/portal/usePixelLook.ts:129` passes `item.price`. `src/ui/points/points-member-api.test.ts:177` checks the request body. `src/ui/portal/wardrobe-shop-state.ts:122-126` handles `price_changed`, tested at `wardrobe-shop-state.test.ts:120`: the dialog closes, an error notice shows, lists and balance reload, and `submitOutcome` returns "refused", so `requestRef` is reset (`usePixelLook.ts:132`). The copy is at `src/ui/copy/portal.ts:227`.
- [x] AC6 A replay after a price change stays 200. Evidence: `unlock.db.test.ts:149`. With the old `expectedPrice` after the price moved from 10 to 20, the result is 200 and equal to the first result, with one purchase row. Replay runs before the comparison (`unlock.ts:70-90`).

Ming verification after merge (not verified here; the PR must carry it):
- Manual: as Admin, change a price while a member has the Unlock dialog open, then confirm. The member should see the price-changed message and the new price, and no points are spent.
- Confirm the PTS-09 spec error-list line `409 price_changed`. It was not edited; the plan made this edit depend on Ming's confirmation.

### Issues
#### Issue 1 — 🔴 blocker — missing test for the unlock-first race order (AC3, plan verification row 3)
- **Where**: `src/server/points/unlock.db.test.ts` (new case next to `:162`). The claim is in `work/tickets/SIM-193/impl-log.md` (Follow-ups line).
- **Expected**: AC3 and plan row 3 require "both orders". In the second order, the unlock carrying the old `expectedPrice` holds the item `for share` first. The Admin price edit must then wait until the unlock commits, and the debit equals the old price (201, ledger amount -10, price 10). After that the Admin edit completes (price 20).
- **Actual**: impl-log says "unlock-first is the existing lock-order test". That is not true. The existing test at `unlock.db.test.ts:225` has the Admin holding the item lock first, sends no `expectedPrice`, and expects the new price (20) to be debited. No test makes the unlock hold the item lock while an Admin price edit waits. A claim in impl-log that the code does not back up is a blocker in itself.
- **Fix instruction**: Add one DB test, for example "an unlock holding the item lock with the old expectedPrice commits first at the old price; the Admin price edit waits". One way to pause the unlock after its item `for share` lock:
  1. A blocker connection runs `begin; lock table wardrobe_unlocks in share mode`. The unlock's `insert into wardrobe_unlocks` then waits, while its item `for share` lock and its uncommitted ledger insert are already in place.
  2. Start `unlock(s, m, s.ids[0], randomUUID(), 10)` without awaiting it, then `waitForLockWait`.
  3. Start the Admin price change without awaiting it: either `update wardrobe_items set price = 20 …` on a separate client, or better, the real Admin edit service in `src/server/wardrobe/edit.ts`, which takes `for update`. Wait until two sessions are waiting on locks.
  4. Commit the blocker.
  5. Assert that the unlock returns `{ ok: true, status: 201, value: { unlock: { price: 10 } } }`, the purchase ledger amount is `-10`, the Admin change then finishes, and the item price is 20.
  
  Any other method that shows this order is acceptable. Correct the impl-log Follow-ups line to match.

### Rules (CLAUDE.md)
No violations found.
- R1: the shared code is in `src/lib/points/shop.ts` and `src/lib/validate/points.ts`, and check:layers is clean.
- R4: every changed file is in the plan's file list.
- R5: new logic has tests.
- R6: there are no new queries.
- R7: `price_changed` is a 409 domain refusal returned before any write, and the handler returns no 401/403 (`wardrobe-unlock-routes.test.ts:119-131`).
- No migration, so R2 does not apply. No new config or secrets, so R3 does not apply.

### Blockers from review agents
None.

### Nits (do not block)
- The plan listed an `EXPECTED_PRICE_MAX_UNLOCK = 10000` constant in `src/lib/points/shop.ts`. The validator hardcodes `10000` instead (`src/lib/validate/points.ts:168`). Either is fine; a shared constant would keep the UI and server limits in one place.
- `unlock.ts:119-120`: the multi-line `if` without braces is legal and formatted, but braces would match the style of the surrounding code.

### Follow-ups (out of scope)
- PTS-09 spec error list: add `409 price_changed` once Ming confirms (plan Assumptions).

## Attempt 2
Verdict: PASS

Date: 2026-12-13. Rework diff: `git diff f3df1e8d..HEAD` (src: `src/server/points/unlock.db.test.ts`, `src/lib/validate/points.ts`, `src/server/points/unlock.ts`; plus work files). Full diff `git diff origin/main...HEAD`: every file is in the plan's file list; no out-of-plan files.

### Checks (run by reviewer, full logs in the session scratchpad)
- `pnpm format:check`: exit 0.
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 2268 files, no violations".
- `pnpm test`: exit 0, Test Files 893 passed | 1 skipped; Tests 9267 passed | 7 skipped.
- `pnpm build`: exit 0.
- New race test alone (`pnpm test:db src/server/points/unlock.db.test.ts -t "unlock holding the item lock"`), 8 runs: 8 x exit 0 (1 passed | 17 skipped each).
- Full `pnpm test:db`: exit 0, 76 files, 1192 tests passed (Attempt 1: 1191, +1 new test).

The counts match impl-log.md Attempt 2.

### Issue 1 (Attempt 1) — resolved
- `src/server/points/unlock.db.test.ts:181` adds the unlock-first order. A blocker holds `lock table wardrobe_unlocks in share mode`, so the unlock stops at its `insert into wardrobe_unlocks` after it has taken the item `for share` lock and run the price compare (`src/server/points/unlock.ts:99-121`). `waiting(1)` at `:203` confirms that wait. The real Admin edit (`updateWardrobeItem`, which takes `for update` at `src/server/wardrobe/edit.ts:27` and touches no other locked table) then waits, confirmed by `waiting(2)` at `:206`. After the blocker commits, the test asserts: unlock 201 with `price: 10`, purchase ledger `[-10]` (`:221`), the edit returns ok, and the item price is 20 (`:225`).
- The test really exercises the order. Mutation check, done in a throwaway copy outside the repo: with `for share` removed from the unlock's item select, the test fails at `:206` ("expected false to be true"; the edit no longer waits and goes ahead before the unlock commits). With the lock in place, the edit cannot change the price before the compare and the debit, so a compare or debit that used the new price would show up as `price_changed` or a debit of -20 and fail the assertions at `:209-221`.
- The impl-log Follow-ups claim is corrected (impl-log Attempt 2, "Correction" line).

### Acceptance criteria
- [x] AC1, AC2, AC4, AC5, AC6: unchanged from Attempt 1 (evidence there). AC4 boundaries still pass at `src/lib/validate/points.test.ts:274`, now against `WARDROBE_LIMITS.priceMin/priceMax` (`src/lib/validate/points.ts:172-173`, values 1/10000 at `src/lib/wardrobe/types.ts:20-21`).
- [x] AC3: both orders covered. Price-change-first at `unlock.db.test.ts:162`; unlock-first at `:181` (above).

Ming verification after merge (the PR must carry these):
- Manual: as Admin, change a price while a member has the Unlock dialog open, then confirm. The member sees the price-changed message and the new price, and no points are spent.
- Confirm the PTS-09 spec error-list line `409 price_changed` (not edited; plan Assumptions).

### Rules (CLAUDE.md)
No violations. R1: check:layers clean, and the validator imports only `@/lib`. R4: no out-of-plan files. R5: green checks, and the new test covers the new path. R6/R7: no new queries or status paths. R2/R3: not applicable.

### Blockers from review agents
None. security-review.md Attempt 2 reports no 🔴/🟡, and 🟢 1 is closed by the `WARDROBE_LIMITS` change.

### Nits (do not block)
- `unlock.db.test.ts:185-195`: the inline `waiting(count)` helper is close to the imported `waitForLockWait` fixture. A `count` parameter on the fixture would avoid the duplicate.
- Both Attempt 1 nits are addressed (`WARDROBE_LIMITS` bounds; braces at `unlock.ts:119-121`).

### Follow-ups (out of scope)
- PTS-09 spec error list: add `409 price_changed` once Ming confirms.
- Make `expectedPrice` required once every client sends it (security-review 🟢 2).
