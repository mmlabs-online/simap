# Review — SIM-196.1

## Attempt 1 — 2026-12-11
Verdict: REWORK

### Checks (run by reviewer)
Run in `/home/user/wt-SIM-196.1` at `fcdff5e5`. Each result matches impl-log.md.
- `pnpm format:check` — exit 0, clean
- `pnpm typecheck` — exit 0, clean
- `pnpm check:layers` — exit 0, "2101 files, no violations"
- `pnpm test` — exit 0, Test Files 821 passed | 1 skipped (822); Tests 8451 passed | 7 skipped (8458)
- `pnpm build` — exit 0, "Compiled successfully", 37/37 static pages
- `pnpm test:db` (local `DATABASE_URL`) — exit 0, Test Files 68 passed (68); Tests 1116 passed (1116). The known flake at `layout.db.test.ts:1488` did not fail, so no rerun was needed.

### Acceptance criteria
- [ ] AC1. Hiding or deleting a track (the uploader's own delete included) refunds every other member's pending paid item of it in full and the playing one by half.
  - Hide: met. `lounge-drop.db.test.ts:200` "hide: pending item full, playing head half, other tracks untouched" shows b gets 4, a (playing) gets 2, and c is untouched.
  - Delete: FAILED, see Issue 1.
- [x] AC2. Disable, unmark and room delete refund pending items in full and the playing one by half.
  - `lounge-drop.db.test.ts:248` (disableRoom, and a repeat disable writes nothing), `:263` (updateRoom unmark, exactly one music signal) and `:277` (deleteRoom).
  - `:289` covers the not-a-lounge and disabled read backstops (`playback.ts:123`, `lounge.ts:221`).
  - Code: `clearLoungeLocked` (`src/server/music/lounge.ts:233-252`) uses `refundsOf` for a stale date and `exitRefunds(sp.next, all)` for the same date. The two lists never overlap, because a stale date gives `next` undefined.
- [x] AC3. A deactivated member's dropped items get no refund, on every path.
  - `lounge-drop.db.test.ts:309` (hide, clear, day end) and `:330` (read-backstop trim).
  - The single rule is the writer's `m.status = 'active'` join (`src/server/points/music-charge.ts:135`).
- [x] AC4. On the first lounge read or write of a new work date the stale items are refunded once, before they are dropped: ended before midnight gets nothing, playing at midnight gets half, the rest get full; a second read writes nothing.
  - Unit tests in `src/lib/music/lounge.test.ts:201-288`:
    - an item ending exactly at the cutoff counts as played, and an item starting exactly at it is dropped (±1 ms);
    - a queue several days old;
    - a backwards clock (`limit = min(endOfWorkDate, now)`, `src/lib/music/lounge.ts:44`);
    - a head that started at or after the cutoff gets the full amount;
    - the rounding.
  - `endOfWorkDate`: `work-date.test.ts:35`.
  - DB tests: `lounge-drop.db.test.ts:341` (GET: b half 2, c full 4, one signal, key gone) and `:379` (the add path, F1).
  - Memory guard: `:354`, where a second read issues no `insert into points_ledger`.
  - Ledger-key guard: `:366`, where an item already refunded keeps its first amount of 1.
  - Write-first order: `lounge.ts:205-206`.
- [x] AC5. A refund write failure never blocks the read or the drop, and is logged as `{ event: "lounge_refund_failed" }` with no ids.
  - `lounge-drop.db.test.ts:423` covers GET day end, disableRoom, updateRoom unmark, deleteRoom and setTrackHidden. Each returns ok, the queue is cleared, and the log line is exactly `[{"event":"lounge_refund_failed"}]`.
  - `writeDropRefunds` (`lounge.ts:155-172`) catches everything and does not log the error object.
- [x] AC6. Refunds are written while points are off, the upload price is never refunded, and a restart refunds nothing.
  - `lounge-drop.db.test.ts:469`, `:477` and `:492`. `writeDropRefunds` never reads `enabled`.

### Focus items checked
- **One amount rule.** `refundAmount` (`src/lib/music/lounge.ts:22`) is used by `refundsOf` (`:73-74`), `exitRefunds` (`:80-93`) and `dropRefund` (`:174`). The agreement test is `lounge.test.ts:279`.
  - In `normalizeLocked`, amounts come from the pre-trim state (`lounge.ts:199`, before `trim` at `:200`), so the head's half is computed before `trim` resets `headStartedAtMs`.
- **R7 and post-commit safety.** Every refund write goes through `writeDropRefunds`, which never throws. The rest of the new post-commit code is pure lib code or memory changes. The `factsOf` read that `syncLounges` now does sits inside its existing try/catch (`lounge.ts:752-759`). The callers `disable.ts:213`, `rooms.ts:215`, `rooms.ts:345`, `library.ts:459` and `library.ts:543` all run after `withTx` returns on the pool, so no committed route can change its status.
- **`setLoungeMark(false)` sends one signal.** It calls `clearLoungeLocked(..., { signal: false })` at `playback.ts:257`, then signals once at `:259`. Unit test `playback.unit.test.ts:133`, DB test `lounge-drop.db.test.ts:263`.
- **No nested room-queue run.** `clearLoungeLocked` and `normalizeLocked` never call `deps.queue.run`. They are reached only from inside a run (`clearLounge`, `dropJukebox`, `setLoungeMark`, `readMusic`, `syncLounges`, add, reserve, append, skip, remove). The route callers hold no transaction while waiting.
- **R6.** `writeMusicRefunds` goes through `orgQuery` with `$1 = scope.orgId` and joins `members` on `org_id`. `syncLounges` walks only `lounge.roomsOfOrg(org)`. DB test `lounge-drop.db.test.ts:502`.
- **Logs.** The only new line is the bare `lounge_refund_failed`.
- **Add path (OQ-194 a).** Nothing is awaited between the commit and `lounge.set` (`lounge.ts:457-473`). The refund is written after the store write (`:479`). On the replay and `!final.ok` branches memory is left alone, so the next read's normalize refunds the stale items.

### Issues
#### Issue 1 — 🔴 blocker — AC1 delete path has no evidence for other members' items
- **Where**: `src/server/music/lounge-drop.db.test.ts:215-245`, test "delete (uploader's own): other members' items and the uploader's own item refunded".
- **Expected**: AC1's delete clause is that a delete, including the uploader's own delete, "refunds every other member's pending paid item of it in full and the playing one by half". The plan's verification table names this test as that evidence.
- **Actual**:
  - The only item of the deleted track `t` belongs to the uploader `up` (`:231`, `:243`).
  - `other` queues only `filler`, which is not deleted.
  - So no test deletes a track that another member queued, and no test shows a half refund on delete.
  - The test name claims "other members' items" but nothing asserts it.
  - The delete path filters on `deleted_at is null` in `factsOf` (`lounge.ts:128`), not on `hidden`, so the hide test does not cover it.
  - A regression that refunded only the deleting member's items would pass every test.
- **Fix instruction**: in `lounge-drop.db.test.ts`, add a delete test (or rework this one) where the uploader deletes their own tracks while other members hold the items:
  1. `up` uploads two tracks, T1 and T2, inserted with `uploaded_by = up.sub` as the current test does.
  2. Member `x` queues T1, which becomes the head. Member `y` queues T2, which is pending. Then advance `f.clock.t += 500`.
  3. Call `deleteTrack(pool, drive, f.scope, { sub: up.sub, isAdmin: false }, T2)`. Assert that `y` gets a full refund (`paid`, 4).
  4. Call `deleteTrack(... T1)`. Assert that `x` gets `ceil(paid/2)` (2) and the queue is empty.

  Keep the existing uploader's-own-item case as its own test (A1), renamed to what it asserts, for example "delete (uploader's own item): refunded to the uploader (A1)".

