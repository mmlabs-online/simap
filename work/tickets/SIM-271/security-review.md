## Attempt 1

# Security review: SIM-271, attempt 1

**Result: no 🔴 blockers and no authorization bypass found. One 🟡 (merge order with SIM-269) and five 💭.**

This was a code read only: no git, and I ran no checks. The test results are the ones in impl-log.md. I did not open `scripts/schema-check.mjs`, `views.tsx`, `dev-flow.ts`, the spec, the decision row or the screenshots.

## Findings

### 🟡 1. The migration version blocks the approved SIM-269 migration if this ticket ships first
- **Where:** `/home/user/simap/db/migrations/20261223160000_org_settings_maintenance.sql`; `/home/user/simap/db/migrator.js:74-75`
- **Evidence:** the migrator throws `migration <v> is older than the newest applied one` when a pending version is lower than the newest applied one. SIM-269's approved plan (`work/tickets/SIM-269/plan.md:53,81`) uses `20261223150000`, and that file is not in this tree. The ticket and impl-log avoid the name collision but do not mention the ordering.
- **Risk:** this affects availability, not access. Once `…160000` is applied, a later release containing `…150000` fails at `migrate`.
- **Fix:** no code change here. Either merge and release SIM-269 first, or give its migration a version above `20261223160000` before it merges. Record this in the PR notes and the SIM-269 handoff.

### 💭 2. The gate reads "no result row" as active
- **Where:** `/home/user/simap/src/server/members/gate.ts:25-26`
- **Evidence:** `rows[0]?.…` returns `"active"` if `rows` is empty. The scalar-subquery SQL always returns one row, so this cannot happen today. A later edit to a `from … where` form would silently skip both the deny list and the switch.
- **Optional fix:** `const row = rows[0]; if (!row) throw new Error("member_gate_no_row");`, which gives the existing 503.

### 💭 3. The wrapper refuses known-bad gate values instead of allowing known-good ones
- **Where:** `/home/user/simap/src/server/http/with-auth.ts:100-102`
- **Evidence:** any value other than `"deactivated"` or `"maintenance"` passes. TypeScript prevents that today, but a fourth state added to `MemberGate` would be allowed by default with no compile error.
- **Optional fix:** after line 101, add `if (member !== "active" && member !== "maintenance") return apiError(503, "unavailable");`.

### 💭 4. A stalled re-check suppresses later ones
- **Where:** `/home/user/simap/src/lib/identity/maintenance-recheck.ts:13-20`; `/home/user/simap/src/ui/auth/AuthGate.tsx:417-427`
- **Evidence:** `running` clears only when `recheck()` settles, and `apiFetch` (`src/lib/api/fetch.ts:58-62`) adds no timeout. If `/api/me` hangs, later refusals are ignored, including those from an org the user has since switched to. The old page then stays on screen until the request settles.
- **Impact:** display only. The server still refuses every call.
- **Optional fix:** pass a timeout signal to the re-check's `/api/me` call.

### 💭 5. The Identity gate wiring has no component test
- **Where:** `/home/user/simap/src/ui/auth/AuthGate.tsx:298-302, 417-427, 740-757`
- **Evidence:** the impl-log says this too. By reading, the logic is right:
  - The handler acts only in the `ready` view.
  - The re-check takes a new epoch, so a late answer from an older epoch is dropped.
  - "Switch organization" opens the picker rather than `enterOrg`.
- **Suggestion:** test "Try again" and the org switch with a real token after merge. The plan's post-merge list covers the org switch but not "Try again" (AC 6).

### 💭 6. Accepted limits, confirmed in code
- Open event streams continue until token expiry, 60 minutes at most. They send only `{kind}`, `ready` and pings (`/home/user/simap/src/server/realtime/stream.ts:111-135`).
- Requests that already passed the gate finish.
- Push texts can still show org content (A3, approved by Ming).
- Rolling the image back reopens an org that is in maintenance. Keep this in the PR notes.

## What I checked and found correct

