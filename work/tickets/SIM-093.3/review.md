# Review — SIM-093.3

## Attempt 1 — 2026-12-03
Verdict: PASS

Scope reviewed: slice 1 only (AC1, AC3). AC2 is struck in ticket.md and moved to SIM-093.6 (D127, M-135).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1308 files, no violations"
- `pnpm test` — exit 0, "Test Files 507 passed | 1 skipped (508); Tests 5009 passed | 7 skipped (5016)"
- `pnpm build` — exit 0
- `pnpm test:db` — exit 0 against a throwaway local Postgres 16 cluster (UTF8, 127.0.0.1:54331, removed afterwards):
  "Test Files 31 passed (31); Tests 501 passed (501)". (A first run on a SQL_ASCII cluster failed 15 diacritics
  tests in unrelated files; an artifact of the cluster encoding, gone after re-initdb with `-E UTF8`.)
- All results match impl-log.md.

### Acceptance criteria
- [x] AC1 Each device event creates one notification for the affected member — evidence:
  `src/server/devices/handoffs.ts:202` (startTransfer → `transferWaiting(v.toMemberId, id)`), `:559`
  (confirmReturnOnce → `returnConfirmed(h.from_member_id, id)`), `:620-622` (confirmExtensionOnce → approved),
  `:384-388` (closeHandoff, decline of an extension only → rejected); each call is after `writeAudit`, inside the
  same `inTx`, after every refusal. Tests green: `notifications.db.test.ts` › "device events: transfer start notifies
  the recipient only (owner actor and Manager+ actor)", "… return confirm notifies the former owner; transfer
  confirm/decline, cancels, take-back, start return/extension notify nobody", "… extension approve and decline notify
  the requester; Manager approving their own extension -> none"; `notifications.test.ts` builder tests;
  `handoffs.test.ts` › "startTransfer writes one notification insert after the audit; a refused start writes none".
- [x] AC3 All rows org-scoped and 30-day retention — evidence: all writes go through `writeNotifications`
  (`src/server/notifications/write.ts`: org-joined insert via `members`, actor filter, bounded cleanup);
  `notifications.db.test.ts` › "device events: rolled-back confirm (handoff_stale) writes nothing; second org
  untouched; expired row of the recipient deleted on next write" (green).
- AC2 — not in this slice (SIM-093.6, D127).

Ming verification after merge (carry to the PR):
- A User transfers a device to a colleague; the colleague's bell shows "A device transfer is waiting for you." and
  the link opens My Portal → Devices.
- An Admin confirms a User's return; the User's bell shows "Your device return was confirmed." (My Portal → Devices).

### Issues
None.

Scope: every changed source file is in plan.md's file list. `work/ming-todo.md` (M-135 marked answered) and the
ticket's work files are workflow bookkeeping, not code. No High path changed.

### Rules (CLAUDE.md)
No violations found. R1: builders in `src/lib/notifications/build.ts`, server imports via `@/`; check:layers clean.
R6: inserts via `orgQuery` with org-joined `members`. R7: no auth code added; notifications only on the success path,
after all refusals. R2: no schema change. R5: new logic has unit and DB tests.

### Blockers from review agents
None at the time of writing (security trigger matches `src/server/`; the orchestrator adds any 🔴 from
`security-review.md`).

### Nits (do not block)
- `handoffs.test.ts` refusal case asserts only the absence of the notification insert; it could also assert the
  refusal code (`handoff_pending` or equivalent) so the test cannot pass for an unrelated refusal.
- An extension a Manager+ started on the owner's behalf and then approves notifies the owner as "your extension was
  approved"; consistent with the spec wording (the request is about the owner's device), noted only for awareness.

### Follow-ups (out of scope)
- As in impl-log: take-back / owner of a Manager+ transfer notifications (no spec event); payload with device label /
  expiry.

### Review agents (attempt 1)
- `security-ai-generated-code-auditor` → `security-review.md`: no 🔴, no 🟡. 💭 the "rolled-back confirm" DB test exercises a refusal before any write (rename suggested); 💭 no device test with a cross-org recipient (covered by the shared writer test).
