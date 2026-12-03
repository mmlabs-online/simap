# Security review — SIM-093.6

## Attempt 1

# Security review: SIM-093.6 (members.tier snapshot, Manager+ work notifications)

**Verdict: no blockers (🔴) and nothing that should be fixed before merge (🟡).** Every focus area holds. There are four notes (💭) on hardening and diagnostics.

Scope: I read every file in the brief plus `src/lib/auth/tier.ts`, `src/lib/notifications/build.ts`, `src/server/notifications/write.ts` and the authorization reads in `src/server/http/with-auth.ts`. I grepped all non-test code under `src/**` for reads of `tier`, and for `select *`, `m.*` and `row_to_json` that could leak the column. I did not run the checks (no Bash). All "green" results come from `impl-log.md`.

## Findings

### 🟢 members.tier is never read for authorization (R6, D127)
- **Where it appears:** a non-test grep of `src/**` finds `members.tier` in SQL only in three places:
  - `/home/user/simap/src/server/members/members.ts:49` (stamp write)
  - `/home/user/simap/src/server/identity/sync.ts:123,151-161,194-203` (sync select, insert, update)
  - `/home/user/simap/src/server/notifications/recipients.ts:15-18` (recipient select)
- **Authorization reads use the token only:** every check in `src/app/api/**`, `src/server/http/with-auth.ts:81` and `src/lib/devices/*` reads `ctx.tier` or `granted.tier`.
- **No leak to clients:** there is no `select *`, `m.*` or `row_to_json` over `members`. `COLS`, `Row` and `toDto` are unchanged, so `tier` never reaches a DTO.
- **Write path:** the only value ever written comes from `tierFromOrgRoles` (an exact-key map that uses `Object.hasOwn`, so `__proto__`-style keys do nothing; `/home/user/simap/src/lib/auth/tier.ts:17-24`) or from `ctx.tier`. The CHECK constraint holds.

### 🟢 Stamp on GET /api/me (`/home/user/simap/src/app/api/me/route.ts:27-36`)
- **D86 super-admin never stamps:** the super-admin branch returns at `:27`, before the stamp.
- **Refusals never stamp:** they return at `:29`, before the stamp.
- **PATCH never stamps.**
- **R7 holds:** all 401/403 come from `withAuth` or `getOrCreateMember` before the stamp. The stamp sits inside try/catch, and the code after it can only return 200 with the same body.
- **R3 holds:** the log line is `{event:"member_tier_stamp_failed"}` only, with no sub, email or error text.
- **Scope:** `stampTier` (`/home/user/simap/src/server/members/members.ts:40-52`) runs through `orgQuery` with `org_id = $1` (the token org) and `sub = $2` (the token sub). A member can only stamp their own row in their own org, with their own verified tier. `is distinct from` makes repeat calls write nothing.

### 🟢 Sync parsing of org_roles cannot escalate or block the sync
- **Cannot block the sync:** an absent or malformed `org_roles` (not an array, or any non-string entry) gives `undefined` and never rejects the page (`/home/user/simap/src/lib/validate/org-members.ts:45-48`). In the diff, `undefined` means "leave as is" (`/home/user/simap/src/lib/members/sync-diff.ts:54-57`).
- **Disabled accounts:** a disabled upstream user's tier is cleared, which lowers recipient reach and never raises it.
- **Cannot escalate:** even a hostile upstream could only change who receives notifications, never what anyone is allowed to do.
- **Org scoping:** the tier update in `/home/user/simap/src/server/identity/sync.ts:194-203` is org-scoped (`m.org_id = $1`), runs inside the existing locked transaction, and is guarded by `is distinct from`.
- **No user-reachable failure:** the `$5::text[]` insert can only carry values from the check-valid set, so no user can trigger a check violation that aborts the sync.

### 🟢 The recipient query is org-scoped and excludes the right members (`/home/user/simap/src/server/notifications/recipients.ts:15-18`)
- `org_id = $1` comes from `orgQuery`.
- Only `tier in ('manager','admin')` members are selected.
- Deactivated, left and removal-pending members are excluded by `status = 'active'`, `left_org_at is null` and `removal_requested_at is null`.
- The query takes no lock.
- `writeNotifications` drops the actor and joins `members` again on the scope org, so even a wrong id from another org cannot get a row (`/home/user/simap/src/server/notifications/write.ts:33-34`).

### 🟢 No notification payload leak
- **Payloads:** `workSeatRequest` carries `{seat, room}` codes only, with no requester identity. The device kinds carry `{}` (`/home/user/simap/src/lib/notifications/build.ts:100-140`).
- **pg_notify:** stays ids and kind only (D93).
- **Placement:** the fan-out runs only on the success path, after `writeAudit`, inside the domain transaction:
  - `/home/user/simap/src/server/requests/requests.ts:150-166`, only inside `if (id)`, so a duplicate request adds nothing
  - `/home/user/simap/src/server/devices/handoffs.ts:267-272` and `:331-336`, after the refusal checks

### 🟢 Migration (`/home/user/simap/db/migrations/20261203180000_members_tier.sql`)
It is expand-only: a nullable column with no default, plus a named check. The previous image's inserts still work. There is no security surface.

### 💭 The source-scan guard is a heuristic (`/home/user/simap/src/server/members/tier-usage.test.ts:25-29`)
- **Coverage gaps:** it matches `members` and `tier` only inside the same string literal. It would miss SQL built across several literals, or a read that names the table in one literal and `tier` in another. It also does not stop a future authorization read inside the three allowed files; for example, adding `tier` to `COLS` in `members.ts` would pass.
- **Path:** `walk("src")` depends on the working directory, so it fails loudly rather than silently if run from elsewhere.
- **Suggested follow-up (not a blocker):** keep the CLAUDE.md R6 sentence as the main control, and add an assertion that `COLS` and the `toDto` keys in `members.ts` never contain `tier`.

### 💭 The stamp can block GET /api/me during a sync (`/home/user/simap/src/app/api/me/route.ts:32`)
The `update` waits on the sync transaction's `for update` lock on every org member row. That is bounded by the sync transaction (the Identity read happens outside it), so it cannot deadlock or produce a 401/403. It is only added latency. If there is no pool `statement_timeout`, consider adding one in a follow-up so a stuck sync cannot hang `/api/me`.

### 💭 The failure log has nothing to diagnose with (`/home/user/simap/src/app/api/me/route.ts:34`)
It is PII-free, but it also gives no clue why the stamp failed. Logging only the Postgres SQLSTATE (`err.code`) would stay R3-safe and make failures diagnosable. This is optional.

### 💭 A demoted Manager can keep getting notifications for a while (accepted D7 lag)
A demoted Manager whose old token is still valid can re-stamp `manager` on `/api/me` after a sync cleared it. They keep receiving work rows (seat and room codes, device id) until the token expires. Their token still grants Manager during that window anyway, and every linked target is checked against the token on load, so nothing beyond the D127 / plan A4 lag is exposed.

## Follow-ups (out of scope)
- Harden the tier-usage guard: assert `tier` is never in `COLS` or the DTO.
- Add a `statement_timeout` for API pool statements, if there isn't one already.
- Log the SQLSTATE in `member_tier_stamp_failed`.
