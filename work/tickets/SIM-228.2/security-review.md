# Security review — SIM-228.2

## Attempt 1

## Security review: SIM-228.2, attempt 1

**Verdict: no 🔴 and no 🟠 findings.** From the security side this can pass, if the checks in loop.config are green. I could only read files: I had no Bash, so I ran no tests and checked no diff against main. Everything below comes from reading the code.

Files reviewed:
- /home/user/simap/src/app/api/me/presence/room/route.ts
- /home/user/simap/src/server/presence/presence.ts (`applyProviderCheckIn` :344-480, `moveRoom` :487-574)
- /home/user/simap/src/server/lottery/near.ts
- /home/user/simap/src/lib/presence/rules.ts (:58-90)
- /home/user/simap/src/lib/validate/presence.ts

For context I also read: /home/user/simap/src/server/presence/spawn.ts, end.ts, sql.ts, /home/user/simap/src/server/http/with-auth.ts, /home/user/simap/src/server/rooms/disable.ts and rooms.ts (lock comments), and /home/user/simap/src/server/layout/layout.ts (`readLayoutRows`).

### What was checked, and the result

**R6 org scoping:**
- Every new query goes through `orgQuery` with `org_id = $1`:
  - the rooms lock (presence.ts:512-514)
  - the `presence` update (:544-546)
  - the seat-anywhere `exists` query (:405)
  - the fallback lobby (:424-425)
  - `lowestSeat` (:154)
  - `loadActive` / `PRESENCE_FROM`, whose joins also match on `org_id`
- `lobbySpawn` and `readLayoutRows` filter by `org_id` too.
- An `id = any($2)` from another org returns no row, so `to` is undefined and the result is 404 `not_found` with nothing written. The id from `active0` is always this org's own.
- The provider's org scope comes from the caller (pull.ts → `apply(db, scope, …)`), and this ticket does not change that. The fallback lobby can only come from that org.

**Authorization (D86):**
- A super-admin gets 422 `not_allowed` at presence.ts:499, before any query in the domain transaction.
- `withAuth` writes its `access.super_admin` audit row first (with-auth.ts:101-112). That is the same for every write route, and it is not a domain write.
- The member always comes from `lockOwnMember(scope, ctx.sub)`. The request body cannot name a member. The updated row id comes from that member's own `loadActive`.

**Lock order and deadlock:**
- `moveRoom` takes, in order: own member `for no key update`, then the rooms `for share` in one statement ordered by id, then the target seat `for share`, then the `presence` row.
- These paths can run at the same time:
  - **Room disable, delete, lobby unmark:** room `for update`, then seats, then `endPresenceForRoom`.
  - **Seat release, reassign:** room share, then seat `for update`, then `endPresenceForSeat`.
  - **Member deactivation:** member `for update` first.
- None of them waits on a lock that `moveRoom` takes earlier in its order, so there is no cycle.
- If an end commits first, the `checked_out_at is null` guard on the update is re-checked, and the move returns 409 with no write.
- If the move commits first, `endPresenceForSeat`'s `p.seat_id = X` condition no longer matches, so the lobby check-in correctly stays open.
- In the provider path, the fallback lobby is locked `for share` after the named room, not in id order. Share locks never conflict with each other, and no room writer holds one room `for update` while waiting on another. That is safe.

**Explicit room_id with seat_id:**
- Both columns are set on every write: presence.ts:544 (move), and `writeCheckIn` :189 and :199 (provider).

**R7:**
- The route never returns 401/403 itself.
- All refusals are 404, 409 or 422, and every one is thrown before the update except the 409 when the guarded update finds no row (:548). That one rolls back.
- `same` returns 200 with no write, no audit and no signal. So an `apiFetch` re-send after a successful move is idempotent.
- `withTx` does not retry, so the `moved` flag used for clearing the position after commit cannot go stale.

**Input validation:**
- `validateMoveRoom` accepts exactly one key, `roomId`, as a canonical UUID. It refuses non-objects, arrays, null and extra keys.
- `readJson` enforces the content type and a length cap.
- Every 400 happens before `getPool` and before the service is called.

**PII:**
- The `presence.move_room` audit meta holds only room codes and seat codes: `{from, to, fromSeat, toSeat}`. The actor is the caller's sub.
- The provider audit meta is unchanged: codes, source, provider id.
- No new logging. `near.ts` stays read-only and never logs a tile.

**Kiosk reach (near.ts:56-63):**
- The spawn fallback applies only to a seatless active row, which `activeWhere` allows only in a lobby. It reuses the layout it already read.
- If the room is not visible to the caller's tier, `v` is null and the result is `too_far`. It fails closed.

### Findings

🟢 **presence.ts:544-546 (note).** The update matches on `id` and `checked_out_at is null`, but not on `member_id`. It is safe today, because the id comes from the member-scoped `loadActive` under the member lock. Optional extra safety: add `and member_id = $5` to the update.

🟢 **presence.ts:500 (note).** `lockOwnMember(..., requireActive = false, ...)`, whereas a seat check-in uses `true`. This is not exploitable:
- `withAuth`'s member gate refuses a deactivated member (with-auth.ts:94).
- Deactivation takes the member row `for update`, so it runs one at a time with the move, and it ends presence in the same transaction.

  No change is needed. It is only recorded as a difference.

🟢 **presence.ts:154-155, `lowestSeat` (note, correctness rather than security).** It uses `order by seq limit 1 for share`. If a seat writer reassigns the lowest seat while the move waits on it, Postgres can return 0 rows even when the member still holds another seat. The move then answers with a spurious 422 `no_seat_in_room`. That is rare and fails closed, and SIM-228 already had the same pattern. Not for this ticket.

### Follow-ups (out of scope)
- None needed for security. The plan's open item, confirming an index on `seats(org_id, occupant_id)` for the seat-anywhere query, is a performance question for impl-log, not security.
