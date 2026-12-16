# Security review — SIM-221

## Attempt 1

## Security review: SIM-221 (REVIEW, attempt 1)

**Verdict: no blockers.** R6 org scoping, own-history-only exposure, no number or salt leak before settle, and R7 all hold. I found one should-fix gap in the tests and two notes.

I read the code without a shell, so I did not run any checks. R5 green checks still need confirming by the orchestrator, including `pnpm test:db` for `history.db.test.ts`.

### Findings

**🟡 should-fix: the DB test cannot tell the member's ticket number apart from the secret winning number**
- Where: `/home/user/wt-SIM-221/src/server/points/history.db.test.ts:197-198` and `:210-211`.
- The test draw is inserted with winning `number = 472`, and the ticket is also `472`. The check at `:223` (`number: "472"`) would still pass if `HISTORY_LOTTERY_COLUMNS` (`history.ts:41`) selected `d.number` instead of `k.number`.
- Why it matters: that mistake would send a still-open draw's winning number (a GAM-03 secret) to every ticket holder before settle.
- Fix: give the draw and the ticket different numbers, e.g. draw `number` 123 and ticket 472, keeping the `'472'` assertion. Optionally also assert that `JSON.stringify(own.value)` does not contain `"123"`.
- Also: the test name says "admin member history **and granted** return null", but it never calls `listGrantedBy`. Either add that call or drop "and granted" from the name.

**💭 note: an unguarded `l.ref::uuid` cast can break a member's whole history**
- Where: `/home/user/wt-SIM-221/src/server/points/history.ts:44`.
- The cast only runs when `source = 'lottery_prize'`, and today settle always writes `k.draw_id::text` (`src/server/lottery/settle.ts:151`). So it is safe now.
- But `points_ledger.ref` has no format rule. If one `lottery_prize` row ever has a non-uuid `ref` (a hand fix or seed data), that member's `/api/points/me/history` fails with 500 on every page that includes the row.
- Fix, if wanted: join on `d.id::text = l.ref` (or add a uuid-format check) instead of casting. Not required for this ticket.

**💭 note: opening the Cookie rules page can settle due draws**
- Where: `/home/user/wt-SIM-221/src/ui/points/points-member-api.ts:243`, which calls `GET /api/lottery` (`src/app/api/lottery/route.ts:18`).
- This was accepted in the plan's Assumptions and is not new code. It is R7-safe: auth runs in `withAuth` before `settleDue`, and the route returns no 401/403 afterwards.
- The reader (`readLotteryRule`, `points-member-api.ts:178-188`) keeps only `enabled`, `pointsOn`, `intervalHours` and `ticketPrice`, so no ticket or draw data reaches the page state.

### Focus areas checked
- **R6 org scoping:** both new joins are bound to the org.
  - `lottery_tickets k` joins on `k.org_id = l.org_id and k.ledger_id = l.id` (`history.ts:42`).
  - `lottery_draws d` joins on `d.org_id = l.org_id` (`history.ts:43`).
  - The outer query keeps `l.org_id = $1 and l.member_id = $2` through `orgQuery` (`:88`).
  - Each ledger row matches at most one ticket (unique `(org_id, ledger_id)`) and one draw (pk `(org_id, id)`), so rows cannot repeat and paging is unaffected.
- **Numbers only in the caller's own history:** the lottery columns and joins are added only when `own = true` (`history.ts:86-87`), and only `listOwnHistory` passes that (`:142`).
  - `listOwnHistory` gets its member id from the token's `sub`/`access` via `myMemberId` (`:140`).
  - Admin history (`:202`), `listGrantedBy` (`:219`) and `readHistoryEntry` (`:60`) leave the columns out, so `toHistoryItem` returns `lottery: null` (`src/lib/points/history.ts:69-75`).
  - The admin route uses `listMemberHistory` (`src/app/api/admin/points/members/[id]/history/route.ts:20`).
  - With `lottery` null, the UI shows the plain label (`src/ui/points/history-format.ts:59-63`).
- **No number or salt leak before settle:** only `d.draw_no` and the member's own `k.number` are selected. `d.number`, `d.salt` and `d.commitment` never are, which follows the migration rule at `20261216110000_lottery_schema.sql:15`. The DTO lists its fields explicitly, so an extra SQL column would be dropped anyway. A prize row only exists after settle. Showing an open draw's `draw_no` next to the member's own ticket reveals nothing secret.
- **R7:** no new route, and no auth code is returned after a side effect.
- **Secrets / R3:** no secrets, env changes or logging in the diff.

### Follow-ups (out of scope)
- Consider a uuid-format check (or a typed column) for `points_ledger.ref` on `lottery_prize` rows.
- Consider a read-only lottery state endpoint so read-only pages like the Cookie rules page do not trigger a settle.
