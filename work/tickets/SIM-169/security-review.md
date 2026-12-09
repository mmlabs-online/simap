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

## Attempt 1 — slice B

**Verdict (security): no blockers.** I found 0 🔴, 0 🟡 and 2 💭. This was a read-only code read; I ran no commands. All files are in /home/user/simap-wt169.

**Slice A follow-ups are both fixed:**
- 💭1 is fixed. `mayManageMission` now requires `tier === "admin"`, or `tier === "manager"` with the caller as creator (`src/lib/points/missions.ts:83-89`). It has a test for a user-tier creator (`src/lib/points/missions.test.ts:22`).
- 💭2 is fixed. `claimMission` now selects `status` and refuses `member_not_assignable` unless the member is active (`src/server/points/missions.ts:447-455`). It has a test at `missions-api.db.test.ts:275`.

### Findings

💭 **A super-admin's own claim is not caught by the `own_claim` guard.** `src/server/points/missions.ts:552,605`
- **Risk:** for `access === "super_admin"`, `myMemberId` returns null without a query (`src/server/notifications/read.ts:30`). So `k.member_id === me` is never true.
- This only matters if the same sub still has an active `members` row with a pending claim in that org. That can happen if it claimed earlier as a member and Identity now gives it the super-admin path with empty `org_roles`, but the member row has not yet been marked as left.
- In that case it could approve its own claim: a self-grant, which breaks PTS-03.
- `grantPoints` guards this by sub (`grants.ts:132`, `member.sub === ctx.sub`), so decide is weaker than grant here.
- The window is narrow: a left or removal-pending claimant is already skipped as `member_not_assignable`.
- **Fix:** add `mb.sub` to the claim select at `:564`. Skip `own_claim` when `k.member_id === me || k.sub === ctx.sub`, and do not return the sub. Add one db test: a super-admin whose sub owns an active member row with a pending claim gets `own_claim`.

💭 **The per-grant cap is not checked again at approval.** `src/server/points/missions.ts:617`
- **Risk:** a Manager-created mission can carry an Admin-level reward when an Admin edits it, because the cap is the editor's tier (Assumption 5). The cap can also go stale when an Admin lowers `managerGrantCap`.
- The creator-Manager then mints that reward per claim, above their own per-grant cap. The monthly budget still bounds the total.
- This matches the plan (`plan.md:324`, "per-grant cap is not checked at decide (spec: create and edit only)"), so it is a spec decision, not a bug. I am noting it so Ming knows it is intended.

### Checked and clean

- **No double-minting:**
  - Claim rows are locked `for update of k` in id order (`:564-567`).
  - The update is conditional on `status = 'pending'` (`:625-626`), and 0 rows gives `not_pending` with no ledger write.
  - The ledger row uses `ref` = claim id and the DB unique key `points_ledger_org_member_source_ref_key (org_id, member_id, source, ref)` (`db/migrations/20261209120000_points_ledger.sql:26`). `on conflict do nothing` is followed by `findLedgerRowByKey`.
  - A replay of an already-approved claim reads the stored row and writes nothing (`:590-598`).
  - Ids are deduped in the validator (`src/lib/validate/missions.ts:173`).
  - The test is at `missions-api.db.test.ts:351`.
- **Budget:**
  - `lockGrantor` is taken first (`:537`). It is the same key (`'simap.points_grant:' || org || ':' || sub`) that `grantPoints` uses (`grants.ts:114`).
  - `usedInMonth` runs after the lock as its own statement, so it sees a fresh READ COMMITTED snapshot. It counts `source in ('grant','mission')` by `actor`, and approvals write `actor: ctx.sub` (`:641`).
  - `remaining` is reduced inside the loop (`:648`), so one bulk call cannot overspend.
  - Admin has no budget (`remaining = null`).
  - The race test is at `:433`.
- **Lock order:**
  - Decide takes the advisory lock, then the mission `for share`, then the claims in id order.
  - Edit and close take the mission `for update`, and claim takes the member, then the mission `for update`. Withdraw locks only the claim.
  - I found no lock cycle.
