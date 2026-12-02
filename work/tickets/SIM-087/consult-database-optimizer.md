SIM-087 consult (database-optimizer, read-only). Sources read: ticket, spec ROO-03, `rooms.ts` 150-290 (lock-order comment, deleteRoom), init.sql triggers, `seats/pg-error.ts`, the migrations README, and a grep of every `from/join rooms` in `src/server`. I did not read the writers or run any SQL.

## Findings
- **Lock order.** Writers take member, then room (`for share`), then seats (`for update`, id order), then devices/requests. Chat takes own member, then room share, then an advisory lock. `deleteRoom` already locks the room `for update` and then all its seats `for update`. Disable follows that order, so it cannot deadlock with existing writers.
- **Deferred triggers.** `devices_primary_owner_trg` and `seats_primary_owner_trg` are deferred to COMMIT and re-read the row. They raise 23514 `devices_primary_owner_is_occupant`. Statement order inside the disable transaction therefore doesn't matter, but the end state must be consistent. A primary device on a seat with a null occupant is a violation, so every device in the room must leave as `role='secondary', seat_id=null` in the same transaction.
- **Return to inventory.** The spec says the owner is unchanged (D34 style). This differs from `deleteRoom`, which only demotes. Do not null `owner_id`. Invariant 5 only restricts unowned devices, so `seat_id=null` is legal with the owner kept.
- **Old-pod race.** Old-image writers also take the room `for share`, so they serialise against disable's `for update`. After disable commits, though, they don't know `disabled_at`, so they can assign into the disabled room. Only a DB backstop stops that.
- **Existing rooms reads.** `dashboard.ts:30,41`, `search.ts:100,125`, `export.ts:32,75`, `rooms.ts:63`, `devices.ts:156`, `requests.ts:65`, `seats.ts:149`, `presence.ts:331`, `presence/sql.ts:7` and `presence/read.ts:23` all read rooms. So do `layout.ts:71`, `realtime/room.ts:10` and `chat.ts:94,186`.

## Recommendations

**1. Migration** (`db/migrations/2026120x…_room_disable.sql`, expand-only, no begin/commit):
```sql
alter table rooms add column disabled_at timestamptz null, add column disabled_by text null;
alter table rooms add constraint rooms_disabled_pair_check
  check ((disabled_at is null) = (disabled_by is null));
```
- Adding nullable columns with no default is metadata-only. The check validates against a tiny table, so a plain add is fine.
- Put `set local lock_timeout = '5s';` at the top. Each statement takes a brief ACCESS EXCLUSIVE lock, and `create trigger` takes SHARE ROW EXCLUSIVE, so a lock-timeout failure is better than a queue behind a long reader. It also needs no `concurrently` or `begin`.
- `presence_checked_out_by_check` already allows `system`. The new end reason `room_disabled` is only a TypeScript `EndReason` in `end.ts`, so no migration is needed for it. Check that no DB check constrains an end-reason column.
- Index: none. Rooms is tiny. For the disabled filter, `disabled_at is null` on a per-org scan is fine.

**2. DB backstop: yes, add it.** The ticket flags the old-pod risk, and application guards alone cannot cover it.
- `seats_room_enabled_check()`: a constraint trigger on `seats`, `after insert or update of occupant_id, room_id`, `for each row when (new.occupant_id is not null)`.
  - Make it immediate (not deferred), so the error surfaces at the offending statement.
  - It does a plain `select disabled_at from rooms where org_id=new.org_id and id=new.room_id`. No extra lock is needed, because all writers already hold the room share lock against disable's `for update`.
  - If `disabled_at` is not null, it raises `errcode '23514', constraint 'seats_occupant_room_enabled'`.
