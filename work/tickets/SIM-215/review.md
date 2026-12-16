## Attempt 1 — 2026-12-16
Verdict: PASS

Reviewed `git diff origin/main...HEAD` at b4f69a2a (worktree `/home/user/wt-SIM-215`); `origin/main` contains SIM-214's
`db/migrations/20261216110000_lottery_schema.sql`.

### Checks (run by reviewer)
- `pnpm format:check` — "All matched files use the correct format." (2507 files), exit 0.
- `pnpm typecheck` — next typegen + tsc, exit 0.
- `pnpm check:layers` — "check-layers: 2391 files, no violations", exit 0.
- `pnpm test` — Test Files 942 passed | 1 skipped (943); Tests 9776 passed | 7 skipped (9783), exit 0.
- `pnpm build` — compiled, `ƒ /api/lottery` listed, exit 0.
- `pnpm test:db` (local DB) — Test Files 85 passed (85); Tests 1350 passed (1350), exit 0. One run, no interference
  seen, no flaky test.
- Counts match impl-log exactly.

### Acceptance criteria
- [x] 1 Concurrent requests settle once, no double payout — `settle.db.test.ts:460` (5 parallel `settleDue`: one
  settled + one open draw, 1 prize, 2 notifications), `:473` (try-lock busy → `{settling: true}`, nothing written),
  `:490` (blocking lock, second `settleLocked` finds nothing due), idempotency `:517`, `:528`. Code: status guard
  `settle.ts:136-141`, `for update of d` `:112`, `on conflict do nothing` `:155`, try-lock `:290`.
- [x] 2 Split / remainder / reset / rollover / ceiling unit-tested — `jackpot.test.ts` (drawJackpot ceiling,
  splitJackpot, carryAfter incl. seed capped at CEIL − remainder, openingCarry, settleChain); DB mirrors
  `settle.db.test.ts:187-260`. Ceiling 99,999,999 is `JACKPOT_CEILING` `types.ts:4`, applied in `jackpot.ts:5`,
  `:25`, `:39`.
- [x] 3 Commitment verifies; seed never logged — `commit.test.ts` (verifyDraw true/false cases), `secret.test.ts`,
  `state.db.test.ts:83` (no number/salt key, stored salt hex absent from JSON), `dto.test.ts`; `settle.test.ts:28`
  (log line is exactly `{event, code}`, salt-bearing message/detail not logged). Only `settle.ts:105` selects
  `number` (due draws only, `draw_at <= t`); `state.ts:74-80` lists columns without number/salt; salt/number only
  for `status = 'settled'` `state.ts:132-137`. No `console.*` in `src/server/lottery` besides `logSettleFailure`
  `settle.ts:297-305`.
