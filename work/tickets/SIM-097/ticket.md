# SIM-097: Only Admins can deactivate or reactivate an Admin

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | api, security |
| Gate | none |
| Depends on | — |
| Needs Ming | M-116 (done) |
| Attempts | 1 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/348 |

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
### 2026-12-08 — claude — DONE
- Agent calls: 7, about 300k tokens in total:
  - planner×1 (sonnet): 55k
  - implementer×2 (default model): 61k + 20k
  - reviewer×2 (default model; the diff is over 100 lines): 56k + 25k
  - security-ai-generated-code-auditor×2: 62k + 23k
- Done: fast-lane plan, so no consult. Attempt 1 review was REWORK: the members `tier` snapshot was used as a UI hint and the D127 tripwire test missed it. Attempt 2 review is PASS, and the security review has no blockers. PR #348.
- In progress / next: Ming decides the R6/D127 wording for the `isAdmin` UI hint, checks the members credential in hosted env and merges.
- Gotchas:
  - In an org without the members credential, Managers cannot deactivate or reactivate anyone.
  - `tier-usage.test.ts` allows `manage.ts` as a whole file. Narrowing it to the exact expression is a follow-up.
- 2026-12-03 — claude — BACKLOG; M-116 answered, ticket rewritten from the decision; runnable when dependencies are merged.
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-116.
