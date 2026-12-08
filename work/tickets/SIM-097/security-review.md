# Security review — SIM-097

## Attempt 1
Agent: security-ai-generated-code-auditor (commit 21435aca). **Verdict: no blockers**: no 🔴 or 🟡 findings. Read-only; checks not run by this agent.

Checked:
- **Every write path is guarded.**
  - Only the deactivate and reactivate routes call `deactivateMember` / `reactivateMember`: `deactivate/route.ts:22-24`, `reactivate/route.ts:16-18`.
  - `requestMemberRemoval` (`manage.ts:560`) is Admin-only (`removal/route.ts:19`).
  - PATCH has no `status` field, and sync writes only `left_org_at` / `tier`.
- **Role source (R6/D127).**
  - The target's role comes from the live Identity `org_roles` → `tierFromOrgRoles`. The guard SQL selects only `sub` (`admin-guard.ts:46-51`), and a test asserts the SQL has no `tier`.
  - The actor's tier is `ctx.tier` from the verified token.
  - `isAdmin` is read only by the UI (`MembersView.tsx:247`).
- **R7.** The guard runs before the domain function, and its refusals are 404, 409 or 502. 401/403 come only from `withAuth`. A throw becomes a 500 before any write.
- **Fails closed.**
  - Credential unset or bad config → 409.
  - Read failure → 502.
  - Missing `org_roles` → refuse.
  - A partial page fails the whole read.
- **Org scoping.** `orgQuery` scopes the target lookup by org. The Identity read uses `scope.orgId`, validated as a UUID.
- **Secrets.** Nothing is logged or sent to the client, and no new env names were added.
- **Super-admin (D86).** These tokens are Admin in the token's org only, and super-admins have no member row, so they cannot be targets.

Findings:
- 🟢 **1. A target missing from the Identity list is allowed** (`src/lib/members/admin-guard.ts:17`). This only happens after a complete, successful read, so the person has left the org. Accepted in the plan. Optional stricter rule: refuse when `left_org_at` is null but the sub is missing upstream.
- 🟢 **2. Check-then-write race** (the guard runs outside the transaction). A promotion during the up-to-60 s Identity read is still let through. Accepted in the plan (Assumption 4).
- 💭 **3. Load on the shared Identity credential.** Each Manager deactivate or reactivate does a full paged Identity read with the sync credential, so repeated clicks could use up the rate limit. Follow-up: a per-org cooldown or a single-member lookup.
- 💭 **4. Any User can see `isAdmin`** (`GET /api/members` is user tier). This is a small exposure and a new use of the `tier` snapshot beyond D127's wording. Follow-up or Ming's call: return it only to Manager+, or record it in decisions/spec.
- 💭 **5. Route tests do not cover 502, unset credential or 404.** Those cases are covered only in the guard's own tests. Optional: a route-level 502 case.

Follow-ups:
- Rate-limit or cooldown for Manager-triggered Identity reads.
- Ming decides whether Users may see `isAdmin`, and how D127 is worded.
- Flag in the PR: in an org without the members credential, Managers cannot deactivate or reactivate anyone.
