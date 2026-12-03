## SIM-093: architecture consult (read-only)

The six seat-change paths call no common helper, so the hook can't sit in one place in the seat code. The fix is one shared write helper, called explicitly once per path. The existing D93 stream is per room and can't reach a member, so this ticket should add a member signal on its own Postgres channel and leave the `/api/me/events` stream for the bell ticket to decide (see Recommendations 4 and Open question 1).

### Findings

**F1. Where each path does its writes today:**

| Path | Function | Who gets notified | Notes |
|---|---|---|---|
| Approve request | `approveRequest`, `src/server/requests/requests.ts:169` | the requester | Calls `writeOccupant(..., "seat.assign", {requestId})`. It also auto-rejects competing pending requests for the same seat (lines 228-234, `returning id` only, no `subject_id`). |
| Reject request | `rejectRequest`, `requests.ts:255` | the requester | Neither `lockRequest` nor the update returns `subject_id` today. |
| Assign / replace / unassign | `setOccupant`, `src/server/seats/seats.ts:443` | the new occupant and/or the previous one | Goes through `writeOccupant`. |
| Release own seat | `releaseSeat`, `seats.ts:503` | nobody | `decideRelease` only allows the occupant (REG-03). |
| Room disable | `disableRoom`, `src/server/rooms/disable.ts:78` | released occupants and rejected requesters | Bulk SQL that does not use `writeOccupant`. It has released occupants (`released[].occupant_id`), but its rejected-request update returns `q.id, s.code` only, without `q.subject_id`. |
| Forced room delete | `deleteRoom(force)`, `src/server/rooms/rooms.ts:238` | released occupants and pending requesters | Deletes the seats. `seat_requests` is `on delete cascade` (`db/migrations/20261120150000_init.sql:158`), so pending requests are dropped, not rejected, and nothing is read before the delete. |
| Member deactivation with release | `deactivateLocked`, `src/server/members/manage.ts:382` | only the member being deactivated | Bulk update (lines 437-442). Self-deactivation is refused, so the actor is never the recipient. |

**F2. `writeOccupant` (`seats.ts:317`) is the only step the paths share, and only `setOccupant` and `approveRequest` call it.** On approve, a hook inside `writeOccupant` would add a "seat assigned" row next to "request approved", which breaks AC1 ("one notification"). Disable, forced delete and deactivation bypass it completely.

**F3. The D93 code is built for rooms only.**
- `src/lib/realtime/signal.ts` has a single channel `simap_room_events`, payload `{org, room, kind}`, kinds `presence|chat`.
- `src/server/realtime/hub.ts` keys streams by `org:room`.
- `src/lib/validate/room-signal.ts` (`parseRoomSignal`) needs a room in the payload.
- `src/server/realtime/listener.ts` LISTENs on one channel.
- The only client is `src/ui/checkin/useRoomEvents.ts`, which opens only on the check-in view.

So a room signal cannot reach "member X" anywhere in the shell. Firing it on the affected room would only reach whoever is looking at that room, and they are probably not the recipient. Also, D93 says "Seat assignment ... send no signal", so `setOccupant` and `approveRequest` call no `notifyRoom` today.

**F4. Patterns to reuse:**
- `writeAudit` (`src/server/audit/write.ts`): an insert-select that passes the `orgQuery` guard. A notifications helper can copy it.
- Chat retention (`src/server/chat/chat.ts:172-180`): bounded delete with `limit N ... for update skip locked` and an injected `now`. This is what "deleted on write (bounded)" in NTF-01 means.
- `notifyRoom` (`src/server/realtime/notify.ts`): `pg_notify` inside the transaction, sent on commit, dropped on rollback.

**F5. Members are never deleted** (no `delete from members` anywhere), so a `(org_id, member_id) references members` FK is safe. Under §4 the entity ref must stay a plain value with no FK.

### Recommendations

1. **Add one new server module, `src/server/notifications/`** (R1: server layer, `import "server-only"`; kinds, payload builders and DTOs pure in `src/lib/notifications/`, validators in `src/lib/validate/`).
   - **Write side:** `writeNotifications(c, scope, actorSub, events[])`, called inside the caller's transaction (SYS-02, AC1/AC2). In order, it should:
     - insert all rows with one `unnest` insert-select, leaving out the actor's own rows in SQL (`join members m ... where m.sub <> $actorSub`). This covers "no notification for the actor's own action" and also works for a portal Admin with no member row;
     - run the 30-day retention delete per distinct recipient, bounded like chat (AC4);
     - send one `pg_notify` per distinct recipient (item 4).
   - **Read side:** list newest-first with `(created_at, id)` keyset pagination, unread count, mark one / mark all read. Every query is scoped by the token org and the caller's own member id (R6). Another member's id answers 404, and mark-read is idempotent (`apiFetch` re-sends).
   - Each path calls it once with a list built by pure builders (`requestDecided`, `seatAssigned`, `seatReleased`, each with a reason such as `room_disabled`, `room_deleted` or `member_deactivated`). There is no duplicated SQL, and each path decides its own semantics.
2. **Keep the hook out of `writeOccupant`; call it from the callers.**
   - `setOccupant` notifies the new occupant (assign) and/or the previous occupant (unassign or replace).
   - `approveRequest` sends "request approved" to the subject, which avoids the duplicate in F2, and "request rejected" to the auto-rejected competing requesters. Their update must also return `subject_id`. Is that in scope? See Open question 3.
   - `rejectRequest` must return `subject_id`.
   - `disableRoom` must add `q.subject_id` to its `returning`.
   - `deleteRoom(force)` must read occupants and pending `(request id, subject_id, seat code)` under the existing locks before the delete (see Open question 2).
   - `deactivateLocked` must read the member's occupied seats (id, code) before the bulk release.

   Each change is a small edit to `returning`/`select` plus one call.
