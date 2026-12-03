# SIM-093.3: Notifications for device handoffs and Manager+ pending work

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P2 |
| Size | M |
| Areas | api, security |
| Gate | none |
| Depends on | SIM-093 |
| Needs Ming | M-112 (done), M-132 (done), M-135 (done) |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | claude@2026-12-03T04:45:53Z |
| PR | — |

## Goal
Members also hear about device transfers, returns and extensions, and Manager+ hear about work waiting for them.

## Scope reference
- `docs/spec-v1.md` NTF-01 (D118); §4 Notification; §9 Non-goals (amended).
- D93 (SSE signal), D105 (push stays chat-mentions only), R6, R7, R2.
- DEV-08 to DEV-10 (handoffs), REG-01/02 (requests).

## Scope
- Device events: a transfer to me; my return confirmed by an Admin; my extension approved or declined.
- Manager+ pending work: a new seat request; a device return or extension waiting for a decision — one notification
  per Manager and Admin of the org, returns included (D126).
- Written in the same transaction as the domain change; no notification for the actor's own action.

## Out of scope
- New UI beyond the kinds' text and links in the existing list.

## Acceptance criteria
- [ ] Each device event creates one notification for the affected member.
- [ ] ~~A new seat request, return or extension creates one notification per Manager and Admin of the org (D126),
      never for the actor.~~ Moved to SIM-093.6 (D127, Ming 2026-12-03).
- [ ] All rows are org-scoped and respect the 30-day retention.

## Technical notes
- OQ-93 answered (D126): "device return waiting" goes to every Manager and Admin.
- Fan-out size per org is small (Manager+ count); still batch the insert.

## Test plan
- Unit: recipient selection per event and role.
- DB: `pnpm test:db` for the same-transaction writes.

## Notes / answers from Ming
- 2026-12-03 Ming (M-135): "A, tách SIM-093.6" — D127 (members.tier snapshot, recipients only). This ticket is slice 1:
  member device notifications (AC1, AC3); the Manager+ fan-out (AC2) is SIM-093.6.
- 2026-12-03 Ming (M-132, OQ-93): "cả admin và manager" (D126).
- 2026-12-03 Ming (M-112, idea round SIM-093–099): events include devices (transfer/return/extension) and Manager+ pending work.

## Handoff
### 2026-12-03 — claude — BLOCKED
- Agent calls: 2 (api-platform-engineer×1 76k, planner×1; default models)
- Done: consult (api); plan.md BLOCKED with Q1 (Manager+ recipient source: A tier snapshot on members / B Identity at write time / C defer D126) and Q2 (split: member device notifications here, tier snapshot + Manager+ fan-out as SIM-093.6).
- In progress / next: Ming answers M-135; re-plan.
- Gotchas: Identity's members read does return `org_roles` (USR-29) but simap's parser drops it; storing a tier conflicts with spec §2 Member and R6 wording, so option A needs a decision entry.
- 2026-12-03 — claude — BACKLOG; M-112 answered, ticket rewritten from the decision; runnable when dependencies are merged.
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-112.
