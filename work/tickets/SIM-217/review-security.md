# SIM-217 security review

# Security review: SIM-217 (POST /api/lottery/tickets)

**Verdict: no blockers (🔴), so this is a PASS from the security side.** There is one 🟡, which can be a follow-up. The rest are 🟢/💭 notes.

I only read code. I did not run any check commands, so the green-checks condition (R5) still has to come from the orchestrator's check run.

Files reviewed (worktree `/home/user/wt-SIM-217`):
- `src/server/lottery/buy.ts`, `src/server/lottery/near.ts`
- `src/app/api/lottery/tickets/route.ts`
- `src/lib/lottery/near.ts`, `src/lib/lottery/buy-plan.ts`
- `src/lib/validate/lottery-buy.ts`, `src/lib/api/error.ts`
- `src/server/lottery/settle.ts` (lockLottery/settleLocked)
- `src/server/positions/positions.ts` (setOwnPosition)
- `src/server/points/{balance,music-charge,unlock}.ts`
- `src/server/http/{with-auth,org-scope}.ts`, `src/server/request/read-json.ts`, `src/server/db/{tx,pool}.ts`
- `db/migrations/20261216110000_lottery_schema.sql`

## Checked and fine

**1. Overspend and minting cookies (races).**
- Lock order is lottery advisory xact lock (wait), then `settleLocked`, then the member row `for no key update` (`buy.ts:135-137`). The balance (`readMemberBalance`), held numbers and replay lookup are all read after both locks.
- `withTx` uses the default READ COMMITTED level, so each statement takes a fresh snapshot after the locks. There is no stale snapshot from the earlier `memberOf` read.
- Every other debit path takes the same member row lock first: music via `lockMemberForCharge`, wardrobe `purchase` in `unlock.ts:63-64`. Parallel spends across features are therefore serialised per member, and the balance cannot go negative.
- Nothing can mint cookies here:
  - The ledger amount is `-draw.ticket_price` (`buy.ts:241-246`).
  - The sign check forces `lottery_ticket < 0`.
  - The `lottery_tickets_ledger_match` trigger ties each ticket to its own debit of exactly `-price_paid` with `ref = ticket id`.
  - The ledger and ticket inserts are atomic in one transaction.

**2. Replays.**
- The replay lookup (`readReplay`, keyed by `(org, member, request_id)`) runs under both locks and before any gate or write. A re-send with the same `requestId` but different numbers or draw returns the first result and writes nothing, as GAM-03 *Idempotent* requires.
- The 23505 fallback reads back on the pool after rollback and charges nothing.
- A `requestId` is scoped per member, so another member's `requestId` cannot pull back someone else's tickets.

**3. 500-ticket limit.**
- `held` is read under the org-wide lottery lock, and `buy.ts:252` is the only production insert into `lottery_tickets` (also confirmed with grep). Parallel requests are fully serialised, and replays add no rows.
- One request is capped at 500 by the validator, and `planPurchase` checks `held + n > 500`.

**4. Malformed, negative or huge inputs.**
- The validator only accepts these exact keys:
  - `requestId` and `drawId`: canonical UUIDs.
  - `numbers`: 1..500 distinct strings matching `/^\d{3}$/`.
  - `expectedPrice` (optional): an integer from 1 to 1000.
- `__proto__` or any extra key is refused. No amount or price from the client reaches the SQL. `expectedPrice` is only compared to the price, never used to charge.
- The maximum body is about 3.5 KB, well under `readJson`'s 16 KiB cap, which is enforced on both the declared and the streamed size.

**5. Price from the draw row.** `draw.ticket_price` is used for the ledger, `price_paid`, `charged` and `balance`. Settings are never read for the price (OQ-268).

**6. Closed, settled or other-org draws.**
- The draw is read with `org_id = $1 and id = $2`, so another org's draw is 404. `orgQuery` refuses any SQL that does not filter on `org_id = $1`.
- The FK `(org_id, draw_id)` stops a cross-org insert.
- A draw is open only when `status = 'open' and sales_close_at > clock_timestamp()`, checked under the same lock settlement needs. A draw cannot be settled between that check and the insert.

**7. Privacy.**
- `number_taken` and `ticket_cap.remaining` come only from the caller's own rows (`member_id = $3`). The 23505 key also includes `member_id`, so there is no oracle on other members' numbers.
- The `draw_closed.next` DTO selects explicit columns: no `number`, `salt` or `commitment` (GAM-07). No `select *` from `lottery_draws`.

**8. Error leaks and logging.**
- Unexpected errors go to `withAuth`, which answers `500 internal` and logs only the SQLSTATE. Trigger messages and pg `detail` are never echoed.
- There is no `console.*` in `buy.ts`, `near.ts` or `route.ts`.
- Responses send `Cache-Control: no-store`.

