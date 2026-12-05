## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| `src/server/devices/devices.ts` | `assignDevice` writes one `deviceImportAssigned(memberId, deviceId, 1)` via `writeNotifications`, last in the transaction after `writeAudit`; doc comment updated |
| `src/lib/notifications/build.ts` | Doc comment only: count 1 also used for manual assign (D129) |
| `src/server/devices/devices.db.test.ts` | Three DB cases (R5) |

### Tests added / changed
- `devices.db.test.ts` › assign by another actor writes exactly one device_import_assigned notification {count:1} ...
- `devices.db.test.ts` › self-assign ... writes the device.assign audit row and no notification
- `devices.db.test.ts` › refused assigns write no notification: owned device, inactive member, user tier, pending handoff, unknown device (also other-org member)

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck, check:layers: exit 0
- test: Test Files 533 passed | 1 skipped; Tests 5344 passed | 7 skipped
- test:db (throwaway local Postgres 16 in /var/tmp, removed afterwards): Test Files 35 passed; Tests 569 passed
- build: exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Kind name `device_import_assigned` now also covers manual assigns; rename needs a migration (see plan).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +4 / -1 production lines, about +60 test lines.
