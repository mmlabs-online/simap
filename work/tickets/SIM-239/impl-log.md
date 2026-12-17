## Attempt 1 — 2026-12-17

### Files touched
| File | Required because |
|---|---|
| src/lib/validate/invitation.ts | optional canonical-UUID `batch` key |
| src/server/invitations/record.ts | audit meta `{role, batch}` when batch given (OQ-309) |
| src/lib/identity/errors.ts | `INVITE_ERROR_CODES` (`origin_not_allowed`) |
| src/ui/auth/identityClient.ts | `invite` takes optional `signal`, accepts `origin_not_allowed` |
| src/lib/invitations/roles.ts | `canBulkInvite`, `BULK_ROLE` |
| src/lib/invitations/parse-addresses.ts (new) | parser, 200 cap |
| src/lib/invitations/bulk-preview.ts (new) | classify, collectKnown, summary, failedRows, copyText |
| src/lib/invitations/bulk-send.ts (new) | runner and reducer |
| src/ui/invitations/useBulkInvite.ts (new) | hook wiring |
| src/ui/invitations/BulkInviteDialog.tsx (new) | view and container |
| src/ui/invitations/InviteModeSwitch.tsx (new) | mode radios |
| src/ui/invitations/InviteDialog.tsx | `modeSwitch` slot |
| src/ui/invitations/InvitePeople.tsx | mode state, render bulk dialog |
| src/ui/copy/invitations-bulk.ts (new) | bulk strings (D36) |
| src/ui/screen-tokens.test.ts | two new `.tsx` in MIGRATED |
| src/app/api/invitations/route.ts | not changed (no edit needed) |

### Tests added / changed
- validate/invitation.test.ts (batch valid/absent/refused), server/invitations/record.test.ts (meta with batch), record.db.test.ts (batch meta, repeat call: one row, two audit rows; not run locally, CI runs `pnpm test:db`), api/invitations/route.test.ts (valid batch, bad batch 400, manager+manager+batch 422), identity/errors.test.ts, ui/auth/identityClient.test.ts (origin_not_allowed, abort), invitations/roles.test.ts, parse-addresses.test.ts, bulk-preview.test.ts, bulk-send.test.ts (gap, 429, stop codes, refusals, record fail, abort, retry, no console, reducer), ui/invitations/BulkInviteDialog.test.tsx.
- Deviation from plan text: `nguyễn@x.vn` is VALID (existing `normalizeInviteEmail` accepts a Vietnamese local part); the parser test asserts that.

### Checks (actual output summary)
- typecheck: exit 0
- format:check: exit 0
- check:layers: 2524 files, no violations
- test: Test Files 997 passed | 1 skipped; Tests 10495 passed | 7 skipped
- build: exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Live refresh of the pending list after a batch (page reload shows it).
- Separate "Try saving again" for *Sent, not recorded* rows.

### Scope self-check
- Could the diff be smaller? No; every file is in the plan list.
- Diff size: about +1500 lines including tests.
