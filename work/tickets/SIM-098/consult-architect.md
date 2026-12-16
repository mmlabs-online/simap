# SIM-098 consult: software-architect

## SIM-098 architecture consult: seat-usage history rebuilt from the audit log

### Findings
1. **Audit rows today (on `main` after SIM-120)**
   - `seat.create`: `seats.ts:405` (addSeats) and `import.ts:188`. Meta is `{code, room: <room CODE>, seatSetId}`. **It has no `roomId`.**
   - `seat.delete` from deleteSeat (`seats.ts:458`): meta is `{code, room: CODE, droppedRequests}`. **It has no `roomId`.** deleteSeat refuses to delete an occupied seat.
   - `seat.delete` and `seat.release` from deleteRoom (`rooms.ts:342-364`) and `seat.release` from member deactivation (`manage.ts:540`): these have `roomId`.
   - `seat.assign`, `seat.replace` and `seat.unassign` (writeOccupant, `seats.ts:347`; request approve, `requests.ts:223`): meta is `{code, memberId, previousOccupantId, ...}`. No room.
   - `seat.release` from self-release (`seats.ts:584`): meta is `{code, demoted}` only.
   - Room disable (`disable.ts:130`) writes `seat.unassign` with `reason: "room_disabled"`, then `room.disable`. `room.enable` exists.
   - `room.create` meta has `code`. `room.update` meta has `{from, to}` when the code changes, and seat codes are renamed with it (`rooms.ts:186-204`).
   - Layout save and AI generation create or delete no seats (SIM-120 plan, Assumption 2). They only write `seat.set_change`, which does not matter here.
2. **Rows written in one transaction share the same `created_at`** (`default now()`), and `id` is a random uuid, so the database does not preserve their order. This affects room.delete with its seat.release and seat.delete rows, member.deactivate with its seat.release rows, room.disable with its seat.unassign rows, and from-plan room.create with seat.create. Only the import adds a 1-microsecond offset (`import.ts:121`). **The replay must not depend on the order of rows inside one transaction.**
3. **Gaps before SIM-120:**
   - A room delete wrote only `room.delete`. Replayed as-is, that room's seats would stay counted forever.
   - Deactivating a member with release wrote only `member.deactivate {released: true}`, so that member's seats would stay assigned in the replay.
   - Room disable already wrote per-seat `seat.unassign` rows.
4. **Indexes:** `audit_log_org_entity_idx (org_id, entity, entity_id, created_at desc)` already serves `org_id = $1 and entity in ('seat','room','member')`. `audit_log_org_created_idx` serves `min(created_at)`.
5. **Reusable parts:**
   - The same pattern as DEV-11: `src/server/devices/history.ts` with `src/lib/devices/history.ts`.
   - `src/lib/audit/day-range.ts` has the fixed UTC+7 offset.
   - `COUNTED_ROOM_SQL` = `disabled_at is null`.
   - The dashboard route (`src/app/api/dashboard/route.ts`) uses `withAuth` and `Cache-Control: no-store`.
   - `withAuth(..., { tier: "manager" })` is already used by the seat routes.

### Recommendations

**1. Module boundaries (R1)**
- `src/lib/dashboard/seat-history.ts` (pure; tests next to it): the DTO types, `SEAT_HISTORY_RANGES = [30, 90, 365]`, the list of actions read, `dayKeyUtc7(ms)` and `buildSeatHistory(events, opts)`.
  - `opts` holds `now`, `range`, `roomId?`, `firstAuditAt` and `hints`. `hints` = the live seat→room_id map and the live rooms (id, code, disabled_at).
  - It has no I/O and gets the clock injected.
  - Move the `OFFSET_MS` / dayStart helpers out of `lib/audit/day-range.ts` into a shared lib helper rather than copying them.
- `src/lib/validate/seat-history-query.ts`: `range` must be one of 30 | 90 | 365 (other values → 422 `invalid_request`); `room` is an optional uuid.
- `src/server/dashboard/seat-history.ts` (`import "server-only"`): one transaction that is `repeatable read, read only`, with every query going through `orgQuery`. In order:
  - (a) If `room` is given, check that it is a live room in this org; if not, answer 404 (R6, SYS-01).
  - (b) Read `min(created_at)` from the org's audit_log.
  - (c) Read the events.
  - (d) Read the hints from `seats` and `rooms`.
  - The events query selects only the extracted fields, not the whole meta, so the payload stays small: `id, action, entity, entity_id, created_at, meta->>'roomId', meta->>'room', meta->>'memberId', meta->>'from', meta->>'to', (meta->>'released')::bool`. Filter with `where org_id=$1 and entity in ('seat','room','member') and action = any($2)`, `order by created_at, id`.
  - Never touch the presence tables (D78).