3. **Do not use a DB trigger.**
   - A trigger on `seats.occupant_id` / `seat_requests.status` would catch future paths, such as SIM-094 import and layout writes.
   - But it cannot see the actor without a `set local` GUC. It cannot tell "approved" from "assigned". It cannot tell an auto-reject from a manual one. On a forced delete it would see cascaded deletes, not rejections. And it puts logic outside Vitest.
   - The safety net I recommend instead: a `pnpm test:db` case per path from F1 that asserts the count and kind of rows written, including the self-action and no-op cases (writing nothing).
4. **Signal: write it now, defer the stream.**
   - In SIM-093, `writeNotifications` sends `pg_notify('simap_member_events', {org, member, kind:"notification"})`: ids only, sent on commit, dropped on rollback, the same rules as D93 (1). It goes on its own channel and parser, so the room payload contract (`parseRoomSignal`) stays as it is.
   - The listener gets a second `LISTEN` on the same connection (no new connection, no new env), and the hub gets a second key space `org:member:<memberId>`. Both are small changes to existing tested code.
   - The `GET /api/me/events` route needs the 503/cap/exp/60-minute behaviour of D93 (3) and sub-to-member resolution with 404, and the client wiring with polling fallback is shell work. Decide whether these belong to SIM-093.2 (Open question 1). If SIM-093 must "emit the signal", the `pg_notify` plus hub routing (unit-tested) meets the ticket line without shipping an unused route.
   - Rejected: re-using the room stream (it reaches the wrong audience, F3). Polling only: acceptable as a fallback, but it contradicts NTF-01 "New notifications reach an open tab over the D93 signal mechanism".
5. **Migration (R2, High path).** One new forward-only file. All of these are additive, so the previous image is unaffected.
   - Table `notifications`:
     - `id bigint` identity, `org_id`, `member_id` (FK `(org_id, member_id)` to members);
     - `kind text` with a check constraint;
     - `entity_type text`, `entity_id uuid` (plain value, no FK);
     - `payload jsonb` (seat code, room code, reason; no names or secrets, R3);
     - `read_at`, `created_at`.
   - Index `(org_id, member_id, created_at desc, id desc)`.
   - Partial index `(org_id, member_id) where read_at is null` for the unread count.
6. **Retention.** Use a rolling `created_at <= $now - interval '30 days'` with an injected `now`, like chat, both on write (bounded delete) and as a read filter. There are no calendar days, so the test-plan item "UTC vs UTC+7 day boundaries" turns into "rolling 30 × 24 h, independent of the UTC+7 work date". Write that into the plan so the reviewer does not expect day-boundary logic.
7. **Lock order.** Inserting notifications takes no seat or room locks, so it runs last in each transaction, after audit. This adds no deadlock edge to the order documented at `rooms.ts:224-237`. The retention delete touches only the recipient's own rows, with `skip locked`.

### Risks
- **Coverage drift.** Every future seat-changing path must remember to call the helper (D124 already requires the same for per-seat audit). Mitigation: the per-path db tests, plus a one-line note next to the lock-order comment in `rooms.ts`. SIM-094 bulk import will be the first new path.
- **Forced delete.** The cascade removes the requests, so if the requester list is not read before `delete from seats`, it is lost for good. Easy to miss in implementation.
- **Notifying a deactivated member.** They cannot read anything (the gate returns 403 `member_deactivated`). The row only matters if they are reactivated within 30 days. D125 asks for it, so write it, but tests should not expect it to be visible.
- **Connection budget.** If SIM-093.2 adds an app-wide member stream, the check-in view holds 2 SSE connections per tab, across tabs. That counts against the per-process cap of 500 (A8) and the browser's ~6 connections per origin on HTTP/1.1. Mitigations: close the stream on hidden tabs (as D93 (4) already does), or multiplex one stream with an optional `?room=`. Decide this before building SIM-093.2.
- **"Moved".** There is no atomic move endpoint. A move is unassign plus assign (or a replace), which gives two notifications in two transactions. That is acceptable, but say so in the plan.
- **High-path gate.** `db/migrations/**` needs Ming's plan approval. Keep the migration to the table and indexes only.

### Open questions
1. **Stream endpoint.** Does `GET /api/me/events` (per-member SSE) belong to SIM-093 or SIM-093.2? I recommend the signal and hub routing in SIM-093 and the route plus client in SIM-093.2. Alternative: build the route now so SIM-093.2 stays UI-only (size M becomes roughly M+).
2. **Forced room delete.** ROO-01 says pending requests are "dropped" (cascade). Should the requesters get a "request rejected" notification with reason `room_deleted`, even though the request row no longer exists? D125 suggests yes. The entity ref is a plain value, so it works.
3. **Auto-rejected competing requests on approve** (`requests.ts:228`). Are these "seat request decided" for those requesters? I suggest yes ("request rejected", `auto: true`), but neither the ticket nor D125 says so explicitly.
4. **Deactivation.** The member's pending requests are *cancelled*, not rejected. Should they be notified (my suggestion: no, only the seat release that D125 names)? And should we write rows for a member who cannot sign in (my suggestion: yes, per D125)?
5. **Actor resolution.** Is "someone else" decided by comparing `sub`? I suggest yes. A portal Admin or super-admin with no member row then always counts as "someone else".