- [x] 4 Missed periods settle in order; empty periods collapse — `settle.db.test.ts:283` (N then N+1 in one pass,
  N+1 jackpot = N's carry 1010, N+2 at a future slot with carry 1010 / seed 0, no missed-slot row);
  `schedule.test.ts` skips missed slots; `jackpot.test.ts` settleChain cases.
- [x] 5 Schedule — `schedule.ts:10-14` (base = max(now + 60 s, after), strictly-after slot aligned to 00:00 UTC+7);
  `schedule.test.ts` (exact-1-minute boundary, UTC+7 midnight, every interval, constants 60_000 / 500);
  `settle.db.test.ts:109`, `:154` (one selling draw), `:165` (closing window opens N+1 with provisional 0/0), `:355`
  (interval change). Opening guard `settle.ts:212` allows at most one closing + one selling draw (slots ≥ 1 h apart,
  close window 1 min).
- [x] 6 Off — `settle.db.test.ts:308` (SiLoteri off: settles, pays, nothing opens), `:321` (points off: prize row
  written), `:331` (re-enable: no seed after no-win, seed after win). No refund path in the diff.
- [x] 7 Deactivated winner paid and notified — `settle.db.test.ts:377`; prize insert has no `members` join
  `settle.ts:147-157`; `writeNotifications` has no status filter (`src/server/notifications/write.ts:52-53`).
- [x] 8 One `lottery_result` per holder with system actor — `settle.db.test.ts:390`, `:413`; `settle.ts:159-181`;
  kind list = DB list (exemption removed, `notifications.test.ts`); copy `cookie-copy.test.ts`; link
  `notifications-state.test.ts` "lottery_result links to the Cookies tab".
- [x] 9 `lottery` signal only on the kiosk room, in the transaction — `settle.ts:262-265` → `notifyRoom`;
  `settle.db.test.ts:432` (one signal for the org with a kiosk, none on re-run, none without a kiosk);
  `useRoomEvents.ts:39-40` explicit dispatch, `useRoomEvents.test.ts` "lottery calls only onLottery; music no longer
  receives other kinds". Music path unchanged (`kind === "music"` → `onMusic`).
- [x] 10 `GET /api/lottery` — `route.ts` (503 without pool, settle in try/catch logging code only, then state,
  `no-store`), `route.test.ts` (3 tests), `state.db.test.ts` (10 tests: shape, privacy, results ≤ 10, winners
  hidden/shown, myResults, super-admin, kiosk/kioskClosed, R6). `maxTicketsPerMember` / `myRemaining` present, no cap
  key.
- [x] 11 `/api/points/me` settle before `readOwnBalance`, detached — `points/me/route.ts:15`; `points-routes.test.ts:125`
  (order settle → balance with 409 points_off), `:141` (never-resolving settle still returns balance). `readOwnBalance`
  returns only 409/200 (`src/server/points/history.ts:107-121`), so no 401/403 after the side effect.
- [x] 12 R7 / R1 / R6 — handlers return only 503 + `withAuth` codes; check:layers green; every query via `orgQuery`
  with `org_id = $1`; lock key `hashtextextended('simap.lottery:' || org_id)` `settle.ts:20`;
  `settle.db.test.ts:545` (org B untouched, A's lock does not block B), `state.db.test.ts:194`.
- [x] 13 All checks green (above).
- Ming verification after merge: none for this ticket (plan: end-to-end belongs to SIM-216/217/219).

### Issues
None.

### Scope
Every changed file is in the plan's file list (`impl-log.md` "Out-of-plan files: None" confirmed against the diff
stat); no High path touched; no migration.

### Impl-log deviations (judged)
- Notification amount from "holder has the winning ticket" × `prize_per_ticket` instead of the insert's `returning`:
  accepted; it keeps a winner's notification correct even if a prize row already existed (idempotency test `:528`).
  Skipping the prize insert at `prize_per_ticket = 0` is unreachable in practice (ticket price ≥ 1 by
  `lottery_draws_price_check`) and avoids the ledger's non-zero rule.
- `insert … select … from (select $1::uuid as org_id) o where o.org_id = $1::uuid`: accepted; same pattern as
  `notify.ts` / `write.ts`, satisfies the `orgQuery` guard.
- DTO timestamps via `toISOString` (ms): accepted; draw/sales-close times are ms-aligned, `opened_at`/`settled_at`
  are written from the ms-truncated `t`.

### Rules (CLAUDE.md)
No violations found. R1 (server files start with `import "server-only"`, layers green), R3 (no env/secret; number and
salt never logged, never in a signal or unsettled DTO), R6 (all queries org-scoped, `members.tier` not read), R7 (no
401/403 in handlers), R4 (in plan), R5 (green, new logic tested), R2 n/a.

### Blockers from review agents
None (the security reviewer's `review-security.md` reports no 🔴 and no 🟡).

### Nits (do not block)
- 💭 `src/server/lottery/settle.ts:84-90` hard-codes migration defaults for a missing settings row; only reachable if a
  draw exists without a settings row. A comment or reuse of shared constants would avoid drift.
- 💭 `src/server/lottery/state.ts:18` re-implements `formatNumber` from `@/lib/lottery/commit`.
- 💭 `settle.ts:263-264` signals the kiosk room even when that room is disabled (harmless; viewers just re-read).

### Follow-ups (out of scope)
- `src/test/db/lottery.ts` `lotterySettings` overwrites `carried_jackpot` with 0 on conflict (impl-log); SIM-216/217
  tests should pass `carried` explicitly.

Verdict: PASS
