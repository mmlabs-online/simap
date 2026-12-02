# SIM-020.1: Remove a member from the org (Admin) with the D34 release

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | api, security, ui |
| Gate | plan-approval |
| Depends on | SIM-020 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-11-30 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/216 |

## Goal
Slice 2 of SIM-020: an Admin removes a person from the org from simap. Their seats and devices are released (D34),
Identity drops their simap org roles, and they lose org access at token expiry.

## Scope reference
spec MEM-01; D34, D16 (b). Parent SIM-020 acceptance criterion 2 and its `plan.md` → `## Split proposal`. Upstream
contract: `docs/requests/org-admin-api-org-members.md` → "Answer from org-admin-api (2026-11-30)" → "Remove from org
(USR-30)".

## Scope
- Order: the existing deactivation-impact confirm dialog → a new Admin route that releases and deactivates
  (`deactivateMember(..., release: true)`) and records `removal_requested_at` (expand migration), returning the
  member's `sub`.
- Then the browser call `POST {identity}/api/v1/auth/orgs/{org_id}/members/{sub}/remove` through `identityClient`
  (cookie mode, `X-MM-App: simap`, body `{account_id}`). 204, or 404 `member_not_found`, counts as done.
- Then `POST /api/members/[id]/removed` (Admin, idempotent) sets `left_org_at` and writes an audit entry.
- English copy for the Identity refusals (`org_remove_member_forbidden`, `org_access_denied`,
  `self_removal_forbidden`, `member_outranks_caller`, `org_member_remove_unavailable`, `origin_not_allowed`,
  `last_org_owner`, `rate_limited`, `session_invalid`).
- A "removal pending" state with Retry.
- A CSP test that `connect-src` contains the Identity origin (no `src/proxy.ts` edit expected).

## Out of scope
- Changing roles from simap. A scheduled sync. Blocking assignment to members who left (follow-up).

## Acceptance criteria
- [ ] Removing a member releases their seats and devices, then removes them from the org in Identity. They lose org
  access at token expiry (up to 12 h).
- [ ] Every failure leaves a safe, retryable state. A release that fails sends nothing to Identity. An Identity
  failure leaves the member deactivated, marked "removal pending" and retryable. 404 `member_not_found` counts as done.
- [ ] Identity refusals show English messages. No simap route returns an upstream 401/403 code (R7).
- [ ] Only Admins can remove a member. Self-removal is refused before any write.
- [ ] Unit tests cover the step logic and the error mapping. DB tests cover the removal and removed routes and their
  idempotency.

## Technical notes
- Not testable against production from localhost: `http://localhost:3000` can be registered only on a local
  org-admin-api.

## Test plan
- Unit: step state machine, error-code mapping.
- DB: removal and removed routes, idempotency, org scope.
- Manual: remove a test member against a local Identity.

## Notes / answers from Ming
Plan approved (2026-12-02, Ming: "duyệt plan SIM-020.1 theo mặc định"): assumptions A1–A6 as written; one slice (A6).
- 2026-11-30: split from SIM-020 (plan approved by Ming with the split).


## Handoff

### 2026-12-01 — claude — BLOCKED
- Agent calls: 3, tokens ~234k total (api-platform-engineer×1 43k, frontend-developer×1 51k, planner×1 140k; agents' default models)
- Done: consult (api, frontend), plan.md Status READY.
- In progress / next: Ming approves the plan (M-106; High tier: migration `20261201130000_member_removal.sql`), adds a dated "Plan approved" line under *Notes / answers from Ming*, then `/run SIM-020.1` implements it.
- Gotchas: plan is ~450-520 production lines (A6) with a fallback split (A: server, client, pure flow; B: UI). Real Identity call only testable against a local org-admin-api (Ming verification after merge).

### 2026-12-02 — claude — DONE
- Agent calls: 3, tokens ~246k total (implementer×1 112k, reviewer×1 88k incl. resume after a rate-limit stop, security-ai-generated-code-auditor×1 47k incl. resume)
- Done: Ming approved the plan; attempt 1 implemented (migration renamed after SIM-087's); review PASS with DB checks on a throwaway Postgres 16; security review no 🔴/🟡. PR https://github.com/mmlabs-online/simap/pull/216.
- In progress / next: Ming verifies removal against the real Identity after merge; follow-ups listed in the PR.
- Gotchas: 2 chat.db.test.ts failures already on main (reviewer reproduced on unmodified origin/main) — will show in CI.