- `src/app/api/dashboard/seat-history/route.ts`: `GET`, `withAuth(..., { tier: "manager" })`. A User therefore gets 403 from the wrapper before any query (R7). Response header `Cache-Control: no-store`. `export const dynamic = "force-dynamic"`.

**2. Response contract (built so SIM-098.2 can plot it directly)**
```ts
type SeatHistoryDay = { day: string /*YYYY-MM-DD UTC+7*/; total: number | null; assigned: number | null; disabled?: true /*room scope only*/ };
type SeatHistoryDto = {
  range: 30 | 90 | 365;
  scope: { kind: "org" } | { kind: "room"; roomId: string; roomCode: string; roomName: string };
  from: string; to: string;          // inclusive UTC+7 days; to = today
  firstDataDay: string | null;       // UTC+7 day of the org's first audit row
  generatedAt: string;               // ISO; today's point is "as of now"
  days: SeatHistoryDay[];            // dense, oldest first, length === range
};
```
- `null` means no data: a day before `firstDataDay`, or (room scope) a day before the room existed. The chart shows a gap, not a 0.
- A disabled day is `0/0` with `disabled: true`, so the chart can shade it.
- One series per request (org, or one room). The room picker comes from the existing dashboard room list. Size is at most 365 small objects, about 15 KB.
- Return numbers only, never member ids. Points and presence never appear (spec PTS rule at line 2686).

**3. Replay rules (in `lib`, pure)**
- **Direction:** replay forward from an empty org state, starting at the first audit row. The spec says history starts there, and an org starts with nothing.
- **State** has three parts:
  - `seats: Map<seatId, {roomId | null, occupant: memberId | null}>`
  - `rooms: Map<roomId, {code, disabled: boolean, exists}>`
  - `codeToRoom: Map<code, roomId>`, kept up to date from room.create, room.update (`from`/`to`) and room.delete. Room codes can be reused after a delete.
- **Order inside one timestamp:** sort by `(created_at, actionRank, id)` with ranks in this order: room.create → room.update → seat.create → seat.assign / seat.replace → seat.unassign / seat.release → seat.delete → room.delete → member.deactivate → room.disable / room.enable.
- **Every handler is idempotent** (deleting an unknown seat, releasing an empty seat and so on do nothing), so random uuid order inside a transaction cannot change the result.
- **Seat → room resolution** (first match wins): `meta.roomId`, then the live `seats.room_id` (seats never move between rooms), then `codeToRoom.get(meta.room)` at that time, then `null`. A seat with `null` counts org-wide but in no room.
  - Self-release, assign, replace and unassign carry no room. They only change the occupant of a seat already in the state.
  - An assign on a seat the replay does not know adds that seat (approximate data before SIM-120).
- **Fallbacks for rows before SIM-120** (default on; see Q1). Both are exact and idempotent, so the per-seat rows written after SIM-120 become no-ops:
  - `room.delete` removes every seat whose roomId is that room.
  - `member.deactivate` with `released: true` empties every seat whose occupant is that member (`entity_id`).
- **Disabled rooms:** `room.disable` / `room.enable` flip the flag. While a room is disabled, its seats count in neither `total` nor `assigned` (D124).
- **Day buckets:** each day's value is the state at the end of that UTC+7 day, i.e. after every row with `created_at < dayStart(day+1)`. Today's value is the state at `now`.
  - The offset is fixed at +7 (Vietnam has no daylight saving time) and is computed in TypeScript, never with SQL `date_trunc` in the server's time zone.
  - Read all rows from the first one to now, because the state builds up over time. A 30-day range still replays the whole history and only outputs the last 30 days.
  - A room counts as disabled on a day if it is disabled at that day's end (see Q2).

**4. Caching and limits**
- No cache, the same as DSH-01: `no-store`, computed live from one read-only snapshot. No new table, no cron (D123).
- Set a transaction `statement_timeout` (for example 5 s, as the import does) so a very large org fails with 503 `unavailable` and does not hang. The cost grows with the number of audit rows, but the scale is small (D38), and only a few short fields are read per row.
- **No migration in this ticket**, so the Gate stays `none`. The existing `(org_id, entity, …)` index covers the filter. Add a db-test note with the measured row count or EXPLAIN. If it is ever slow, a follow-up adds a partial index `on audit_log (org_id, created_at) where action = any(...)`. That would be a migration and needs plan approval.
- An optional later step is an in-memory per-org memo keyed by `(org, max audit id/created_at)` (single instance, §8). Not in v1.