- **Authorization:**
  - The route is tier `manager` (`route.ts:37`). The service maps the tier from the token only (`route.ts:30`).
  - `mayManageMission` allows the creator-Manager or any Admin. A demoted creator gets 403 from the wrapper, and the helper alone returns false.
  - A non-creator Manager gets 409 `not_allowed` before any write (`:553`).
  - `own_claim` is checked on approve, with the super-admin gap above.
  - A claimant who is deactivated, left or removal-pending is skipped on approve (`:609-616`; test at `:505`).
- **R6:**
  - Every query goes through `orgQuery` with `org_id = $1`.
  - The claim select is scoped by `org_id` and `mission_id`, and its join to members pairs `org_id`. Claim ids from another mission or org come back as `not_found` (test at `:522`).
  - The update binds `org_id`, and the composite FKs make cross-org rows impossible.
  - Another org's mission id gives 404.
- **R7:**
  - The route returns only 404, 400, 422 and 503 before the pool, and service refusals are 409, 404 and `points_off`, all before the first write.
  - Inside the loop, skips are report entries, not HTTP errors. After a write the result is only 200, or a throw that rolls the transaction back.
  - The route has no 401/403 of its own.
- **Input bounds:**
  - The body is limited to 16 KB by `readJson`.
  - The allowed keys are `decision`, `claimIds` and `note`. Every id must be a canonical UUID.
  - The list holds 1-100 ids, counted before the dedupe (422 `invalid_request`).
  - The note goes through `pointsReason`: NFC, trimmed, 1-200 code points, no control characters, and an empty note becomes null. The DB check `mission_claims_note_check` backs this up.
- **Audit:**
  - `mission.claim_decide` meta holds `missionId`, `memberId`, `decision`, plus `amount` and `ledgerEntryId` on approve. These are ids and a number only: no note, no title, no sub.
  - The actor is `ctx.sub` in the actor column, the same as other points audits.
  - The response carries claim and ledger ids only.

### Follow-ups (out of scope)
- None new. The SIM-170 UI follow-up from slice A (render links safely) still stands.

## Attempt 2

I re-checked the rework read-only. Slice B 💭1 (own_claim missed a super-admin's own claim) is fixed. There are no 🔴 or 🟡 findings. I did not run the checks or the DB tests; I only read the code.

**The fix:**
- The claim select now joins `members` on both `org_id` and `id` and returns `mb.sub` (/home/user/simap-wt169/src/server/points/missions.ts:565-568).
- An approve is now skipped as `own_claim` when the claim is the decider's own member row, or when the claimant's `sub` equals `ctx.sub` (missions.ts:606).
- The `sub !== null` check stops two null subs from counting as a match.
- So a super-admin can no longer approve a claim made by a member row with their own identity, even though `myMemberId` gives them a different member id.

**The sub never leaves the server:**
- The decision report only contains `{id, ledgerEntryId, replay}` or `{id, code}` per claim (missions.ts:588-666).
- The audit `meta` only contains `missionId`, `memberId`, `decision`, `amount` and `ledgerEntryId` (missions.ts:656-664).
- The ledger `actor` and the audit `actorSub` are the decider's own `ctx.sub`, as before.
- The claimant's `k.sub` is only used in the comparison at :606.

**R6 still holds:** the query goes through `orgQuery`, filters on `k.org_id = $1`, and joins `members` on `org_id` too (missions.ts:565-567). The sub is only compared to the token's sub, never used to grant a role.

**R7 still holds:** `own_claim` is a skip inside the 200 report and is checked before the update, ledger insert and audit write (missions.ts:606-609 vs 623-665). No 401/403 is returned after a side effect; the "not allowed" refusal stays a 409 (test :481-485).

**Test:** "super-admin whose sub owns a member row cannot approve that member's own claim" (/home/user/simap-wt169/src/server/points/missions-api.db.test.ts:511-525) uses the claimant's sub with `access: "super_admin"`. It asserts the `own_claim` skip and that no ledger row is written.

💭 (note, missions-api.db.test.ts:516-523) The new test only covers approve. A reject of that same claim still goes through, because the guard is approve-only, and nothing asserts that. This matches how own claims were already handled before the rework, so it is not a regression; a reject assertion could be added if that behaviour is intended.

Follow-ups: none.