- Optional second trigger on `devices` (`after insert or update of seat_id`, `when new.seat_id is not null`) with constraint `devices_seat_room_enabled`. It closes device placement by an old pod. I recommend it. It is cheap and the spec guard list includes placement.
- Skip a trigger on `seat_requests`. An old pod could create a pending request in a disabled room, but approving it would hit the seat trigger. The new code refuses the request itself.
- A trigger on `rooms` (deferred, on update of `disabled_at`, no occupant remaining) is a cheap self-check against a bug in disable. It is optional.
- Error mapping: extend `src/server/seats/pg-error.ts` and `devices/pg-error.ts`. Match on `code === '23514'` AND the exact constraint name, as the existing `seatConflict` does, and return `room_disabled`. Callers turn it into 422 `room_disabled`. Because it fires mid-transaction, the route aborts before the response, so R7 holds. Match on constraint name only, so `devices_primary_owner_is_occupant` (also 23514) is not confused with it. Add unit tests in `pg-error.test.ts`. An old pod still returns 500 for this error, which is acceptable for a short rollout window.

**3. Disable transaction** (`inTx`, scope-bound `orgQuery`):
1. `select … from rooms where org_id=$1 and id=$2 for update`. If missing, 404. If `disabled_at is not null`, return 200 with no writes (idempotent).
2. `select s.id, s.code, s.occupant_id from seats s where org_id=$1 and room_id=$2 order by id for update`. This captures the released (seat, member) pairs for the audit meta.
3. Devices (this includes primaries, so the deferred trigger is satisfied):
   ```sql
   update devices set role='secondary', seat_id=null, updated_at=now()
   where org_id=$1 and seat_id in (select id from seats where org_id=$1 and room_id=$2)
   returning id, owner_id
   ```
   Pending handoffs are untouched. Check the `devices_unowned_*` checks aren't touched, since the owner is kept.
4. Clear occupants: `update seats set occupant_id=null, updated_at=now() where org_id=$1 and room_id=$2 and occupant_id is not null`.
5. Reject requests:
   ```sql
   update seat_requests set status='rejected', note='Room disabled', decided_by_id=$3, decided_at=now(), updated_at=now()
   where org_id=$1 and status='pending' and seat_id in (…)
   ```
   `decided_by_id` is NOT NULL-ish (see `manage.ts:441`), so reuse its fallback for an Admin with no member row. `seat_requests_decided_check` needs `decided_at` set.
6. `endPresenceForRoom(c, scope, actorSub, id, "room_disabled")` (system checkout). Count the rows it ends. If it returns nothing, count with an extra query.
7. `delete from chat_read where org_id=$1 and room_id=$2` and `delete from chat_message where …`. Take the room `for update` first, which already blocks chat writers (member, room share, advisory). Return the message count for the audit.
8. `update rooms set disabled_at=now(), disabled_by=$3, updated_at=now()`, with the fields set last.
9. `writeAudit` `room.disable` with meta `{pairs:[{seat,member}], devices, requests, checkIns, chat}`. Reuse the existing per-entity audit writers if they exist.
10. After commit, send the `presence` realtime notify (always, even for an idempotent repeat? No: only when changed).
- Enable: lock the room `for update`. If it is already enabled, return 200 and write nothing. Otherwise set both columns to null and write the `room.enable` audit row. Nothing else is restored.
- Write guards: in each writer, right after the existing room share lock, check `disabled_at` from the same row. Return 422 `room_disabled` as a domain refusal, not an auth code. Extend the lock queries in `seats.ts:245`, `presence.ts:184,268,370`, `chat.ts:123,310,375`, `devices.ts:307`, `handoffs.ts:421` and `manage.ts:379` to select `disabled_at`. In `manage.ts`, a deactivation of a member must still work in a disabled room, so don't guard it.