**9. R7 order.**
- The handler returns only 400, 404, 409, 422, 503, 200 and 201. 401/403 come only from `withAuth`, before the handler runs.
- Every refusal is decided before the ledger and ticket writes. The only way to fail after a write is a thrown error that rolls back.
- A super-admin gets `422 not_allowed` before any query.

**10. R6.**
- Every statement goes through `orgQuery`, and joins include `org_id`.
- The advisory key contains the org, and the position store is read with `scope.orgId`.
- `members.tier` is not read. The tier passed to `readLayoutRows` comes from the token context.

## Findings

### 🟡 S1: org-wide lock plus a tiny shared pool lets one member degrade the service (should-fix, or a follow-up under R4)
- **Where:** `src/server/lottery/buy.ts:135` (`lockLottery(c, scope, "wait")`), `src/server/db/pool.ts:15,18` (`max: 5`, `statement_timeout: 5000`).
- **Risk:**
  - Every buy holds a pool connection while it waits on the per-org advisory lock.
  - On the no-live-position path, the transaction also loads the room layout and runs `walkGrid` while holding the lock.
  - The route has no per-member limit.
  - One authenticated member scripting about 5 parallel 500-number buys can fill the 5-connection pool, which is shared by all orgs. Other requests then queue or time out after 5 s (57014, answered as 500) until the burst drains.
  - This is availability, not integrity: no overspend is possible.
- **Fix:**
  - Add a per-member limiter at the top of the route, keyed `org:sub` (same pattern as `createMoveLimiter`), e.g. at most 1 request in flight and a few per second. Answer `429 rate_limited`, or a 409, if the codebase has a convention for it.
  - Optionally, inside the transaction, `set local lock_timeout = '2s'` before `lockLottery` so a waiter fails fast instead of holding the connection for the full statement timeout.
  - If this is out of plan scope, record it as a follow-up.

### 🟢 S2: "near the kiosk" can be satisfied by teleporting (accepted by spec and plan A6, confirm it is stated in the PR)
- **Where:** `src/server/lottery/near.ts:53-63` reads the PRE-09 in-memory entry. `src/server/positions/positions.ts:180-221` (`setOwnPosition`) accepts any walkable destination tile in the member's check-in room, with no path or travel-time check.
- **Risk:**
  - A member checked in to the kiosk's room can write a position next to the kiosk with one position request and then buy, without walking there.
  - Proximity cannot be spoofed across rooms or orgs: the check-in room must match, and the entry must match the active presence (id, seat, `checkedInAt`) and the current layout version.
  - GAM-03 accepts "as the server sees it", and A6 accepts "destination tile, not walked path".
- **Fix:** none needed for this ticket. Keep the A6 sentence in the PR description. If the game later needs real proximity, add a path or travel-time check in `setOwnPosition` (a separate ticket).

### 💭 N1: no DB guard against a ticket in a settled draw
- **Where:** `db/migrations/20261216110000_lottery_schema.sql:172-185`. `lottery_tickets_before_insert` checks the ledger match but not `lottery_draws.status = 'open'`.
- **Risk:** the open-draw rule is enforced only in code under the lottery lock, which is correct today because `buy.ts` is the only insert path. A future insert path that skips the lock could add an `active` ticket to a settled draw, and it would never be resolved.
- **Fix:** as defence in depth, a later forward-only migration (R2) could add `if not exists (select 1 from lottery_draws where org_id = new.org_id and id = new.draw_id and status = 'open') then raise …` to the insert trigger. This is a follow-up, not for this ticket.

### 💭 N2: members with a pending removal or who have left can still buy
- **Where:** `buy.ts:115-123` (`memberOf` filters on `status = 'active'` only). `unlock.ts:93` also refuses `left_org_at` and `removal_requested_at` as `member_not_assignable`.
- **Risk:** this is not an authorization bypass: `withAuth` still gates deactivated members, and spec GAM-03 says "every active member". It is only inconsistent with the wardrobe purchase rule, letting a member who is leaving spend cookies.
- **Fix:** none required by the spec. If Ming wants parity, ask it as an open question (follow-up).

## Follow-ups (out of scope)
1. Per-member rate limit and/or `lock_timeout` for `POST /api/lottery/tickets` (S1).
2. A DB trigger guard: tickets only into an `open` draw (N1).
3. Optional: decide whether members who are leaving or have a pending removal may buy, for parity with wardrobe unlocks (N2).
4. Optional, later product decision: a path or travel-time check for positions if kiosk proximity must resist scripted clients (S2).

## Not checked
The DB tests (`buy.db.test.ts`) and the other checks were not run here. The race claims above come from reading the lock and isolation code, not from running the tests.
