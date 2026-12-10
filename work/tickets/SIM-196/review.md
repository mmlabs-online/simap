# Review — SIM-196

## Attempt 1 — 2026-12-10
Verdict: PASS

Scope reviewed: part 1 of the approved split (AC1, AC2, AC5 and the Admin-remove part of AC3). Drop-path and day-end
refunds (the other AC3 paths and AC4) are SIM-196.1 and were not checked here.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 2093 files, no violations".
- `pnpm test`: exit 0, Test Files 819 passed | 1 skipped (820); Tests 8385 passed | 7 skipped (8392).
- `pnpm build`: exit 0.
- `pnpm test:db` (local Postgres 16): first run exit 1, Tests 1 failed | 1096 passed (1097). The failure was
  `src/server/layout/layout.db.test.ts:1488` "switch writes exactly one seat.set_change audit row …", which expected
  `[undefined, 1]` and got `[1, undefined]` (unordered audit rows). No layout file is in the diff. Re-run: exit 0,
  Test Files 67 passed (67), Tests 1097 passed (1097). This matches what impl-log reported, so it is a known flaky test
  and is not blocking.

### Acceptance criteria
- [x] AC1: skipping another member's playing item charges the skip price once and refunds the owner ceil(paid / 2)
  with actor `system`. Evidence: `lounge-skip.db.test.ts` › "one music_skip of -2 and one music_refund of +1 (paid 1),
  actor system, ref = item id, next item plays at now", "paid 3 refunds 2 (rounded up); paid 0 … writes only the
  music_skip row", "skip price 0: no music_skip row, owner still refunded ceil(paid/2)", "spend balance after skip".
  `music-charge.test.ts` › planSkip refund rounding. The refund amount comes from `head.paid`
  (`src/server/music/lounge.ts:585-592`), not from the current price.
- [x] AC2: skipping one's own item is free and writes no row, and a stale or parallel second skip is 200 with nothing
  charged. Evidence: `lounge-skip.db.test.ts` › "own item: skipped true, no ledger row, points on or off", "a stale
  item id (not the head, already ended by the clock, removed, unknown) …", "two parallel skips of one item by two
  members …", "the same member re-sends the skip …". The stale check runs at `lounge.ts:578`, before any price or
  balance read. It uses the same `now` as `removeItem`, and nothing is awaited between commit and store write
  (`lounge.ts:616-622`).
- [x] AC3 (Admin-remove part only): a pending paid item is refunded in full, a playing one by half, a deactivated
  member's item gets nothing, and a repeat writes nothing. Evidence: `lounge-skip.db.test.ts` › "Admin remove refunds"
  (3 tests) and "writeMusicRefunds skips an inactive member and a 0 amount; a repeat key writes nothing …".
  `lounge.unit.test.ts` › "a paid pending item writes one music_refund insert …" and "a failing refund write still
  removes the item, signals once and logs only { event: lounge_refund_failed }". `lounge.test.ts` › dropRefund edges.
- [x] AC5: no API response or history row names the skipper. R6 (other org → 404) and R7 hold. Evidence:
  `lounge-skip.db.test.ts` › "anonymity: …": the skip response and `readMusic` do not contain the skipper's id, sub or
  name, and the owner's history row has actor null, reason = title and no item ref. "another org's scope: 404
  not_found, no ledger row, queue unchanged". `queue-routes.test.ts` › "POST skip" (401 only from the wrapper with no
  service call; refusals pass through).
- Refusals and points-off (plan AC4): `lounge-skip.db.test.ts` › "skip: refusals" covers every code with no row
  written, the queue unchanged and no signal.

### Code review notes (focus areas)
- **Anonymity.**
  - `LoungeState` and `LoungeItemDto` have no skipper field, and the realtime signal carries no data.
  - The `skipped` flag only describes the caller's own request.
  - The refund row has actor `system`, and history never selects `ref`.
  - The only new log line is `{ event: "lounge_refund_failed" }` (`lounge.ts:674`), with no ids.
- **R7.**
  - The route returns only 404, 400 and 503, or the service's 404/409/422 (`LoungeRefusal` has no 401/403).
  - Every refusal is returned from inside the transaction before any insert, so `withTx` commits an empty transaction.
  - Admin remove still answers 200, and its refund write comes after the memory change.
- **R6.**
  - Every new query goes through `orgQuery`.
  - The charged member comes from the verified sub (`checkInLocked`).
  - The refunded member comes from the org-keyed in-memory item.
  - The `writeMusicRefunds` joins are scoped by `org_id = $1` (`src/server/points/music-charge.ts:122-145`).
- **Stale and parallel skips.** Both are serialised by the per-room queue task. The (member, source, ref) key is the
  backstop. When `insertLedgerRow` returns `inserted: false`, no refund is written but the queue still advances
  (`lounge.ts:607`).
- **Commit-then-mutate ordering.**
  - `normalizeLocked` runs before the transaction (`lounge.ts:562`).
  - The store write and signal happen after `withTx` resolves, with no await in between.
  - Admin remove changes memory first and then awaits the refund in a try/catch (`lounge.ts:656-675`).

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: `planSkip`, `dropRefund` and the validator are pure lib code. The route is the only entry into `skipLoungeItem`,
  and `check:layers` is clean.
- R2: no schema change.
- R3: no new env, and logs carry no ids.
- R4: every changed file is in the plan's file list, and `ticket.md` changed only for its state and handoff. No High
  path was touched.
- R5: checks are green (see the flaky note above) and the new logic has tests.

### Blockers from review agents
None.

### Nits (do not block)
- `src/server/music/lounge-skip.db.test.ts:413`: `expect(it.id).toBeTruthy()` is a filler assertion. A sharper check
  would be that the other member's item `it` is still queued after the remove.
- `src/server/music/lounge-skip.db.test.ts:273`: `expect(before).toBeGreaterThan(0)` asserts nothing useful. The
  "queue and ledger unchanged" claim for the not-head/unknown ids rests on the queue length, plus a `count` taken only
  after the remove.
- The parallel-skip DB test is decided by the room-task serialisation, so it never exercises the ledger key. The
  repeat-key behaviour is covered by the `writeMusicRefunds` test.

### Follow-ups (out of scope)
- SIM-196.1: refunds on track hide/delete, room disable/unmark/delete, deactivation and day end (ticket AC3 other
  paths, AC4).
- `src/server/layout/layout.db.test.ts:1488`: the assertion depends on the order of unordered audit rows and fails
  intermittently in `pnpm test:db`. Order the query or compare as a set.
- Fold `refundQueueCharge` into `writeMusicRefunds`.
- Spec doc debt: PRE-15 *Member skip* refusals do not list `price_changed` (it is only in OQ-200).
- Plan Question 8: order identity sync's member locks by id, to remove the deadlock exposure with skip, grants and
  kudos.

### Ming verification after merge (carried to the PR)
- Release with SIM-194/195 (and SIM-198 for the UI). In an org with points on, member A queues a track. Member B,
  checked in to the same lounge, skips it. A's history should show +1 with the track title and no name, and B's should
  show −2. Then queue another track and have an Admin remove it while pending: A should get +1.
