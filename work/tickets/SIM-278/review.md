## Attempt 1 — 2026-12-28
Verdict: PASS

Reviewed: commit bb8c98e against its parent 02b39ce (the branch is stacked on SIM-277). During the review the working
tree also gained an uncommitted one-line SYS-03 edit in `docs/spec-v1.md`; see Issue 1.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, and again with the uncommitted SYS-03 edit in the tree.
- `pnpm typecheck` — exit 0. `pnpm check:layers` — exit 0, 2758 files, no violations.
- Unit tests, two parallel shards — exit 0 / 0: 6129 + 5655 = 11784 passed, 7 skipped, 0 failed. Same total as
  impl-log (11783 passed + 1 failed, then fixed); this is a full green run after that fix.
- `pnpm test:db` — exit 0, 106 files, 1833 passed (same as impl-log).
- `pnpm schema:check` — exit 0, includes "21 members.earners_hidden is boolean not null default false (D253)".
- `pnpm migrate:smoke` — exit 0.
- `pnpm build` — exit 0.
- Personal data: the only `@` matches in `git show HEAD` are the commit attribution address and `claude@2026-12-28`. A
  search of the text diffs in `origin/main..HEAD` for the two reported accounts finds nothing. The screenshot shows a
  demo name only.

### Acceptance criteria
- [x] Marked member on neither board, no gap, clearing brings them back — `src/server/points/ranking.ts:35` used only by
  `EARNERS_SQL` and `EVENT_EARNERS_SQL`; `ranking.db.test.ts:669` checks ranks 1, 2 and the return.
- [x] "Not ranked yet", nothing tells the member or others — own row is `{ rank: null, points: 0 }` in the same test; no
  notification in `src/server/points/earners-hidden.ts`; the mark is returned only by the admin-tier member read and `PUT`.
- [x] Other boards and balances unchanged — `RICHEST_SQL` (normal and event) and `SPENDERS_SQL` keep `MEMBER_FILTER`; the
  same test compares all three boards and the balance before and after.
- [x] Only an Admin reads or changes the mark; 403 from the wrapper — both routes use `withAuth(..., { tier: "admin" })`;
  `admin-points-routes.test.ts` has the new handler in its auth-mark and forbidden lists (as a Manager; a User is refused by the same tier check, not tested here) and asserts the
  service is not called.
- [x] R6: 404 for another org's Admin — select and update both filter `org_id = $1`; `ranking.db.test.ts:711`.
- [x] One audit row per change, none for the same value — row lock, compare, update and audit in one transaction
  (`earners-hidden.ts:24-48`); `ranking.db.test.ts:696`.

### Issues
#### Issue 1 — 🟡 should-fix — spec (does not hold the verdict; fix already in the working tree)
- **Where**: `docs/spec-v1.md`, SYS-03 (line 1393)
- **Expected**: the plan lists SYS-03 among the spec edits.
- **Actual**: commit bb8c98e does not change SYS-03, and impl-log says "Deviations: None". The text was added to the
  working tree during this review and is not committed.
- **Fix instruction**: commit that edit with the review files before opening the PR.

### Rules (CLAUDE.md)
No violations found. R2: one new column with a constant default, `lock_timeout` set, newest migration, README entry with a
rollback note. R4: every changed file is in the plan or is a test or work file. R7: domain refusals are 404/409; 401/403
only from the wrapper.

### Blockers from review agents
None. `security-review.md`: PASS.

### Nits (do not block)
- `src/ui/copy/audit.ts`: no label for `points.earners_hidden`, so the audit screen shows the raw code. Same as the
  existing `points.*` actions.
- `MemberPointsDialog.test.tsx` renders the view only; `saveHidden` (`MemberPointsDialog.tsx:223`: success, `points_off`,
  `not_found`, other errors) was reviewed by reading, not by a test.

### Follow-ups (out of scope)
- Audit labels for the `points.*` actions.