**4. Read filters.** Add one helper in `src/server/rooms/` (for example a `visibleRoomSql(alias, tier)` fragment, or a `roomVisible(tier, disabledAt)` function). Use it everywhere:
- User tier: `listRooms` (`rooms.ts:63`) adds `and r.disabled_at is null`. For Manager+ it returns `disabled_at` in `RoomDto`. Single-room reads, seat, layout (`layout.ts:71`), presence (`read.ts:23`), chat (`chat.ts:94,186`) and events (`realtime/room.ts:10`) return 404 for a User on a disabled room. Merge this into the existing "room exists" query, so there is no second round trip and no leak through an error code.
- Dashboard (`dashboard.ts:30,41`), search (`search.ts:100,125`) and export (`export.ts:32,75`): filter `disabled_at is null` for every tier, including Admin. The ticket says they never count a disabled room. The `left join rooms` branches in search and export (`:125`, `:75`) are for unplaced devices. The join must not turn a disabled-room device into "unplaced", so check that case. Disabled devices are already returned to inventory, but a device placed by an old pod is the edge.
- Pickers and `requests.ts:65`: the User tier filters out disabled rooms. For Manager+, hide disabled rooms from seat pickers so nobody can pick a seat there.
- Keep `getDeleteImpact` and edit/delete unfiltered for the Admin (acceptance criterion).

## Risks
- A read path that joins `seats` without joining `rooms` (for example My Portal seat lists, `devices.ts`, member detail) would leak a disabled room's seat to a User. Grep for `from seats` too, not just `from rooms`.
- Trigger cost: the seat trigger adds one indexed rooms lookup per occupant update. That is negligible. The `when (new.occupant_id is not null)` clause skips releases.
- Never edit the applied migration. If the trigger needs a change, add a new file.
- Rolling back to the previous image after disabled rooms exist makes the old code show them to Users. Document that in the README entry, like the presence entry.
- `lock_timeout` could fail the migrate container on a busy server. Make the retry plan explicit.

## Open questions
1. Should disable and enable send the `presence` notify only when something changed, or always? The architect note says "always notify", but the idempotent repeat writes nothing.
2. Should a Manager+ seat picker list disabled rooms, greyed? The ticket is silent. I assumed hidden.
3. `EndReason` `room_disabled`: does any code switch on it (UI copy for the check-in view)?
4. `decided_by_id` for a portal Admin with no member row: copy the `manage.ts:441` fallback.

## `pnpm test:db` cases (new `rooms-disable.db.test.ts`)
1. Disable on an occupied room: seats empty, primary devices demoted and unplaced with the owner kept, pending requests rejected with the note "Room disabled" and `decided_by_id` set, check-ins ended with `system` / `room_disabled`, chat and read states deleted, one `room.disable` audit row with pairs and counts.
2. Idempotence: a second disable and a second enable both return 200 and write nothing, with no extra audit rows and no extra notify.
3. Enable: the seats stay empty, nothing is restored, and a `room.enable` audit row is written.
4. Each guard in a disabled room returns 422 `room_disabled`: assign, request, approve, device placement, self and move and provider check-in, chat post. Also check a Manager and an Admin get the same refusal. The Admin can still edit, change the layout, and delete.
5. Backstop: a raw SQL `update seats set occupant_id` in a disabled room fails with 23514 `seats_occupant_room_enabled`. The same goes for the device trigger. Also check the service maps it to `room_disabled` and not 500, by bypassing the app guard in a test.
6. Reads: a User gets 404 on the room, seats, layout, presence, chat and events routes, and the room is absent from the list, search, Dashboard and pickers. A Manager sees it with the disabled flag. The Dashboard totals and CSV omit it for every tier.
7. Race: two connections, one assigning (holding the member share and then the room share) and one disabling. Run it both ways. The assign either commits first and is released by the disable, or waits and then gets `room_disabled`. Assert that no occupant remains. Also race disable against `deactivateMember` for no deadlock, and against a chat post.
8. Super-admin actor (D86 grant) can disable. A Manager gets 422 `not_allowed`. Another org's room gives 404 (R6).
9. Migration: `pnpm migrate:smoke` and `pnpm schema:check` pass. The check rejects only one of the two columns set.

Files: `/home/user/simap/src/server/rooms/rooms.ts`, `/home/user/simap/src/server/seats/pg-error.ts`, `/home/user/simap/db/migrations/20261120150000_init.sql` (lines 223-271), `/home/user/simap/db/migrations/README.md`.
