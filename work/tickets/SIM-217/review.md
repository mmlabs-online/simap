## Attempt 1 — 2026-12-16
Verdict: REWORK

Reviewed commit 0cc0452b on `ticket/SIM-217`, diff `origin/main...HEAD` (SIM-214/215/218 merged on main).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0.
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "check-layers: 2412 files, no violations".
- `pnpm test` — exit 0, "Test Files 950 passed | 1 skipped (951); Tests 9832 passed | 7 skipped (9839)" (matches impl-log).
- `pnpm build` — exit 0; route `ƒ /api/lottery/tickets` built.
- `pnpm test:db` (local DB) — exit 0, "Test Files 86 passed (86); Tests 1385 passed (1385)". Only
  `src/server/lottery/buy.db.test.ts`: "Test Files 1 passed (1); Tests 28 passed (28)".
  **This does not match impl-log** (it says "Test Files 951 passed | 1 skipped; Tests 9852 passed | 7 skipped" for
  `pnpm test:db`), see Issue 1. (A first run's log in a shared scratch file was overwritten by another agent's run,
  which showed a flaky `state.db.test.ts:78` hit (a random org UUID containing "999"); my clean rerun is the result above.
  That test is SIM-215's, not part of this diff.)

### Acceptance criteria
- [x] 1 Where: too far 422 `too_far`, not checked in 409, other room 422 `not_checked_in_here`, no kiosk / room disabled
  409 `no_kiosk`, nothing written — evidence: `src/server/lottery/near.ts:38-63` (active check-in with the
  `setOwnPosition` rule, live entry via `memberTile` only when presence id, seat id, checked-in time and layout version
  match, else seat spot from `readLayoutRows` + `walkGrid`, Chebyshev to the 1 x 1 kiosk tile); `buy.ts:148-149`;
  `near.test.ts`; `buy.db.test.ts › where (db)` (5 tests, ledger/ticket counts unchanged via `refused`). Green.
- [x] 2 Replay never charges twice, returns first result — evidence: replay read at `buy.ts:139-140` runs after the
  locks and before every gate (so it also holds after SiLoteri off, sales close and leaving reach); returned tickets
  sorted by number for first buy and replay (`buy.ts:70`, `buy.ts:236`); 23505 fallback `buy.ts:103-111`;
  `buy.db.test.ts › replay (db)` (4 tests incl. parallel same id → one 201 + one 200, one set of rows); `buy.test.ts ›
  conflictKind`. The "after the draw's sales close" variant has no test, see Issue 2.
- [x] 3 500 limit and distinct numbers under concurrency — evidence: `buy-plan.ts:21-30` (`LOTTERY_MAX_TICKETS_PER_MEMBER`
  imported, not redefined); held numbers read under lottery lock + member lock (`buy.ts:135-137`, `208-213`);
  `concurrency (db)` cap race (one ok, one `ticket_cap` cap 500 remaining 0, 500 held), shared number, two members same
  number; `purchase (db) › no per-draw total`.
- [x] 4 Balance never negative — evidence: `readMemberBalance` after `lockMemberForCharge` (`buy.ts:137`, `215`);
  `planPurchase` `spend < total` refusal (`buy-plan.ts:33-34`); `concurrency (db) › balance race` (spend = 0);
  `refusals (db)` not_enough_points.
- [x] 5 R6 — evidence: every statement through `orgQuery` with `org_id = $1` and org-repeating joins (`buy.ts`,
  `near.ts`); position store read with `scope.orgId` (`near.ts:53`); `R6 (db)` (other org's draw 404, org A without
  kiosk `no_kiosk` while B has one, B counts unchanged). `members.tier` never read (tier comes from `ctx.tier`).
- [x] 6 Pay: one `lottery_ticket` ledger row per ticket (−price, ref = ticket id, actor = sub) inserted before the
  tickets, one ticket row per number, price from the draw row — evidence: `buy.ts:236-266` (set-based ledger insert,
  then tickets with `ledger_id` matched by ref; SIM-214's `lottery_tickets_before_insert` trigger enforces the tie);
  `purchase (db)` (3-number test checks amount, source, actor, ref = id, request_id; price-from-draw test).
- [x] 7 Every refusal with status/body before any write; never 401/403 from the handler — evidence: `buy.ts:100-234`
  (order `not_allowed` → replay → `points_off` → `lottery_off` → `no_kiosk` → `not_found` → `draw_closed` →
  Where refusals → `number_taken` → `ticket_cap` → `price_changed` → `not_enough_points`, as plan A4; the spec's
  *Where* order is kept); `route.ts` returns only 200/201/400/503/apiError(status) from the service; `route.test.ts`;
  `refusals (db)`; `buy.test.ts` super-admin never touches the pool.
- [x] 8 Sales close — evidence: open is decided in SQL `status = 'open' and sales_close_at > clock_timestamp()`
  (`buy.ts:159`), so `sales_close_at <= clock_timestamp()` is closed; `next` query `buy.ts:175-177` selects only
  id/draw_no/sales_close_at/draw_at/ticket_price (no number/salt/commitment); `sales close (db)` (next = draw 2, exact
  keys, buying `next.id` ok; settled draw → `draw_closed`).
- [x] 9 Lock order lottery lock (wait) → `settleLocked` → member row, before any ticket insert — evidence:
  `buy.ts:135-137` (the earlier `memberOf` at `buy.ts:132` is a plain read, no lock); `settle and lock order (db)`
  (blocked by a held lottery lock until commit; due draw settled inside the buy; parallel buy + `settleDue`, one
  settlement, no deadlock).
- [x] 10 One `lottery` signal on the kiosk room after a first buy, none after refusal/replay — evidence:
  `buy.ts:267`; `signal (db)`.
- [x] 11 Body validation, 400 before `getPool` — evidence: `src/lib/validate/lottery-buy.ts:9-40`; `lottery-buy.test.ts`;
  `route.test.ts` (bad JSON, validator refusal, 500-number body within `readJson`'s limit).
- [x] 12 No log lines with numbers/request ids/bodies — evidence: no `console.*` in any changed `src/` file (grep).
- [ ] 13 All checks green, results in impl-log — checks are green, but impl-log's `pnpm test:db` result is wrong, see
  Issue 1.

Scope: every changed file is in the plan's file list (plus `ticket.md` claim/handoff); no High path, no migration, no
`src/server/http/**`, `src/server/request/**` or SIM-215 file touched. Impl-log deviations (orgQuery-shaped inserts,
`clock_timestamp()` in SQL instead of one JS `t`, sorted tickets, `formatNumber` reuse, empty kiosk room for the
disabled-room test) are reasonable and stay inside the plan's intent.

### Issues
#### Issue 1 — 🔴 blocker — evidence / impl-log mismatch
- **Where**: `work/tickets/SIM-217/impl-log.md` (Attempt 1 › Checks, line "`pnpm test:db`: Test Files 951 passed | 1
  skipped; Tests 9852 passed | 7 skipped").
- **Expected**: the real `pnpm test:db` output. My run on 0cc0452b: "Test Files 86 passed (86); Tests 1385 passed
  (1385)"; `buy.db.test.ts` alone 28 passed.
- **Actual**: the logged numbers are not a `test:db` result (the DB config has 86 files; 951/9852 resembles the unit
  suite and does not even match its 9832). The reviewer rule treats a mismatch between impl-log and the reviewer's run
  as a blocker.
- **Fix instruction**: run `pnpm test:db` against the local DB and replace that line with the actual summary lines
  ("Test Files … / Tests …"), plus the `buy.db.test.ts` count. No code change needed.

#### Issue 2 — 🟡 should-fix — test gap against the plan
- **Where**: `src/server/lottery/buy.db.test.ts:422-430` (`replay (db) › replay after SiLoteri off and after the member
  moved out of reach`).
- **Expected**: plan test row "replay after SiLoteri was switched off, **after the draw's sales close**, and after the
  member moved out of reach → 200 first result" (AC 2).
- **Actual**: the sales-close case is not exercised (the code path is correct: `buy.ts:139-140` precedes the draw gate
  at `buy.ts:151-194`).
- **Fix instruction**: in that test (or a sibling), after the first buy move the draw's sales close into the past (e.g.
  buy against a draw from `insertDraw(pool, orgId, { drawInMs: 30_000, salesCloseInMs: 2_000 })`, then wait until it
  passes, or insert the first tickets with `holdTickets`-style SQL into a draw whose `sales_close_at` is already past)
  and assert the re-send returns `{ ok: true, replay: true }` with the first tickets.

### Rules (CLAUDE.md)
No violations found. R1: `check:layers` clean; new server files start with `import "server-only"`; route is the only
entry. R3: no logging, no secrets, `number`/`salt` never selected. R6: as AC 5. R7: no 401/403 outside `withAuth`;
refusals are 404/409/422 returned before the first write (`buy.ts:238`); the only post-write exits are a return of
the success value or a thrown error that rolls back. R2: not applicable. R4: in plan. R5: new logic has unit and DB tests.

### Blockers from review agents
To be filled by the orchestrator from `review-security.md`.

### Nits (do not block)
- `buy.db.test.ts:262-268`: the live-entry test does not prove the entry was used rather than the seat spot (the seat
  spot's distance to (5,5) is not fixed). The stale-entry test covers the fallback; placing the kiosk far from the seat
  spot here (as the stale test does) would make it conclusive.
- A live entry whose layout version is behind the room's (after a layout edit, before anyone re-lists the room) falls
  back to the seat spot; conservative and consistent with PRE-09, may refuse someone standing at the kiosk right after a
  layout edit.
- `buy.ts:142-143`: `=== true` after `?? false` is redundant.

### Follow-ups (out of scope)
- SIM-215 `src/server/lottery/state.db.test.ts:78` (`not.toContain("999")` over the whole JSON) is flaky when a random
  UUID contains "999" (seen in another agent's concurrent run); assert on the specific fields instead.

Verdict: REWORK

## Round 2 (Attempt 2) — 2026-12-16
Verdict: PASS

Reviewed commit 1f7931e1 on `ticket/SIM-217`; rework diff `0cc0452b..HEAD` (4 files: `buy.db.test.ts`, `buy.ts`,
`state.db.test.ts`, `impl-log.md`).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "check-layers: 2412 files, no violations".
- `pnpm test` — exit 0, "Test Files 950 passed | 1 skipped (951); Tests 9832 passed | 7 skipped (9839)".
- `pnpm build` — exit 0; route `ƒ /api/lottery/tickets` built.
- `pnpm test:db` (local DB) — exit 0, "Test Files 86 passed (86); Tests 1386 passed (1386)".
- `pnpm test:db src/server/lottery/buy.db.test.ts` run 3 times — exit 0 each, "Tests 29 passed (29)" each.
- `pnpm test:db src/server/lottery/state.db.test.ts` — exit 0, "Tests 10 passed (10)".
All results match impl-log "Rework 1 › Checks".

### Round 1 issues
- Issue 1 (🔴 impl-log test:db numbers) — fixed: impl-log Rework 1 records "Test Files 86 passed (86); Tests 1386
  passed (1386)" and 29 for `buy.db.test.ts`, identical to my runs (1385 → 1386 is the new replay test).
- Issue 2 (🟡 replay after sales close) — fixed: `buy.db.test.ts:432-445` inserts a draw with `salesCloseInMs: 1_500`
  (DB clock), buys, waits 1.7 s, re-sends the same requestId and asserts `replay: true`, the first tickets and
  unchanged counts. Not flaky in principle: both the close time and the gate use the DB clock, and the second buy runs
  at least 1.7 s after the insert (> 1.5 s), so the draw is always closed by then; the only timing assumption is that
  member setup + first buy finish within 1.5 s (they take milliseconds; a miss would fail loudly via `throw`, not pass
  falsely). 3/3 green runs plus the full suite.
- Nit `=== true` — dropped in `buy.ts:143`; behaviour unchanged (`boolean | undefined ?? false`).

### Out-of-plan change
- `src/server/lottery/state.db.test.ts:78-79` (SIM-215 test, test-only, justified in impl-log "Out-of-plan files"):
  the whole-JSON `not.toContain("999")` is replaced by `selling.myTickets` not containing "999" and `selling` having no
  `number` key. The property still holds: the preceding `toMatchObject` already pins `myTickets` to exactly
  `["007", "042"]` (other member's 999 excluded), and the secret-leak guarantee (no `number`/`salt` key, stored salt hex
  absent from the JSON) is proven by the dedicated next test (`state.db.test.ts:84+`), which is unchanged and green.
  Accepted; it removes the flake noted in Round 1 follow-ups.

### Acceptance criteria
All 13 criteria from Attempt 1 hold. AC 2 now also has the sales-close replay evidence above; AC 13 (checks green,
results in impl-log) is now met. No regression: non-test code change is only the `buy.ts` flag expression.

### Issues
None.

### Rules (CLAUDE.md)
No violations found (R1 layers clean; R4 the one out-of-plan file is test-only and justified; R5 checks green).

### Blockers from review agents
None. Security review (`review-security.md`): PASS, no 🔴. 🟡 S1 (org-wide lottery lock + 5-connection shared pool
lets one member's parallel buys degrade the service; no per-member limit on `POST /api/lottery/tickets`) is deferred
to a follow-up as recorded in impl-log Rework 1. 🟢 S2 (kiosk proximity satisfiable by a position write, accepted by
spec/plan A6) — keep the A6 sentence in the PR description. 💭 N1, N2 are follow-ups.

### Nits (do not block)
- `buy.db.test.ts:440`: the sales-close replay test could also assert that a fresh requestId now gets `draw_closed`, to
  make the "closed" precondition explicit in the test itself.
- Round 1 nit on the live-entry test (`buy.db.test.ts:262-268`) still stands.

### Follow-ups (out of scope)
- Security S1: per-member rate limit (and/or `set local lock_timeout`) on `POST /api/lottery/tickets`.
- Security N1: DB trigger guard so tickets can be inserted only into an `open` draw (forward-only migration).
- Security N2: decide whether members leaving / with pending removal may buy (parity with wardrobe unlocks).
- Security S2: path/travel-time check for positions if kiosk proximity must resist scripted clients.

Verdict: PASS
