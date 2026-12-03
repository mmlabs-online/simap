Verdict: PASS
## Attempt 1 — 2026-12-03

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1369 files, no violations"
- `pnpm test` — exit 0, Test Files 533 passed | 1 skipped (534); Tests 5344 passed | 7 skipped (5351)
- `pnpm build` — exit 0
- `pnpm test:db` — run by the reviewer against a throwaway local Postgres 16 (port 55437, data dir in /var/tmp, stopped and
  removed afterwards): exit 0, Test Files 35 passed (35); Tests 569 passed (569)
- All results match impl-log attempt 1.

### Acceptance criteria
- [x] Assign to another member writes exactly one notification in the same transaction — evidence:
  `src/server/devices/devices.ts:557` calls `writeNotifications` inside the `inTx` callback, after `writeAudit` and before
  `reload`; `devices.db.test.ts:805` asserts one row, `member_id` = receiver, kind `device_import_assigned`, entity
  `device`/id, payload `{count: 1}` (passes in test:db).
- [x] Self-assign creates no notification — evidence: `writeNotifications` drops rows with `m.sub = actorSub`
  (`src/server/notifications/write.ts:32`); `devices.db.test.ts:821` asserts one `device.assign` audit row and zero
  notifications.
- [x] Refused assign creates none — evidence: every refusal in `assignDevice` (`devices.ts:514-534`) returns/throws before
  the write; `devices.db.test.ts:830` covers owned device, user tier, pending handoff, unknown device (404), other-org
  member and deactivated member, then asserts zero notification rows in the org.
- [x] Reuses the existing kind, no migration — evidence: diff has no `db/migrations/**` file and no change to
  `NOTIFICATION_KINDS`; only `deviceImportAssigned(..., 1)` is called.

Ming verification after merge: none in the plan (optional: assign a device to another member in the hosted app and see
the bell entry link to My devices).

### Scope
Changed code files: `src/server/devices/devices.ts`, `src/lib/notifications/build.ts` (comment only),
`src/server/devices/devices.db.test.ts` — all in the plan. Other changed files are workflow files (`work/backlog.md`,
`work/tickets/SIM-126.2/ticket.md` state MERGED, SIM-127 ticket/plan/impl-log). No High path changed.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: server imports lib/server via `@/`. R2: no schema change. R6: recipients joined through
`members` of the scope org. R7: the notification is written only after all refusals; no 401/403 after a write.
R5: new behaviour has DB tests.

### Blockers from review agents
`src/server/` changed, so the `security-ai-generated-code-auditor` trigger applies; the orchestrator fills this in.
- None. `security-review.md` attempt 1: PASS, 0 🔴, 0 🟡 (two 🟢 test-hardening notes, carried as follow-ups).

### Nits (do not block)
- `devices.db.test.ts:830-848`: the refusal case only asserts `!r.ok` for each call, not the expected status/code
  (the plan listed 409 device_owned, 422 member_not_assignable, ...). A refusal for a different reason would still pass.
  Asserting the codes would pin the cases.
- The "other org" case is an other-org member; an other-org device takes the same 404 path as the random-UUID device,
  so it is covered in effect.

### Follow-ups (out of scope)
- Kind name `device_import_assigned` now also covers manual assigns; renaming needs a forward-only migration (High path),
  as recorded in the plan.
- SIM-128 (bulk assign) should decide one notification per device vs one per member with `count: N` (plan A4).
