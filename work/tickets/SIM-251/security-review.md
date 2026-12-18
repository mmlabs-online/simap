# Security review — SIM-251

## Attempt 1

## Security review: SIM-251 (cookie boards)

**Result: no blockers and nothing to fix before merge.**

**Caveat on how this was done.** I had no shell in this session, so I could not run `git diff origin/main...HEAD` or any checks. I found the changed files from `work/tickets/SIM-251/plan.md` and the paths you named, then read them directly. I did not verify R5 (green checks).

### Findings
None at 🔴 or 🟡.

### 🟢 Notes (verified OK)
- **R6, org scoping, in `/home/user/simap/src/server/points/ranking.ts`:**
  - All three board queries (lines 22–47) go through `orgQuery`, so `$1` is the token org.
  - Each ledger scan filters `org_id = $1`, and the member join pins `m.org_id = $1`.
  - The earners self-join for reversals uses `o.org_id = $1 and o.id = l.reverses` (line 33), so a reversal can't pick up another org's row.
  - The own-rank lookup is `members where org_id = $1 and sub = $2`, with the sub from the verified token (line 63).
  - No query reads or sums points data across orgs.
- **R6 / D127, `members.tier` never authorizes:**
  - `tier` is only used to hide rows: `m.tier is distinct from 'admin'` (line 18) and the null own row at line 67.
  - Authorization stays with `withAuth({ tier: "user" })` (`/home/user/simap/src/app/api/points/ranking/route.ts:22`).
  - The super-admin case comes from `ctx.access` in the token, not from request input.
- **SQL injection:**
  - `NOT_EARNED_SQL` and `SPEND_SQL` (`/home/user/simap/src/server/points/balance.ts:7,10`) are built only from constant source lists.
  - The week bounds and months are bound parameters computed on the server from `now`.
  - `board` is checked against an allowlist (`/home/user/simap/src/lib/validate/points.ts:288-293`) and only chooses which constant SQL runs.
- **PTS-10:**
  - Each item in the response has only `rank, displayName, character, points, isMe`, and `own` has only `{ rank, points }`. No member id, email or timestamp goes out.
  - The member id is used internally as the avatar seed (`derivedCharacter`), but only the resulting look is returned, not the id.
  - The client reader in `/home/user/simap/src/ui/points/points-member-api.ts:141-150` checks that the `board` in the response matches the one it asked for.
- **R7:**
  - The route only reads.
  - Its error order is 400 `invalid_request` → 503 → 409 `points_off`, all before any side effect.
  - 401/403 come only from `withAuth`.
  - The points-off check runs before any ledger read (`ranking.ts:84`).
  - Responses are sent with `Cache-Control: no-store`.
- **R1:**
  - Nothing in `src/ui/points/Ranking*`, `points-member-api.ts`, `src/lib/points/{ranking,week}.ts` or `src/app/dev/ranking/*` imports `@/server` or `server-only`.
  - `RankingDemo.tsx` imports only lib and ui.
- **R3:** no new environment variables or secrets.
  - `/home/user/simap/src/app/dev/ranking/page.tsx:10` returns `notFound()` unless `NODE_ENV === "development"`, and loads the demo only behind that check.
  - The demo uses made-up fixture data, not real records.

### Follow-ups (out of scope)
None.

## Attempt 2

## Security re-review: SIM-251, attempt 2

**No findings.** Nothing blocking, nothing to fix.

What I checked in `/home/user/simap/src/server/points/ranking.ts`:

- **R6, every ledger read is scoped to the org:**
  - The main ledger read (`points_ledger l`) filters on `l.org_id = $1` (line 35).
  - The self-join on `reverses` (line 34) also filters on `o.org_id = $1`. A reversal that points to a row in another org therefore matches nothing, so `o.source` is null and the row is left out. No other org's data can be read through the join.
  - `orgQuery` (`/home/user/simap/src/server/http/org-scope.ts:15-25`) always puts the token's `scope.orgId` in as `$1`, and it refuses any SQL that has no `org_id = $1`. The other values come after it as `$2` to `$5` (from, to, first month, last month), which lines up with the call at line 92.
  - `MEMBER_FILTER` joins `members` on `m.org_id = $1` (line 16).
  - Nothing reads or adds up ledger rows across orgs.
- **`members.tier` never authorizes:** It is used only to leave Admins out of the ranking (lines 18 and 68). It controls no access or write, as D187/D127 require.
- **PTS-10 (no id, email or timestamp in the DTO):** The DTO is built at lines 107-117 and holds only rank, displayName, character, points and isMe. The member id is used inside the function as the seed for `characterOfStored`, but it is not part of the output. `created_at` is only used inside the SQL. `weekStart` is a date for the week as a whole, not a row timestamp, and it was already there in attempt 1.
- **SQL injection:** All values are bound parameters. The only things pasted into the SQL text are the constants `SELECT`, `MEMBER_FILTER`, `SPEND_SQL` and the `clampInt` expression, and none of them contain request data. `board` only picks one of three constant queries.
- **R7:** This code only reads. The function writes nothing and returns no late 401/403.

Logic note, not a security issue: a `reversal` row is counted only when the row it reverses is a `kudos` row. With the left join, a reversal whose target is missing or in another org is left out, so no extra points can come through that path.

**Follow-ups:** None.
