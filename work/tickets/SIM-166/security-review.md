# Security review — SIM-166

## Attempt 1

Verdict: no 🔴 blockers, no 🟡. R7, R6 and R3 checks pass. (Static review; the auditor had no shell, so the checks come from the reviewer's run.)

### R7 — PATCH 403 → 422
- `src/app/api/rooms/[id]/route.ts:16` `if (!atLeast(ctx.tier, "admin")) return apiError(422, "not_allowed")` is the first handler line, before `route.params` (17), `getPool()` (19), `readJson` (21), validation (23) and `updateRoom` (25): nothing is parsed, written, audited or signalled before the refusal.
- The wrapper (`src/server/http/with-auth.ts:64-112`) only reads before the handler; the super-admin access-audit write (101-111) only runs for `super_admin`, which always has tier admin (`src/lib/auth/tier.ts:53`), so "audit, then refuse" cannot happen.
- A User still gets 403 `forbidden` from the wrapper (`with-auth.ts:81`, `route.ts:29`). 422 is not in `apiFetch`'s re-send set.
- DELETE unchanged (`route.ts:43`, tier admin); `src/app/api/rooms/route.test.ts:72-84` still expects 403 for User and Manager on POST, DELETE and delete-impact. The Manager 422 test (`route.test.ts:60-70`) empties `DATABASE_URL`, which pins the ordering.

### R6
- `src/server/rooms/rooms.ts:136` `lockRoom` scoped `org_id = $1 and id = $2 for update` via `orgQuery`; another org's room returns 404 before any write.
- `rooms.ts:165-170` update scoped via `orgQuery`; column names come from the fixed list plus a literal `music_lounge`, and values are bound.
- `rooms.ts:194-209` both audit rows are in the same transaction.
- `rooms.ts:215` → `src/server/music/playback.ts:236-254` `setLoungeMark(scope.orgId, …)` runs only after commit; the store and mutex keys are `${org}:${room}` (`lounge-store.ts:10`, `playback-store.ts:10,50`).
- Roles come only from `accessFromToken` (`tier.ts:41-57`).

### R3
- No logging added. `src/lib/validate/room.ts:86-89`: `musicLounge` must be a strict boolean; unknown keys are rejected (63-64); an empty patch is rejected (90).

### Notes (🟢)
1. `src/server/rooms/rooms.ts:215` — `await setLoungeMark(...)` is not wrapped in try/catch; a throw (unlikely, memory only) would return 500 for a save that already committed. Optional: wrap it like `syncJukeboxes` (`playback.ts:213-227`) with `console.error(JSON.stringify({ event: "lounge_mark_failed" }))`.
2. `route.ts:16` — a Manager's PATCH does one `memberGate` read before the 422; this is a read, not a side effect.
3. `route.ts:16` — the same 422 whether the Manager edits any field or the flag; leaks nothing.

### Follow-ups
None.

## Attempt 2

Verdict: no findings. Attempt 2 is test-only: `src/server/rooms/rooms.db.test.ts:432` now uses `order by created_at, id`; the query text is fixed, values are bound, and it is still scoped `org_id = $1` (R6). The new `src/ui/rooms/RoomFormDialog.test.tsx` imports only lib/ui/copy (R1), uses an empty API stub and fake data, and holds no secrets (R3). No route or auth wrapper code changed (R7). Attempt 1 conclusions still hold.
