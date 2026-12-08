# Security review — GAME-033

## Attempt 1
Agent: security-ai-generated-code-auditor (read-only; no Bash, read the focus files in full).

Verdict: no blockers (no 🔴). R6 and R7 hold; occupancy is memory-only and decided on the server.

- 🟢 R6 org scoping holds: store and grid-cache keys are `${org}:${room}` / `${org}:${memberId}` from `scope.orgId`; `activeInRoom` (`src/server/positions/positions.ts:90-108`) goes through `orgQuery` with `p.org_id = $1` and an org-scoped `members` join; `memberId` from the token `sub`. No role reads.
- 🟢 R7 holds: `spot_taken` is a 409 domain refusal from the service (`positions.ts:208`), passed through by the route (`route.ts:41`); 401/403 only from `withAuth`; code in `API_ERROR_CODES` (`src/lib/api/error.ts:86`), copy in `src/ui/copy/api.ts:96`; `apiFetch` re-sends only on 401/403.
- 🟢 Sit kind and occupancy are decided on the server (`positions.ts:186-188`); client `sit` only cross-checked (422 on mismatch); `decideSit` (`src/lib/realtime/sit-spots.ts:15-27`) is pure. No migration, audit row or log line; no `console.*` on `spot_taken`.
- 🟢 No new information leak: `spot_taken` reveals only what GET positions already shows; GET shape unchanged.
- 🟡 A refused write still changes the store, without a signal (`positions.ts:191-198`, `208-209`): stale-layout entries of other members are re-keyed or cleared before `decideSit`, so a `spot_taken` write has already changed the store (plan Approach 4 says "a refused write changes nothing"), and those clears skip `signalRoomLocal`. Not exploitable (same lazy layout cleanup as `listRoomPositions`). Fix: signal once when the revalidation cleared anything, or record the side effect as allowed.
- 🟢 (note) Timing gap: `readAt` is the request's `now`, not the time `activeInRoom` ran (`positions.ts:168`, `203`); a member who checks in and sits within milliseconds can lose the spot. Optional: set `readAt = Date.now()` after the `activeInRoom` await.
- 🟢 (note) Arbitration is per process (plan assumption; spec §8).
