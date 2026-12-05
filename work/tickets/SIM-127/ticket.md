# SIM-127: Notify the member on a manual device assign (DEV-07)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | api |
| Gate | none |
| Depends on | SIM-126.1 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/267 |

## Goal
A member learns in the app when an Admin or Manager assigns them a device from the org inventory, as they already do
for devices from an import.

## Scope reference
- `docs/spec-v1.md` DEV-07 (notification bullet), NTF-01 Devices bullet; D129 (answers OQ-95), D118.

## Scope
- The DEV-07 assign path writes one NTF-01 notification for the receiving member in the same transaction, linking to
  My devices.

## Out of scope
- Import notifications (SIM-126); notifications for expiry edits; email or push.

## Acceptance criteria
- [ ] Assigning a device from the org inventory to another member creates exactly one notification for that member in
  the same transaction as the assign.
- [ ] Self-assign (the actor is the receiving member) creates no notification.
- [ ] A refused assign (owned device, inactive member, other org) creates no notification.
- [ ] Reuses the notification kind added by SIM-126 if it fits; no new migration unless the plan shows one is needed
  (that would make the gate `plan-approval`).

## Technical notes
- Files: `src/server/devices/devices.ts` (assign), `src/server/notifications/write.ts`, `src/lib/notifications/types.ts`.

## Test plan
- Unit: notification payload; DB: assign writes one notification, self-assign and refused assign write none.

## Notes / answers from Ming
- 2026-12-03 claude: renumbered from the SIM-124/125 range (those IDs were taken on `main` by another session); commits before the rename say SIM-124.
- 2026-12-03 Ming: OQ-95 "có" — notify on manual assign too, as a separate ticket (D129).

## Handoff
- 2026-12-03 — claude — BACKLOG; created from D129.

### 2026-12-03 — claude — DONE
- Agent calls: 4 (planner×1 sonnet 47k, implementer×1 33k, reviewer×1 37k, security-ai-generated-code-auditor×1 36k; fast lane, no consult)
- Done: manual DEV-07 assign writes one `device_import_assigned` notification (count 1) in the same transaction; DB tests; review PASS attempt 1; security 0 🔴/0 🟡; PR opened.
- In progress / next: Ming merges PR 267; then SIM-128 (bulk device actions).
- Gotchas: kind name now covers manual assigns (rename would need a migration); two 🟢 test-hardening follow-ups.

