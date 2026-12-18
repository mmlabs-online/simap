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
