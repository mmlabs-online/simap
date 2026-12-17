## Attempt 1 — 2026-12-17
Verdict: PASS

Reviewed commit 576386f6 (HEAD 1ed5ed8d only flips the ticket state), branch `claude/keen-ride-a9979z`, diff
`origin/main...HEAD` (28 files, +1712/-13).

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format" (2647 files).
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 2524 files, no violations".
- `pnpm test`: exit 0, Test Files 997 passed | 1 skipped; Tests 10495 passed | 7 skipped (same as impl-log).
- `pnpm build`: exit 0.
- `pnpm test:db src/server/invitations/record.db.test.ts` (local Postgres): exit 0, 5 passed (includes the new batch-meta test, which impl-log says was not run locally).

### Acceptance criteria
- [x] Only Admin and Manager see the mode; role is `simap:user` only; the API still refuses a role above the inviter's (422 `role_not_allowed`). Evidence: `roles.test.ts › canBulkInvite is true for admin and manager, false for user`; `InvitePeople.tsx` renders the switch and `BulkInviteDialog` only when `canBulkInvite(tier)`; `BulkInviteDialog.test.tsx › edit: labelled textarea, hint, no role picker`; the runner hard-codes `BULK_ROLE` (`bulk-send.ts` record call, `useBulkInvite.ts` invite call); `route.test.ts › manager + simap:manager + batch -> 422, service not called`.
- [x] Parsing and preview classify every row as in AUT-07; more than 200 refused before sending. Evidence: `parse-addresses.test.ts` (separators, `Name <a@b.c>`, quoted comma, case-fold and first occurrence wins, 200 ok / 201 too many, 1000-token and char guards); `bulk-preview.test.ts › applies invalid > duplicate > member > invited > will`, `collectKnown` fail-closed; `BulkInviteDialog.test.tsx › edit: too many shows the error and disables the button`; `useBulkInvite.ts` `send` also guards `parsed.tooMany`.
- [x] Sequential, at least 500 ms apart; 429 waits `Retry-After`, at most 3 retries; batch-wide refusals stop the batch. Evidence: `bulk-send.test.ts › sends one at a time, at least 500 ms after the previous call ended…`, `a 429 waits Retry-After…`, `a missing Retry-After waits 30 s; the 4th 429 marks the row rate limited and continues`, `it.each(BATCH_STOP_CODES) %s stops the batch and marks the rest not sent`, abort tests.
- [x] Each sent invitation recorded once with one `invitation.create` audit row `{role, batch}`. Evidence: `bulk-send.test.ts › a failed record is sent-not-recorded and never re-invites`, `a retry run over failed rows keeps the batch id`; `record.test.ts › audit meta carries the batch id only when given`; `record.db.test.ts › stores the batch id in the audit meta…` (run by reviewer, green); `invitation.test.ts` batch valid/absent/refused; `route.test.ts › a valid batch -> 201 …; a bad batch -> 400, service not called`.
- [x] Results, Retry failed and Copy failed addresses behave as in AUT-07; addresses never logged. Evidence: `bulk-preview.test.ts › failedRows = rateLimited + notSent; copyText joins with new lines`; `bulk-send.test.ts › retry requeues only rate limited and not sent rows`, `never writes to the console`; `BulkInviteDialog.test.tsx › done: results, Retry failed and Copy failed addresses`; `git diff origin/main...HEAD -- 'src/**' | grep '^+.*console\.'` → no matches.

Ming verification after merge (carry in the PR):
- Paste ~10 addresses (one existing member, one pending, one invalid, one duplicate, `Name <a@b.c>`), send; emails arrive; after reload the Members page lists the new pending invitations; Audit shows one `invitation.create` per sent row with the same `batch`.
- Ask Identity for its documented invitation rate limit with the M-223 request (OQ-307); tune `BULK_GAP_MS` if needed.

### Issues
None blocking.

#### Issue 1 — 🟡 should-fix (follow-up acceptable) — parser silently drops an address
- **Where**: `src/lib/invitations/parse-addresses.ts:25-26`
- **Expected**: every address in the pasted text appears as a row (spec: split on spaces too).
- **Actual**: an entry (between `,` `;` or new lines) with any `<…>` keeps only the bracketed parts, so `Ann <a@x.vn> b@x.vn` yields only `a@x.vn`; `b@x.vn` is not shown as a row at all (not even as invalid). Rare paste shape, no data loss on the server, so not a blocker.
- **Fix instruction**: in `tokensOf`, when an entry has brackets, also split the text outside the brackets (after removing the `Name` words, e.g. keep the remaining whitespace tokens that contain `@`) and add a test `Ann <a@x.vn> b@x.vn` → two valid rows.

### Rules (CLAUDE.md)
No violations found. R1: new lib files are pure, UI imports only lib/ui (check:layers clean). R2: no schema change (batch lives in `audit_log.meta`). R3: no `console` in new code, batch id is a random UUID, no addresses in audit meta. R6: record path unchanged, scoped by the token. R7: `batch` validated in the validator before the write (400). R4: every changed file is in the plan's file list (`route.ts` not changed, as planned). R5: new logic has tests.

### Blockers from review agents
None. `security-review.md` Attempt 1: no 🔴, no 🟡 (8 🟢 notes; follow-up: cap the bulk Retry-After wait).

### Nits (do not block)
- `useBulkInvite.ts` `run`: the invite stub throws a plain `{ code: "session_invalid" }` object; fine for `codeOf`, but an `AuthError`-shaped helper would be clearer.
- Pacing gap is measured from the end of the Identity call, so the record call's latency counts toward the 500 ms; this matches plan decision 7.

### Follow-ups (out of scope)
- Parser: addresses after a `Name <a@b.c>` in the same space-separated entry (Issue 1).
- Live refresh of the pending list after a batch; "Try saving again" for *Sent, not recorded* rows (from impl-log).
