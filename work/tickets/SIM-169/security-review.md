# Security review — SIM-169

## Attempt 1 — slice A

**Verdict (security): no blockers.** I found 0 🔴, 0 🟡 and 3 💭. This was a read-only code read; I ran no commands. Files are in /home/user/simap-wt169.

### Findings

💭 **A demoted creator still sees pending claimants' names in the read views.** `src/lib/points/missions.ts:83-88` (`mayManageMission`), used at `src/server/points/missions.ts:84,97,189`.
- **Risk:** `mayManageMission` returns true for any caller whose member id matches `created_by`, whatever their tier. A Manager who created a mission and was later demoted to User still gets these through the tier-`user` routes:
  - GET `/api/missions` and `/api/missions/[id]` return `canManage: true` and `pendingCount`.
  - GET `/api/missions/[id]` also returns `pendingClaims`: claimant member ids and display names.
- Edit, close and manage stay closed to them: the wrapper refuses those with 403 at tier `manager`. Nothing crosses orgs, the data is same-org display names, and the tier comes from the token (D127). So the exposure is small. It is still a privilege the token no longer grants.
- **Fix:** gate on the token tier as well, e.g. `caller.tier === "admin" || (caller.tier === "manager" && caller.memberId !== null && caller.memberId === createdById)`. Add one unit test in `src/lib/points/missions.test.ts` (user-tier creator gives false).
- Decide (slice B) reuses this helper. Its route is tier `manager`, so the gap is only in the read views.

💭 **A member deactivated mid-request could still claim (race window).** `src/server/points/missions.ts:441-449`.
- **Risk:** the deactivation check happens once, in `withAuth`'s `memberGate` (`src/server/http/with-auth.ts:94`), before the transaction starts. The in-transaction member read checks `left_org_at` and `removal_requested_at` but not the member's status. `for key share` does not block a non-key update to that status. A member deactivated between the gate and the insert could therefore still create one pending claim.
- The window is milliseconds, and approve skips such a claimant with `member_not_assignable` (plan Approach 8). No points can leak.
- **Fix (optional):** add `status` to the select and refuse `member_not_assignable` unless it is `active`.

💭 **The link is safe at the API, but the UI must render it safely.** `src/lib/validate/missions.ts:46-58`.
- The validator is correct:
  - It allows only `https://` (case-sensitive, matching the DB check `missions_link_check`), so `javascript:` and `data:` cannot get in.
  - `new URL` must parse it with `protocol === "https:"`.
  - It refuses userinfo (`username`/`password` non-empty) and an empty host.
  - `\s`, `\p{Cc}` and `\p{Cf}` are refused, which covers bidi overrides. The length limit is 2,048.
- **Residual risk:** punycode lookalike hosts (`xn--…`), and URLs like `https://good.com\@evil.com` (the WHATWG parser treats the backslash as a path separator, so the host is good.com; browsers agree). These are display risks, not API risks.
- **Fix:** see the follow-up below.

### Checked and clean

- **R6:**
  - Every query in `src/server/points/missions.ts` and `src/server/points/missions-sql.ts` goes through `orgQuery`, with `org_id = $1` taken from `ctx.scope`.
  - Every join pairs `org_id` (`MISSION_JOIN`, the claim joins, `listPendingClaims`, `countWaitingForCreator`, `CLAIM_SELECT`). The keyset `before` subqueries are org-scoped too.
  - The insert-select trick at `missions.ts:234-236` and `:469-471` still binds `$1` as org_id. The composite FKs in `db/migrations/20261210090000_missions.sql:24,47-49` make cross-org links impossible at the DB level as well.
  - The member id always comes from the verified sub (`myMemberId` / `members where sub = $2`), never from the request.
  - The role comes only from `ctx.tier` (the token). `members.tier` is never read.
  - `src/server/points/missions-api.db.test.ts:312` covers 404 for an org B mission id.
- **R7:**
  - No 401/403 anywhere in `src/app/api/missions/**`, `respond.ts` or the service.
  - The routes return only 400/404/422/503 before the pool or service, and service refusals are 404/409/422.
  - Every refusal in create, edit, close, claim and withdraw comes before the first write. After a write the only results are 200/201, or a throw that rolls the transaction back.
  - Tiers: create, PATCH, close and manage use `tier: "manager"` (the plan's BQ2 default); list, detail, my-claims, claim and withdraw use `user`.
- **Authorization:**
  - Edit and close lock the row, then check `mayManageMission` (creator or Admin), so a non-creator Manager gets 409 `not_allowed`.
  - Manage filters `created_by = me` unless Admin.
  - Claim refuses `own_mission` (`:463`) and refuses a memberless super-admin (`:433`).
  - Withdraw selects only `member_id = me`, so another member's claim cannot be reached.
  - Edits use the editor's tier cap (Assumption 5).
- **Concurrency:**
  - Claim locks the mission `for update` (`:450-456`). After the lock it reads `acceptsClaimsSql` and the existing-claim check as separate statements, so they see fresh READ COMMITTED snapshots and parallel claims on the last slot cannot both win.
  - The unique key `(org_id, mission_id, member_id)` backs this up.
  - Edit and close hold the same row lock, so a `maxClaimants` edit and a claim are serialized.
  - The race test is at `missions-api.db.test.ts:273`.
- **Dynamic SQL in edit** (`missions.ts:335-340`): column names come only from the constant `EDIT_COLUMNS` map, and the values are bound parameters. No injection.
- **Input validation:**
  - Path ids pass `isCanonicalUuid` before the pool, and `before` is a canonical UUID.
  - Keys are allow-listed and types checked; a wrong type gives 400.
  - Title: NFC, 1–100 code points, no Cc/Cf. Description: CRLF becomes LF, ≤ 1,000, only LF and TAB allowed as control characters.
  - Reward is an integer 1–1000; maxClaimants an integer 1–1000 or null.
  - dueDate must be a real date (round-trip check) and ≥ today in UTC+7.
- **Audit and logs:**
  - `mission.create` and `mission.close` carry no meta. `mission.edit` meta is `{ changed: [field names] }`, with no values.
  - No title, description or link appears in audit, and there is no logging in the new code.
  - `actorSub` goes in the audit actor column, as it does for the existing points audit.
- **No subs on the wire:** `createdBy.id`, `PendingClaim.member.id` and `myClaim` are member or claim ids. No Identity sub reaches any response.

### Follow-ups (out of scope)
- **SIM-170 (UI):** render `mission.link` with `rel="noopener noreferrer"` and `target="_blank"`, and show the host next to the link text so lookalike hosts are visible. Never put the link in a non-anchor context such as `window.location` assignment.
- **Slice B (decide):** make sure the `mayManageMission` tier fix above is in place before decide reuses the helper. The route tier `manager` covers it today, but the helper should be correct on its own.
