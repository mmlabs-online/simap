# SIM-097: Only Admins can deactivate or reactivate an Admin

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P2 |
| Size | S |
| Areas | api, security |
| Gate | none |
| Depends on | — |
| Needs Ming | M-116 (done) |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | claude@2026-12-08T01:27:22Z |
| PR | — |

## Goal
Close the M-23 risk: a Manager can no longer deactivate (or reactivate) an Admin.

## Scope reference
- `docs/spec-v1.md` MEM-01 (amended by D122); SIM-011 security review (assumption A4); M-23.

## Scope
- Server check on deactivate/reactivate: target tier is Admin → actor must be Admin, else 409/422 `not_allowed`
  before any write (R7).
- UI hides the action for Managers on Admin rows.

## Out of scope
- Last-Admin protection, a recovery runbook (the other M-23 options).

## Acceptance criteria
- [ ] A Manager deactivating or reactivating an Admin gets `not_allowed` and nothing changes.
- [ ] An Admin can still deactivate and reactivate Admins and everyone else.
- [ ] The Members page does not offer the action to Managers on Admin rows.

## Test plan
- Unit: handler for both roles and target tiers.
- Manual: Members page as Manager and as Admin.

## Notes / answers from Ming
- 2026-12-03 Ming (M-116, idea round SIM-093–099): build it, P2 (closes M-23 with the Admin-only option).

## Handoff
- 2026-12-03 — claude — BACKLOG; M-116 answered, ticket rewritten from the decision; runnable when dependencies are merged.
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-116.