**Wrapper (`with-auth.ts`)**
- The order is verify, `org_required`, no simap role, gate, `member_deactivated`, `org_maintenance`, route tier, super-admin audit, handler. Every 401/403 comes before the access audit and the handler (R7).
- A gate error answers 503 and the handler is not called.
- The exemption uses `tier` from `accessFromToken`, meaning token claims only. The D86 grant yields `admin`, so it passes. `members.tier` is not read (R6, D127).
- `ctx` is built after the gate and frozen. The gate, `ctx` and the audit share one frozen scope object, and tests assert this.
- The reorder does not widen access: the route tier check still runs before the audit and handler. Its cost is one gate query for calls that used to stop at `forbidden`.

**Coverage of routes**
- `routes-guarded.test.ts` requires the `withAuth` marker on every `route.ts` method except `healthz` and `readyz`.
- The music `controlRoute` and `playlistRoute` factories also wrap with `withAuth`.

**Gate SQL (`gate.ts`)**
- Both subqueries filter on `org_id = $1` from the verified scope and are parameterized.
- `gate.db.test.ts` covers member row by settings row, present and missing, plus two orgs. A missing settings row means off, so it cannot lock an org out.

**Switch API (`route.ts`, `setMaintenance`, `validate/maintenance.ts`)**
- GET and PUT are both `tier: "admin"`. The org and actor come from `ctx`, and the body must be exactly `{enabled: boolean}`.
- An Admin can switch it off while it is on.
- The row lock, update and audit row are in one transaction. Setting the same value writes nothing. `setOrgSettings` does not touch the column.

**Migration**
- One `not null default false` column with a 5 s `lock_timeout`, so it is expand-only. The previous image never names the column.

**Client**
- `useCrossOrgTotal.ts:29` builds its own `apiFetch` without `onMaintenance`, so another org's refusal cannot move the current org (D161).
- The client gate is presentation only; enforcement is on the server.
- I found no secrets, tokens or personal data added to logs or responses in the files I read.

## Follow-ups (out of scope)
- `/home/user/simap/src/server/members/members.ts:13-17` and `/home/user/simap/src/server/members/look.ts:16-22` define 403 refusals in domain code, while R7 reserves these codes for the wrapper. Neither file is in this ticket's change list. I did not trace whether they can follow a write.

## Attempt 2

# Security re-check: SIM-271, attempt 2 (merged with SIM-269)

**Result: no 🔴, no 🟡 and no new findings. The attempt 1 🟡 is resolved; the five 💭 are unchanged.** This was a code read only: no git, and I ran no checks.

## Changes to the attempt 1 findings
- **🟡 1 (migration order with SIM-269): resolved in the tree.** `db/migrations/20261223150000_points_event_hold.sql` is now present and sorts before `db/migrations/20261223160000_org_settings_maintenance.sql:1`. A database with neither migration applies them in order.
  - **Leftover, local databases only:** one that applied the attempt 1 version of `…160000` will now fail `pnpm migrate`. The header comment changed (D242 to D243), so the checksum differs (`db/migrator.js:66-67`), and `…150000` would be older than the newest applied one (`db/migrator.js:74-75`). Recreate that database.
- **💭 2 to 6: unchanged, still optional.** The lines for 2 and 3 are the same: `src/server/members/gate.ts:25-26` and `src/server/http/with-auth.ts:100-102`. I did not re-read the client files or `stream.ts` behind 4 to 6.

## Re-checked on the merged tree
- **`with-auth.ts`, `gate.ts`, `setMaintenance` and the maintenance route:** the logic matches attempt 1. The check order, 503 on a gate error, token-only tier and frozen `ctx` are all intact.
- **Migration:** the SQL statements are the same; only the decision number in the header changed.
- **SIM-269 routes:** it added two route files with three methods, and all go through `withAuth` with `tier: "admin"`:
  - `src/app/api/admin/points/event-hold/route.ts:12` (GET) and `:21` (POST)
  - `src/app/api/admin/points/event-hold/return/route.ts:12` (POST)
  - Org and actor come from `ctx`, so Managers and Users are refused during maintenance before any side effect.
- **All API routes:** every `route.ts` uses `withAuth` directly or through the music `controlRoute` / `playlistRoute` factories, except the `healthz` and `readyz` probes.
- **Merge leftovers:** no conflict markers under `src`, `db`, `docs`, `scripts` or `work`. The D242 and D243 references in code, migrations and the spec point to the right tickets.

All paths are under `/home/user/simap/`.