### Trade-offs
- **Forward replay with fallbacks vs. backward replay anchored to live state:**
  - Backward replay is exact near "now" even if older rows have gaps. But it needs extra rules to bring back seats deleted silently before SIM-120, and their room is unknown.
  - Forward replay is simpler, and with the two fallbacks it is exact for every gap we know of.
  - Recommendation: forward replay, guarded by an invariant test that replay at `now` equals the live counts.
- **End-of-day sample vs. daily max or time-weighted average:** the end-of-day sample is simple and matches "number per day". The cost is that it misses changes that happen and reverse within one day.
- **One series per request vs. all rooms in one response:** one series is smaller and simpler for the chart. The cost is a full replay each time the user switches rooms (cheap at this scale).
- **Adding `roomId` to the `seat.create` and deleteSeat `seat.delete` meta:** it is a one-line change in each writer and removes the need to resolve rooms by code. But it is a change outside this ticket (R4), so it is optional (Q4). The fallback chain covers it without the change.

### Tests (R5)
**Unit tests** (`src/lib/dashboard/seat-history.test.ts`):
- create, assign, replace, unassign and release produce the expected totals and assigned counts per day;
- a deleted seat;
- a forced room delete with per-seat rows, and the same delete with a bare `room.delete` (before SIM-120); both give the same series;
- `member.deactivate {released: true}` with and without `seat.release` rows;
- room disable then enable: 0 and `disabled: true` on the disabled days, the org total drops;
- a room renamed, then a seat created under the new code, then a code reused after a delete;
- rows with the same `created_at` shuffled in random uuid order give the same result;
- day boundaries: `16:59:59.999Z` and `17:00:00Z` fall on different UTC+7 days;
- today is "as of now";
- days before `firstDataDay` are `null`, and so are room-scope days before the room existed;
- ranges 30, 90 and 365 return dense arrays of exactly that length;
- the validator refuses `range=7` and a bad uuid.

**Route test:**
- a User gets 403 from the wrapper and no query runs;
- a Manager gets 200 with `no-store`;
- an invalid query gets 422.

**DB tests** (`src/server/dashboard/seat-history.db.test.ts`, `pnpm test:db`):
- Seed audit rows with an explicit `created_at` across days (inserts are allowed on the append-only table; see `devices/history.db.test.ts:337`) and check the expected series per room and org-wide.
- Invariant: drive the real services (addSeats, setOccupant, releaseSeat, deleteSeat, deleteRoom forced, disableRoom, deactivateMember with release, confirmRoomImport). Today's point must then equal the live counts (the DSH-01 `TOTALS_SQL` and each room's counted seats).
- R6: rows from another org do not change the result; another org's room id gives 404.
- D78: a query spy shows that no SQL text mentions `presence`.

### Risks
- **History before SIM-120** stays approximate wherever meta is missing, for example a `room.create` row without `code` or very old shapes. The fallbacks reduce this, but nothing proves it is exact.
- **Seats whose room cannot be resolved** (deleted seat, no `roomId`, room code unknown) appear only in the org-wide series.
- **Cost grows** with the history. The `statement_timeout` caps it, and a partial index is the escape hatch.
- **Spec text mismatch:** DSH-03 still names "layout save and AI generation" as seat-changing paths (SIM-120 Assumption 3). The spec wording should be fixed separately.

### Blocking questions for Ming (each has a default)
1. For history before SIM-120, should the replay also use the bare `room.delete` and `member.deactivate {released: true}` rows to delete or empty seats? Both are exact and idempotent. D124 chose (a), but it does not forbid this. **Default: yes**, as an accuracy improvement only.
2. What is a day's value: the state at the end of the UTC+7 day (today = now), and a room disabled at the end of the day does not count that day? **Default: yes.** The alternative is the day's maximum.
3. Can the per-room view show deleted rooms? **Default: no.** Only live rooms can be picked; deleted rooms count in the org line on the days they existed.
4. Should this ticket also add `roomId` to the meta of `seat.create` (addSeats and import) and of deleteSeat's `seat.delete`? **Default: no**, keep it as a follow-up and resolve rooms by code in the meantime.
5. Should the chart show an "approximate before <SIM-120 deploy date>" note? **Default: no** (with Q1 on, the gaps are small).
