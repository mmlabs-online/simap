# SIM-215 security review

# SIM-215 security review: SiLoteri draw engine

**Verdict: PASS from security.** I found no blockers and nothing that must be fixed before merge. Below are four notes and two follow-ups.

This was a read-only review. I did not run the checks. Files read (worktree `/home/user/wt-SIM-215`):
- `src/server/lottery/{settle,secret,state}.ts`
- `src/lib/lottery/{commit,dto}.ts`
- `src/app/api/lottery/route.ts`, `src/app/api/points/me/route.ts`
- `src/lib/notifications/build.ts`
- `src/server/realtime/notify.ts`, `src/lib/realtime/signal.ts`
- `src/server/notifications/{read,write}.ts`
- `src/server/http/{with-auth,org-scope}.ts`, `src/server/db/{tx,pool}.ts`
- SIM-214 migration `db/migrations/20261216110000_lottery_schema.sql` (constraints and guards)
- the test names in `settle.test.ts` and `state.db.test.ts`

## What I checked and found correct

1. **The drawn number and salt cannot leave the server before `draw_at`**
   - **API:** In `state.ts:74-80` the open-draw query lists its columns and leaves out `number` and `salt`. `number` and `salt` are only selected for `status = 'settled'` draws (`state.ts:132-137`, `188-196`). A draw only becomes `settled` when `draw_at <= t`, and `t` is the DB clock (`settle.ts:111`). `dto.ts:toUnsettledDraw` copies keys from an explicit list, so a stray column cannot slip through. `state.db.test.ts:83-92` checks that the stored salt hex does not appear anywhere in the response JSON.
   - **Clock rounding:** node-pg drops the microseconds of `clock_timestamp()` when it reads it into a JS `Date`. The `t` passed back in is therefore never later than the real time, so the comparison can never settle a draw early.
   - **Settlement:** The only query that reads `number` is `settle.ts:105-112`, and it only covers draws where `draw_at <= $t`. `salt` is never selected there.
   - **Logs and errors:** `logSettleFailure` (`settle.ts:297-305`) logs only `{event, code}`. `withAuth` logs the same way (`with-auth.ts:116-121`). The pool error handler logs only `code`. So the `detail` of a pg error, which can hold the whole row, is never logged by the app or sent to the client. Both settle call sites handle failure: the route catches it (`route.ts:17-21`) and `settleDueQuietly` catches both a synchronous throw and a rejection. The tests cover this (`settle.test.ts:13,28`).
   - **Signals:** `buildRoomSignal` sends only `{org, room, kind}`.
   - **Notifications:** These are written only for draws that have just settled, so the number is already revealed. `toNotificationDto` lets through only `drawNo` (a safe integer of at least 1) and `number` (`/^\d{3}$/`).
   - **DB trigger messages:** The SIM-214 guard messages (`lottery_draws_guard`, `lottery_tickets_guard`) do not include the row.

2. **The random number generator is secure and unbiased**
   - Values come from `randomBytes(2)`.
   - `pickNumber` rejects values of 64000 and above, and 64000 = 64 × 1000, so `u % 1000` is exactly uniform over 0–999.
   - The salt is 32 bytes from `randomBytes`. The DB check allows 16–64 bytes.

3. **The commitment format matches the spec**
   - `commitmentInput` builds `orgId.toLowerCase():drawNo:NNN:saltHex.toLowerCase()`, as GAM-02 requires.
   - The server hashes it with `node:crypto` sha256. The browser check `verifyDraw` uses Web Crypto and compares lowercase hex.
   - `state.orgId` is lowercased, so a browser can rebuild the same input.
   - The 256-bit salt makes it impossible to recover the number from the commitment by trying all 1000 values.

4. **A caller cannot force, trigger early or re-roll a draw**
   - `GET /api/lottery` and `/api/points/me` take no input that reaches the engine, and settlement depends only on the DB clock.
   - The number is picked once, when the draw opens. The SIM-214 `lottery_draws_guard` trigger stops any later change to `number`, `salt` or `commitment`, and stops deletes.
   - A draw only opens when no open draw is still selling (`settle.ts:212`), and `(org, draw_no)` and `(org, draw_at)` are unique. A failed opening rolls back before its commitment is ever published, so a new number on retry is not a re-roll anyone can see.
   - The number never depends on the tickets sold.

5. **Prizes cannot be paid twice**
   - Settlement runs under a per-org advisory try-lock and `for update of d` on the due draws.
   - The settle update has an `and status = 'open' ... returning id` guard (`settle.ts:133-141`). If no row comes back, the prize, ticket and notification writes for that draw are skipped.
   - The prize insert uses `on conflict do nothing` on the D168 ledger key.
   - The concurrency and idempotency DB tests are listed in the plan.