### Rules (CLAUDE.md)
No violations found.
- R1: `check:layers` is clean, and the amount rules live in `src/lib`.
- R2: no schema change.
- R3: no config.
- R4: every changed file is in the plan's file list. `ticket.md` changed only in its state fields, and `security-review.md` is a review-agent file.
- R5: new logic has unit and DB tests, apart from Issue 1.
- R6, R7: see Focus items.

### Blockers from review agents
None. `security-review.md` reports no 🔴 or 🟡, only three 💭 notes.

### Nits (do not block)
- 💭 `lounge-drop.db.test.ts:379` (day end via add) asserts only the refunded refs, not the amounts (b half, c full). Asserting `amount` too would pin the F1 path to the day-end rules.
- 💭 `playback.unit.test.ts:133` seeds `paid: 0`, so it checks the single signal but not the refund write. That is fine, because the DB test at `lounge-drop.db.test.ts:263` covers the write.
- 💭 `dropJukebox` can still signal twice, once for the jukebox and once for the lounge. This predates the ticket and is out of scope.

### Ming verification after merge
None; every criterion is covered by unit or DB tests. For the PR:
- Ming decides plan A1: an uploader who deletes their own track gets their own queued item refunded (full, or half if it is playing). No exception is coded. Overruling it would be a small follow-up.
- State in the PR that `GET /api/rooms/{id}/music` now writes `music_refund` ledger rows on a work-date roll or a backstop clear, by design (OQ-196). Nobody should later make it read-only.
- Watch production logs for `lounge_refund_failed`. A failed refund is lost by design (AC5) and needs a manual grant.

### Follow-ups (out of scope)
- Align `removeFromLounge` (SIM-196) with the write-first order and route it through `writeDropRefunds` (plan A2).
- Two refund-failure event names remain: `music_refund_failed` (`refundQueueCharge`, add and upload) and `lounge_refund_failed`. Consider folding `refundQueueCharge` into `writeMusicRefunds` (API consult, open question 4).
- The room queue has no timeout, so a refund insert waiting on a member-row lock stalls that room's music (architect risk, plan A4).
