# SIM-179.1 security review

## Attempt 1

## Security review: SIM-179.1, attempt 1 (read-only)

**Verdict: no blockers (🔴), no should-fix items (🟡).** The tiers, org scoping (R6), late 401/403 (R7), DTO leaks, logging (R3) and the validator all match the plan. Two notes and two follow-ups are below.

I had no Bash, so I could not run `git diff` or the checks. I worked from the file list in the plan (`/home/user/simap-wt179.1/work/tickets/SIM-179.1/plan.md`) and read each file directly. The orchestrator should confirm that the diff file list matches the plan and that the Checks pass (R5).

### What I checked

**Authorization tiers**
- `src/app/api/announcements/route.ts:29` (POST) and `:41` (GET) use `{ tier: "admin" }`. So does `[id]/withdraw/route.ts:22`.
- `[id]/close/route.ts:19` uses `{ tier: "user" }`.
- `withAuth` (`src/server/http/with-auth.ts:81`) refuses a tier that is too low before the handler runs.
- Deactivated members are stopped by the member gate (`with-auth.ts:94-95`), close included.
- Writes made through the D86 grant are access-audited before the handler runs (`with-auth.ts:101-111`).
- Tests cover this: `announcements-routes.test.ts:94-111` asserts that User and Manager get 403, and that no service or `getPool` call is made.

**Org scoping (R6)**
- The handlers take `scope` and `sub` only from `ctx`. The body and the path never supply an org or a sub.
- Publish uses `{ sub: ctx.sub }` (`route.ts:25`). Withdraw uses the same (`withdraw/route.ts:15`). Close uses `ctx.sub` (`close/route.ts:15`).
- Every service query in `src/server/announcements/announcements.ts` goes through `orgQuery` with `org_id = $1`. That includes the subselects for `is_current` and `closed_count` (lines 36-40), which join on `a.org_id`.
- An id from another org returns 404, and close's CTE refuses it (lines 189-195).
- History has no cross-org sum.

**Late 401/403 (R7)**
- The handlers send no 401 or 403. Every refusal comes before the service call: 400, 422, 404 (non-canonical id), or 503 (no pool).
- The service's own refusals come before any write: 409 `not_allowed`, 404, and 409 `not_current` (`announcements.ts:99-101`, `149`, `156`).
- On `/api/me`, the announcement read runs after the member work, so a refusal never reads it (test at `me/route.test.ts:396-398`).

**Leaks to members**
- `readCurrentAnnouncement` (`announcements.ts:218-238`) selects and returns only `id, title, versionLabel, body, publishedAt, closed`. It returns no `published_by`, no display name and no counts.
- Withdrawn announcements map to `null`.
- A test checks the exact key set (`me/route.test.ts:406`).
- `publishedBy` and `closedCount` appear only in the Admin-tier history, publish and withdraw responses, as the contract says. Closer identities are never returned.

**Logs (R3)**
- `me/route.ts:66` logs exactly `{"event":"announcement_read_failed"}`. It does not log the error or any text.
- The `withAuth` catch (`with-auth.ts:116-117`) logs only `err.code`, so a Postgres error that echoes row values never reaches the logs.
- The new handlers never log the request body.

**Validator** (`src/lib/validate/announcement.ts:21,23`)
- `REFUSED_LINE` and `REFUSED_BODY` refuse `\p{Cf}` except ZWJ and U+E0020-E007F, the same rule as `chat.ts:82`.
- Because the regex has the `u` flag, the lookahead works on astral code points.
- `prepare` normalises line endings to LF, applies NFC and trims before the length and character checks, and limits count code points.
- Key and shape checks are strict: an extra key, a missing key or a non-canonical `requestId` gets 400.
- The query parser refuses a repeated param, and `limit` is bounded to 1-50 (lines 80-99).

**Other**
- Malformed ids return 404 before `getPool` (`withdraw/route.ts:12`, `close/route.ts:12`).
- The four new error codes are in scope for this ticket.

### Findings

🟢 **Note: emoji tag characters are allowed anywhere** (`src/lib/validate/announcement.ts:21` and `:23`, CWE-451 hidden text)
- **Risk:** the exception lets the invisible tag characters U+E0020-E007F appear on their own, not only inside a flag sequence. An Admin could hide invisible ASCII in an announcement that every member's browser renders. If the text is ever copied into an LLM prompt, the hidden text could carry a prompt injection.
- **Severity:** low. Only Admins can publish, and it matches the chat rule the ticket asked to copy.
- **Fix, if wanted later:** allow tag characters only as a run between a base emoji (U+1F3F4) and U+E007F, for chat and announcements together. Filed as Follow-up 1, not for this ticket.

🟢 **Note: some invalid dates in a history cursor return 500** (`src/lib/audit/cursor.ts:24`, existing code, Admin only)
- **Risk:** `Date.parse` in V8 accepts some dates Postgres rejects, such as `2026-02-30T…`. A crafted cursor then fails in Postgres. `withAuth` turns that into 500 `internal` and logs only the error code. The impact is only an Admin getting 500 on their own request.
- **Fix:** in `decodeCursor`, check that `new Date(o.at).toISOString()` gives back the same date and time as the cursor (ignoring the extra microsecond digits); otherwise return `null`. Filed as Follow-up 2.

### Follow-ups (out of scope)
1. Limit tag characters to real flag sequences in both `src/lib/validate/chat.ts:82` and `src/lib/validate/announcement.ts:21,23`.
2. Make `decodeCursor` reject dates that do not exist (`/home/user/simap-wt179.1/src/lib/audit/cursor.ts:24`). This cursor is shared with the audit routes.
3. SIM-180 renders announcement text to members. Its review should confirm the text is rendered as plain React text, with no `dangerouslySetInnerHTML` and no markdown that produces links. Per the plan, it should also treat a missing `announcement` key as "unknown" and must not test it for falsiness.

### Files reviewed
- /home/user/simap-wt179.1/src/app/api/announcements/route.ts
- /home/user/simap-wt179.1/src/app/api/announcements/[id]/withdraw/route.ts
- /home/user/simap-wt179.1/src/app/api/announcements/[id]/close/route.ts
- /home/user/simap-wt179.1/src/app/api/me/route.ts
- /home/user/simap-wt179.1/src/lib/validate/announcement.ts
- /home/user/simap-wt179.1/src/server/announcements/announcements.ts (context, from SIM-179)
- /home/user/simap-wt179.1/src/server/http/with-auth.ts (context)
- /home/user/simap-wt179.1/src/lib/audit/cursor.ts (context)
- Tests skimmed: /home/user/simap-wt179.1/src/app/api/announcements/announcements-routes.test.ts and /home/user/simap-wt179.1/src/app/api/me/route.test.ts