6. **Prizes cannot be paid in the wrong amount**
   - `prizePerTicket` is floor(jackpot ÷ winners). The ledger amount is `prizePerTicket × count(*)` per member.
   - `lottery_tickets_org_draw_member_number_key` limits each member to one winning ticket per draw, so the count is 1.
   - The total paid is at most the jackpot, and `lottery_draws_result_check` also enforces that.
   - The carry and seed values cannot break `lottery_draws_carry_check`, because `carryAfter` and `openingCarry` cap them.

7. **R6 (every query scoped by the token's org)**
   - Every statement goes through `orgQuery`, which requires `org_id = $1` and takes `$1` from the token's scope. Joins include `org_id`.
   - The lock key includes the org id.
   - `writeNotifications` joins only members of the scope org.

8. **GET /api/lottery shows other members' data only as the spec allows**
   - Open-draw tickets are filtered by `member_id = $2`, which comes from `myMemberId` using the token's `sub` (`state.ts:84-91`).
   - `myResults` is filtered by `k.member_id = $2` (`state.ts:194`).
   - The super-admin account gets `memberId = null`, so no tickets and an empty `myResults`.
   - Winner names come only from `won` tickets and only while `show_winner_names` is on (`state.ts:141`). The fallback when there is no settings row is `true`, which matches the migration default. Names of members who lost are never returned.

9. **R7 (auth codes only from the auth wrapper)**
   - Neither handler returns 401/403. The settle side effect happens after `withAuth`.
   - Deactivated members are refused by `withAuth` before any settle runs.

## Findings

No 🔴 (blocker) findings and no 🟡 (should-fix) findings.

💭 **1. Prize correctness relies on every ticket writer taking the lottery lock** (`settle.ts:105-109` against `settle.ts:147-157`)
- **Risk:** Settlement counts the winners in one statement and inserts the prizes in a later one, under READ COMMITTED. A winning ticket inserted between them would be paid but missing from `winning_ticket_count`, so total payouts could exceed the jackpot. The draw-row check cannot catch this, because the prizes are written to the ledger, not to the draw row. Today this is closed by the lock order (A5: the buy path calls `lockLottery("wait")` first) and by sales closing 1 minute before the draw. Nothing in the database enforces it, though.
- **Fix (optional, cheap):** add `returning member_id` to the prize insert. Also count the rows the `update lottery_tickets ... status = 'won'` statement changes (add `returning`), and `throw` if that count is not `r.winners`. The transaction then rolls back instead of paying an amount that does not match.
- **Follow-up:** SIM-217 must insert tickets only while holding `lockLottery("wait")`, and must refuse a draw whose `sales_close_at <= clock_timestamp()`.

💭 **2. The Postgres server log could see the secret** (shared mmlabs Postgres, outside simap)
- **Risk:** The opening insert (`settle.ts:239-258`) sends `number` and `salt` as bind parameters. If the shared Postgres has `log_statement = 'all'`/`'mod'`, `log_min_duration_statement >= 0`, or `log_parameter_max_length*` turned on, the server log records those values before `draw_at`. The spec's wording is "through simap", so this is not a spec violation. It is still a real exposure on a shared instance.
- **Check-constraint detail:** a constraint failure on the insert would also put the row into the server log, but that transaction rolls back, so the secret is thrown away. The only update of an open draw (`settle.ts:203-209`) cannot fail its check, because the carry values are capped.
- **Fix:** an ops step, not code. Add a `work/ming-todo.md` entry to confirm that the shared Postgres does not log statements or parameters for the role `simap`. If needed, a superuser runs `ALTER ROLE simap SET log_statement = 'none'; ALTER ROLE simap SET log_min_duration_statement = -1; ALTER ROLE simap SET log_parameter_max_length = 0;`.

💭 **3. Any member can work out how many tickets the open draw has sold**
- **Risk:** The selling draw's `jackpot` includes ticket revenue. Combined with the public `ticketPrice` and the carry visible in earlier results, any member can calculate the open draw's sold-ticket count. The plan says that count is Admin-only (SIM-216).
- **Fix:** none needed. The spec requires the panel to show the jackpot (GAM-02, GAM-05), so this comes from the spec, not the code. I only mention it so nobody assumes the count is secret.

💭 **4. `/api/points/me` now uses more DB connections**
- **Risk:** Every balance read now also runs a separate unlocked query, and when a draw is due it holds a second connection for the settle transaction. The pool has `max: 5`. Many balance reads at once while a draw is due could queue other requests for a short time. The try-lock keeps this to one settle transaction per org, and a failure never breaks the balance read. Availability only; nothing leaks.
- **Fix:** none now. Watch pool wait times once SiLoteri is live.

## Follow-ups (out of scope)
- **SIM-217:** take `lockLottery("wait")` and call `settleLocked` before any ticket insert, and refuse purchases after `sales_close_at` (supports note 1). Ticket inserts must also log only the SQLSTATE: the `lottery_tickets` constraint `detail` carries the ticket number, not the draw secret, but the same R3 pattern should apply.
- **SIM-216:** a settings save must not change `number`/`salt`/`commitment` (the guard already blocks this) and must follow lock order A5.
- **Ops:** the Postgres logging check from note 2.
