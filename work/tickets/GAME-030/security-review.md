# GAME-030 security review (security-ai-generated-code-auditor)

## Attempt 1 — 2026-12-07

The auditor had no Bash in this run, so it could not run `git diff origin/main...HEAD`. It read the files that the plan and impl-log list as changed: both routes, the service, the in-memory store, the validator, the rate decider, the hub change and the `withAuth` context. It did not re-run the checks; the impl-log reports them green.

### Findings

No blocking (🔴) issues.

🟡 **src/server/positions/positions.ts:195-216**: a slow read can bring back an old position. This is an integrity issue, not a security hole.

`listRoomPositions` takes a snapshot of `live` entries, then awaits `gridFor` (the heavy layout read the first time after a layout save), then calls `deps.store.set(bumped)` on each old entry. If the member writes during that await, the newer state is lost:
- a reset or walk-to-own-seat is undone (the entry comes back);
- a newer move in the same room is overwritten with the old position;
- a newer position in another room of the org is deleted, because `set()` removes the member's other-room entry (`src/server/realtime/positions.ts:72-73`).

It is not a cross-org or cross-member write: the entry belongs to the same member, the key is org-scoped, and it is re-checked against the new grid. The effect is cosmetic and clears itself on the next write.

Fix: inside the synchronous loop, before `set`, re-read the current entry and skip unless it is the same object:
```ts
const cur = deps.store.get(scope.orgId, roomId, e.memberId);
if (cur !== e) continue; // changed or cleared during the await
```
Add the same guard before `clear` at l.215.

🟢 **R6 (org scoping): OK.**
- All SQL goes through `orgQuery`, which forces `org_id = $1` and puts `scope.orgId` first (`src/server/http/org-scope.ts:21-24`).
- The join in `positions.ts:180` also matches `m.org_id = p.org_id`.
- The member is resolved from the token `sub` inside the org (`positions.ts:86-91`).
- The body cannot carry a member id: unknown keys are refused (`src/lib/validate/position.ts:20`).
- Every store, limiter, grid-cache and hub key starts with the org id.
- Tier and access come from `withAuth` → `accessFromToken(orgRoles, …, superAdminRole)` (`with-auth.ts:77-83`).
- A D86 super-admin gets 409 `not_checked_in` on write, after the room-visibility 404 (`positions.ts:82-84`). Read access for viewers and super-admins matches spec l.1531.

🟢 **R7 (no late 401/403): OK.** The handlers return only 400/404/409/422/429/503, and `PositionRefusal` is typed to 404/409/422 (`positions.ts:17-20`). All 401/403 codes come from the wrapper, before the handler runs.

🟢 **Rate limit: OK.**
- The limiter runs after body validation and before `getPool()` and any DB work (`position/route.ts:23-28`).
- It is keyed `org:sub`.
- A 429 is not recorded; attempts later refused with 409/422 do count, so retries cannot hammer the DB.
- `Retry-After` is set.
- Note: at 5/s the 60-per-10 s cap can never be reached (5/s allows at most 50 in 10 s), so the second limit is dead. That is a spec question, not a risk.

🟢 **Memory bounds: OK.**
- Store entries exist only after a DB-verified active check-in in that room, at most one per member per org (`where` index). They are dropped lazily and by the unref'd 60 s sweep.
- Limiter history holds at most about 50 timestamps per key and is pruned when idle for 10 s.
- The grid cache is capped at 256 (oldest evicted).
- Hub `closed` map: only verified subscribers create entries. It is pruned when it passes 256 entries, but only of entries older than 5 min, so under heavy churn it can grow above 256 for up to 5 min. Each close then scans the whole map (O(n), spread over closes). Acceptable at simap's scale; a follow-up could add a hard cap or a sweep on the 60 s timer.

🟢 **R3 (secrets and PII in logs): OK.**
- There is no `console.*` or logger in any new or changed file. No env names, no secrets.
- The response leaves out `sub` and `updatedAt`.
- GET returns only `memberId, x, y, sit`, and only for members actively checked in to this room (the same data presence already shows).

🟢 **GET has no rate limit** (`positions/route.ts`). It costs one cheap query, a second one only when entries exist, and the heavy layout read at most once per layout version per process (cached). This matches the other authenticated GETs.

🟢 **Super-admin POSTs write one `access.super_admin` audit row per request.** `withAuth` writes it before the handler and its rate limiter (`with-auth.ts:101-112`), even though the result is always 409. This is the wrapper's existing D86 behaviour, not touched by this ticket, but it does make these POSTs an unthrottled way to add audit rows.

### Follow-ups (out of scope)
- Hard cap or timer-based prune for the hub `closed` map.
- Decide whether a per-caller limit on authenticated GETs is wanted across the API.
- Spec OQ-125: the 60-per-10 s limit never applies under the 5/s limit.

Security: PASS

## Attempt 2 — 2026-12-07

The auditor read the changed code in `src/server/positions/positions.ts` and `src/server/realtime/positions.ts`, and checked the `seats`, `seat_sets` and `map_items` columns in `db/migrations`. It had no Bash, so it could not run `git diff` and did not re-run the checks.

🟡 **positions.ts:206: one `clear` of an old snapshot entry is still unguarded.** This is the same race as the attempt-1 🟡, earlier in the function.
- `entries` is read from the store at l.178, then the presence query at l.185-198 awaits.
- The presence-mismatch branch at l.206 then calls `deps.store.clear` on the old entry without re-reading the store.
- If the same member checks in again and POSTs during that await, their fresh, valid entry is deleted.
- Impact: same member, same org key, cosmetic, and it heals on the next write. It is not blocking.
- Fix: apply the same guard as l.222: `else if (deps.store.get(scope.orgId, roomId, e.memberId) === e) deps.store.clear(...)`.

🟢 **The attempt-1 🟡 at l.211-237 is fixed.**
- After the await, each entry is re-read (l.222) and skipped if `cur !== e`.
- The `set` (l.234) or `clear` (l.236) follows in the same synchronous step.
- A newer entry in another room is no longer removed.

🟢 **R6: the new stamp query is org-scoped (positions.ts:47-54).**
- It runs through `orgQuery`, which adds `r.org_id = $1`.
- Its subqueries are scoped `s.org_id = r.org_id and s.room_id = r.id` and `org_id = r.org_id`.
- Nothing is interpolated except the existing `visibleRoomSql(tier)`.
- The stamp is used only in the cache key and is never returned to the client.

🟢 **Grid cache is bounded:** one entry per `org:room`, a new key replaces the old one, and a 256 cap evicts the oldest.

🟢 **Cost is acceptable:** per request, the query is O(seats in the room) plus two org-wide `max(updated_at)`.

🟢 **Hard deletes of `seat_sets` or `map_items` do not change the stamp.** This is an integrity concern only. No production path hard-deletes these rows. Seats are covered by `count` and the md5 of the ids.

🟢 **Nothing new leaks:**
- There is no logging.
- `sub` and `updatedAt` are still not returned.
- R7 is unchanged.

Follow-ups:
- If a production path ever hard-deletes `map_items` or `seat_sets`, add `count(*)` to those stamp subqueries.
- The attempt-1 follow-ups still apply.

Security: PASS (the remaining 🟡 at positions.ts:206 does not block)
