# SIM-093.3: Notifications for device handoffs and Manager+ pending work

| Field | Value |
|---|---|
| State | PLANNING |
| Priority | P2 |
| Size | M |
| Areas | api, security |
| Gate | none |
| Depends on | SIM-093 |
| Needs Ming | M-112 (done), M-132 (done) |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | claude@2026-12-03T04:34:08Z |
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
- [ ] A new seat request, return or extension creates one notification per Manager and Admin of the org (D126),
      never for the actor.
- [ ] All rows are org-scoped and respect the 30-day retention.

## Technical notes
- OQ-93 answered (D126): "device return waiting" goes to every Manager and Admin.
- Fan-out size per org is small (Manager+ count); still batch the insert.

## Test plan
- Unit: recipient selection per event and role.
- DB: `pnpm test:db` for the same-transaction writes.

## Notes / answers from Ming
- 2026-12-03 Ming (M-132, OQ-93): "cả admin và manager" (D126).
- 2026-12-03 Ming (M-112, idea round SIM-093–099): events include devices (transfer/return/extension) and Manager+ pending work.

## Handoff
- 2026-12-03 — claude — BACKLOG; M-112 answered, ticket rewritten from the decision; runnable when dependencies are merged.
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-112.
