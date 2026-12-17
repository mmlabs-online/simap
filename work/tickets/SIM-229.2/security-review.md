# Security review — SIM-229.2 (security-ai-generated-code-auditor)

## Attempt 1

**Verdict: no blockers and nothing to fix. I found no security issues in the SIM-229.2 changes.**

Limits: I could only read files and search them. I did not have Bash, so I did not run `git diff` or any of the checks. The check results below come from `impl-log.md`, and I reviewed the files it lists.

### Findings

🟢 **R6 org scoping of the new `in_lobbies` count is correct** (`/home/user/simap/src/server/dashboard/dashboard.ts:41-45`)
- The subquery filters on `p.org_id = $1`.
- It uses `PRESENCE_FROM` (`/home/user/simap/src/server/presence/sql.ts:8-10`), which joins `rooms` and `seats` on `org_id` too. The new `members` join also matches on `m.org_id = p.org_id`.
- `$1` is always `scope.orgId`, the verified token's org: `orgQuery` puts it first and refuses SQL that has no `org_id = $1` (`/home/user/simap/src/server/http/org-scope.ts:21-24`).
- `$2` is the work date the server computes, so no client input reaches this SQL.
- The query is read-only (repeatable-read, read-only transaction, line 80).
- There is a cross-org test: DB2 at `/home/user/simap/src/server/dashboard/dashboard.db.test.ts:238-245`.

🟢 **The count does not leak per-member data** (`/home/user/simap/src/server/dashboard/dashboard.ts:88`, `/home/user/simap/src/app/api/dashboard/route.ts:9-18`)
- It adds one whole number to `totals`: `count(distinct member_id)`, which only counts active members. No member IDs or names are returned.
- The route needs `{ tier: "user" }`. Users in the org can already see lobby presence through `GET /api/rooms/[id]/presence`, so the total reveals nothing new.
- The `Cache-Control: no-store` header is still set.
- Admin-only data stays behind `includeHolders` (Manager and up), which this change does not touch.

🟢 **The count is not in the CSV export.** Searching `/home/user/simap/src/server/export/**` for "lobb" (case-insensitive) finds nothing.

🟢 **The dev demo page only works in development** (`/home/user/simap/src/app/dev/lobby-entry/page.tsx:4-10`)
- It checks `process.env.NODE_ENV === "development"` and imports the demo only inside that branch. Otherwise it calls `notFound()`. This is the same pattern as the other `src/app/dev/*` pages.
- The demo runs on fixtures and makes no API calls; the room dialog gets a refusing API (`REFUSING_ROOMS_API`).
- The only email is `demo@example.invalid` (`/home/user/simap/src/app/dev/lobby-entry/LobbyEntryDemo.tsx:151`).
- Searching `src/app/dev/lobby-entry/` for key, secret, token, password and URLs finds no secrets (R3).

🟢 **The move-room client call is safe** (`/home/user/simap/src/ui/checkin/presence-api.ts:72-73`)
- It calls the existing route `src/app/api/me/presence/room/route.ts` through the shared `call`/`apiFetch` path and sends only `{ roomId }`. No credentials are inlined.

🟢 **The Lobby switch is Admin-only on the server as well as in the UI**
- The UI shows it only when `canMarkLobby={canManage}`, and `canManage` means Admin or higher (`/home/user/simap/src/ui/rooms/RoomsPage.tsx:43,126` and `/home/user/simap/src/ui/rooms/RoomFormDialog.tsx:144`).
- The server enforces it too, so hiding the switch is not the only protection. `PATCH /api/rooms/[id]` returns `422 not_allowed` to anyone below Admin before any write (`/home/user/simap/src/app/api/rooms/[id]/route.ts:16`).
- `room-form.ts:75` sends `lobby` only when its value changed.

🟢 **R7 holds.** No route handler changed in this attempt, and the dashboard route returns no 401/403 of its own; only the auth wrapper does.

🟢 Note on the cross-org test (no change needed): DB2 (`dashboard.db.test.ts:238-245`) only checks that org A's count is 0. It does not also check that org B's own count is 1. DB1 covers the positive count separately, so this is optional hardening and not a gap.

### Follow-ups (out of scope)
- None for security.
