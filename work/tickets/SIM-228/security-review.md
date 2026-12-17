# Security review — SIM-228

## Attempt 1

## Security review: SIM-228, slice 1 (attempt 1)

**Verdict: PASS. No 🔴 or 🟠 findings.** This was read-only: I had no shell, so I did not run the checks. I read the code and traced it by hand.

### What I checked

**Room PATCH `lobby` flag: Admin only, D86 grant counted as Admin, Manager refused (R6)**
- At `/home/user/simap/src/app/api/rooms/[id]/route.ts:16`, `atLeast(ctx.tier, "admin")` refuses a Manager with 422 `not_allowed`. This happens before any read or write.
- The tier comes from `withAuth` (`/home/user/simap/src/server/http/with-auth.ts:77-89`, built from `org_roles` or the D86 grant). Nothing in the request body affects it.
- The validator (`/home/user/simap/src/lib/validate/room.ts:95-97`) accepts only a strict boolean.

**R6 org scoping of the new queries**
- Every new statement goes through `orgQuery` with `org_id = $1`:
  - `/home/user/simap/src/server/rooms/rooms.ts:156,184,206`
  - `/home/user/simap/src/server/presence/presence.ts:185-198,224`
  - `/home/user/simap/src/server/seats/seats.ts:253`
  - `/home/user/simap/src/server/layout/save.ts:74`
  - `readLayoutRows`, called from `/home/user/simap/src/server/presence/spawn.ts:21`
- A lobby check-in reads the room with `org_id = $1 and id = $2 for share` (`presence.ts:224-228`). A room in another org returns 404 before anything is written.
- `writeCheckIn` always writes an explicit `room_id`: on insert at `presence.ts:195-198` and on reopen at `:185-188`, where `room_id` and `seat_id` are set together. This closes SIM-226 security 🟢 #2.
- `presence_room_fkey` covers `(org_id, room_id)` (`/home/user/simap/db/migrations/20261217120000_lobby_expand.sql:49-50`). So even a wrong `room_id` could not point into another org.
- The trigger in that migration (`:36`) does not overwrite the explicit `room_id` on a reopen from a seat row to a lobby row, or the other way round, because `room_id` changes in the same update.
- `spawn.ts` passes tier `"admin"`. That only skips `disabled_at is null` (`/home/user/simap/src/server/rooms/visibility.ts:12`), and the caller has already refused disabled rooms at `presence.ts:233`. Only whether the result is null is used, so nothing from the layout reaches the caller.

**D86 super-admin and callers with no member row**
- At `presence.ts:214-232`, a super-admin gets `memberId = null` with no member lookup. Any caller without a member row gets 422 `not_allowed` on a lobby, and 422 `no_linked_member` on a seat room. Both happen inside the transaction, before any write.
- The route passes `ctx.access` (`/home/user/simap/src/app/api/me/presence/route.ts:33`), and that value comes from the verified token.

**Lobby marking racing seat writes (room lock)**
- Marking takes the room `for update` (`rooms.ts:156`), then checks `exists(seats …)` (`:181-187`).
- `addSeats` takes the same room `for update` and then refuses (`seats.ts:374-375`). Layout save does the same (`save.ts:74-79`). So a mark and a seat creation run one after the other, and whichever commits second sees the other's result.
- Room import (`/home/user/simap/src/server/rooms/import.ts:105-116`) and create-from-plan only make new rooms, which default to `lobby = false`. No code path changes `seats.room_id`.
- An unmark takes the room `for update`, then ends that room's presence rows (`rooms.ts:189`), then updates the flag, all in one transaction. A check-in holds the room `for share`, so the two run one after the other. After a wait under READ COMMITTED, the check-in's `for share` read sees the committed `lobby = false` and falls to the seat path, which gives 422 `no_seat_in_room`.
- No new deadlock cycle. Lock orders are: check-in member → room → presence; unmark room → presence; check-out member → presence.

**R7 (no 401/403 after a write) and idempotent re-send**
- No 401/403 in any changed server function. All new refusals are 404, 409 or 422 and are thrown before the first write.
- A re-send finds the active row and gets `same`, then 200 with no write and no layout read (`/home/user/simap/src/lib/presence/rules.ts:31`, `presence.ts:237,244`).

**Secrets and PII in logs and audit**
- None of the changed server files writes logs.
- The audit entries are:
  - `room.lobby` with `{from, to}` (`rooms.ts:250-257`)
  - `presence.check_in` with `{room code, seat: null, reopened}`
  - `presence.system_check_out` with `{reason, memberId uuid, seat}` (`/home/user/simap/src/server/presence/end.ts:49-55`)
- None of them includes an email or a name.

### Findings (all 🟢 notes; nothing to change in this ticket)
1. 🟢 `presence.ts:214-228`: a super-admin, or a caller with no member row, now gets 404 for an unknown room id where it used to get `no_linked_member`. Only rooms in the token's own org are visible, so nothing leaks between orgs. This is acceptable; I note it only because it changes behaviour.
2. 🟢 A refused super-admin PUT still leaves an `access.super_admin` audit row, which `withAuth` writes before the handler runs (`with-auth.ts:101-110`). This is existing behaviour and allowed by R7, since the refusal is a 422, not a 403.
3. 🟢 `save.ts:79`: layout save never creates seats, and a room that has seats cannot be marked as a lobby. So this guard can only fire if some future code path adds seats to a lobby. Keep it.

### Follow-ups (out of scope)
- SIM-228.2: when move-room and the provider's lobby fallback are added, they must keep the same lock order (member → rooms `for share` ordered by id → presence) and also write an explicit `room_id`.
