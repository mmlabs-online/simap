# Impl log — SIM-093.3

## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| `src/lib/notifications/build.ts` | `transferWaiting`, `returnConfirmed`, `extensionDecided` builders (payload `{}`) |
| `src/lib/notifications/notifications.test.ts` | builder tests (R5) |
| `src/server/devices/handoffs.ts` | `writeNotifications` after `writeAudit`, success path only: startTransfer, confirmReturnOnce, confirmExtensionOnce, closeHandoff (decline of an extension) |
| `src/server/devices/handoffs.test.ts` | startTransfer writes one notification insert after the audit; refused start writes none |
| `src/server/notifications/notifications.db.test.ts` | describe "device events (SIM-093.3)", 4 tests (AC1, AC3) |

### Tests added / changed
- `notifications.test.ts` › transferWaiting / returnConfirmed; extensionDecided
- `handoffs.test.ts` › startTransfer writes one notification insert after the audit; a refused start writes none
- `notifications.db.test.ts` › the four "device events:" tests listed in plan.md

### Checks (actual output summary)
- format:check: pass ("All matched files use the correct format.")
- typecheck: pass; check:layers: "1308 files, no violations"
- test: "Test Files 507 passed | 1 skipped (508); Tests 5009 passed | 7 skipped"
- build: pass
- test:db: run against a throwaway local Postgres 16 cluster (started from /usr/lib/postgresql/16, port 54330, removed afterwards): "Test Files 31 passed (31); Tests 501 passed (501)"

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Notify on take-back / owner of a Manager+ transfer: no spec event (plan A1, A4).
- Payload with device label / expiry: copy exists without it (plan, rejected Rec. 2).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see `git diff --shortstat` of the commit.
