# Security review — SIM-020.1

## Attempt 1

**Verdict: no blockers (no 🔴) and nothing should-fix (no 🟡) on R2, R3, R6, R7, idempotency or cross-org/non-Admin access. Three 🟢 notes, none blocking.**

This is a read-only, static review. I did not run any checks; I relied on the impl-log's check results.

### Findings

🟢 **R2, migration is forward-only and expand-only.** `/home/user/simap/db/migrations/20261202120000_member_removal.sql:3`
- It only adds a nullable `timestamptz` column, with no default, index or constraint, so the previous image keeps working.
- It sorts after `20261201150000_room_disable.sql`, and no applied migration was edited.

🟢 **R7, auth codes come only from the wrapper.**
- Both routes use `withAuth(..., { tier: "admin" })`: `/home/user/simap/src/app/api/members/[id]/removal/route.ts:9-19` and `/home/user/simap/src/app/api/members/[id]/removed/route.ts:9-19`. The 403 is returned at `/home/user/simap/src/server/http/with-auth.ts:81`, before the handler runs.
- Inside the handlers, the only status codes are 404 (bad id, unknown id or other org), 503 (no DB pool) and service refusals (404 `not_found`, 409 `cannot_deactivate_self`, 409 `member_not_empty`, 409 `removal_not_requested`). None is 401 or 403.
- No Identity error code string appears in either route. The Identity call is made only from the browser (`/home/user/simap/src/ui/auth/identityClient.ts:297-308`).
- The new Identity codes are allow-listed only for this call (`/home/user/simap/src/lib/identity/errors.ts:34`, `extra` param at :64-72). Login, forgot and invite still map `origin_not_allowed` to `unknown`.

🟢 **R6, org scoping holds, and a non-Admin or another org cannot trigger or mark a removal.**
- Every query in `requestMemberRemoval`, `markMemberRemoved` and the shared `deactivateLocked` goes through `orgQuery` with `org_id = $1`, scoped by `ctx.scope` from the verified token (`/home/user/simap/src/server/members/manage.ts:382-587`; `lockMember` at :249-263).
- An id from another org finds no row in `lockMember`, which aborts with 404 before any write. The tier comes only from the wrapper's grant; neither route reads a role from the request.
- Self-removal is refused at manage.ts:415-417 before any update, and the whole call is one transaction (`inTx`), so a refusal leaves nothing written.
- `/removed` needs a marker that only `/removal` sets, and `/removal` refuses self, so an Admin cannot mark themselves removed.
- A User or Manager gets 403 from the wrapper on both routes.

🟢 **Idempotency holds.**
- `/removal`: the row stays locked from `lockMember ... for update`. The marker and the `member.removal_requested` audit are written only when `removal_requested_at` is null (manage.ts:536-550). A second call is a no-op deactivation that returns the same `sub`.
- `/removed`: the `coalesce(left_org_at, now())` update plus audit run only while the marker is set (:568-581). A repeat call after success returns the member with no write. Without a request it returns 409 `removal_not_requested`, which is a domain code, not an auth code.
- Reactivation clears the marker (:605).
- The browser flow treats Identity's 404 `member_not_found` as done in exactly one place (`/home/user/simap/src/lib/members/removal-flow.ts:44`). The dialog guards against double submit with a busy ref (`/home/user/simap/src/ui/members/RemoveMemberDialog.tsx:50,69,74,94`).

🟢 **R3, no secrets.** No new env vars, keys or logging in the files I read.
- The Identity call uses the Identity sign-in cookie (`credentials: "include"`) with the caller's `account_id`. `accountId`, `orgId` and `userId` are all checked as UUIDs before any fetch (identityClient.ts:298-300).
- No server error text is put into the UI copy.

### Notes (💭, optional / follow-up)

💭 **A refused removal still takes effect in simap.** `/removal` releases seats, returns devices and deactivates the member before Identity checks its own permission. This is the plan's chosen order.
- So an Admin whose Identity role lacks `simap:org:remove-member`, a D86 super-admin, or a removal blocked by `last_org_owner` or `member_outranks_caller` still deactivates the member in simap. The member is left "Removal pending" and needs Reactivate.
- That is no more power than an Admin already has through Deactivate (Manager+), so it is not an escalation. It may be worth a UI note or hiding Remove for super-admin sessions. Follow-up only.

💭 **The server does not refuse `/removal` for a member who has already left.** If `left_org_at` is already set, the server does not refuse; it runs the release and deactivation, then sets the marker. The UI hides the button for those rows, and Identity's 404 then ends in done, so the result is consistent. A 409 there would be stricter. Follow-up.

💭 **The `/removed` step takes the browser's word for it.** The server cannot check that Identity really removed the person. The step is Admin-only and only sets `left_org_at`, which plays no part in auth (`with-auth` uses `members.status`). The next sync clears `left_org_at` if Identity still lists the person (`/home/user/simap/src/server/identity/sync.ts:194`). No security impact.

### Follow-ups (out of scope)
- Audit labels for `member.removal_requested` and `member.removed` (plan A5).
- The A2 race (re-invited member shows "pending" again) is already recorded.
