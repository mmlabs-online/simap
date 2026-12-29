## Attempt 1 — 2026-12-29
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (same time as the next two)
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, "3047 files, no violations"
- `pnpm build` — exit 0; `pnpm check:dev-bundle` — exit 0, "no dev-token strings in .next/static"
- `pnpm test` (alone) — exit 0, 13326 passed, 7 skipped
- `node scripts/test-db.mjs` in full (PostgreSQL 16.16, port 5433) — exit 0, 119 files, 2121 tests passed
- `bounded-delete.db.test.ts` alone, 5 runs — 5 of 5 passed, 7 tests each

The results match impl-log.md.

### Acceptance criteria
- [x] The cause is found and recorded (confirmed by a repeatable run) — evidence: a scratch copy of HEAD with the three
  product files from `origin/main` gave `4 failed | 3 passed (7)` in 5 of 5 runs. The same four product cases failed each
  time and the three controls passed. With the fix, 7 of 7 pass.
- [x] Both tests are deterministic, without skipping or loosening what they assert — evidence: `chat.db.test.ts` and
  `chat-images.db.test.ts` are not in the diff. The new SQL cannot pass the limit whatever plan is chosen. My full run is
  green; impl-log records 20 runs of the reported files and 5 full runs (not repeated here in that number).

### Issues
None.

### What was checked beyond the criteria
- **Control cases, on 16:** in the room-sweep control the statistics give one row for the new org, autovacuum is off on
  the three tables, and no node carries the "disabled" cost penalty. The nested loop semi join stayed chosen when I varied
  `random_page_cost`, `cpu_operator_cost` and `cpu_tuple_cost`. I ran this on the room-sweep shape only.
- **Control cases, on 17 (judged, not run):** all eight `enable_*` settings exist in 17 and work through the same cost
  penalty. The rival plan that would run the subquery once (unique ids first) needs an extra sort and unique step on the
  same scans, so it costs slightly more. I expect the same plan. If 17 chooses another one, only the three
  controls fail, in the CI step `pnpm test:db`, before merge; the product cases still pass, as their limit does not depend
  on the plan. The planner's choice does not vary by timing, so it would fail every time and not now and then. The first
  CI run on 17 is therefore the proof and must be green before the merge.
- **Kept in the SQL:** the inner selects are unchanged (`order by`, `limit`, `for update [of m] skip locked`).
  `org_id = $1` is in both the CTE and the delete. Cascades to `chat_image` are asserted by the new test.
- **Two sweeps at once** (scratch script, room sweep, 700 expired rows, default and forced plan): 500 + 200, no wait, no
  overlap, never above 500; also in 20 simultaneous rounds per plan.
- **Rows changed between snapshot and lock** (same script): a row whose `created_at` became current was kept, a
  soft-deleted one was still swept, and exactly 500 were deleted. Once selected, a row is locked until commit: a late update
  waited. No code in `src/server` updates `created_at` of these rows, and both retention periods are fixed in code (7 and
  30 days), so there is no retention setting to change.
- **Cost on large tables** (400,000 messages, about 5,700 images, 400,000 notifications, real indexes, fresh statistics,
  `explain (analyze, buffers)`): old and new have the same inner plan and both finish with a primary-key or unique-index
  lookup per id. Estimated cost old / new: room 7189 / 5752, images 1223 / 1223, notifications 2828 / 2830. The new
  statement was not slower in any case (it ran second on a warm cache, so the times are not a gain).
- **Same shape elsewhere in `src/server`:** none left. `push/subscriptions.ts:48` has `offset` and no row lock, so a rescan
  returns the same set. `presence.ts:710` has no limit. The other `skip locked` uses (`pet-battle/store.ts:68`,
  `xidach/store.ts:64`) are plain selects.
- **SQL-shape assertions:** `rooms.test.ts:380` is stricter than before. `write.test.ts:54` still pins the table, limit and
  `skip locked` and adds `as materialized`; see the nit on its end. No other unit test looks for the old start of these
  statements.

### Rules (CLAUDE.md)
No violations found. R2: no schema change. R4: all changed files are in the plan. R6: see above.

### Blockers from review agents
None (`security-review.md`: PASS, no 🔴 or 🟡).

### Nits (do not block)
- 💭 `src/server/notifications/write.test.ts:55`: the regex now stops after `delete from notifications `. Ending it with
  `where org_id = \$1 and id in \(select id from doomed\)$` would also pin the org filter and the link to the CTE. The old
  regex did not pin those either, and the DB tests cover the behaviour.
- 💭 `src/server/db/bounded-delete.db.test.ts`: only the image case seeds another org (also noted in `security-review.md`).
- 💭 `ticket.md`, "Root cause" still says **suspected**; it is now confirmed.

### Follow-ups (out of scope)
- None.
