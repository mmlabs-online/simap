Status: READY

# Plan — SIM-098: Seat-usage history API rebuilt from the audit log

## Scope summary
Spec `docs/spec-v1.md` DSH-03 (lines 1204-1219), the API half (the chart is SIM-098.2):
- "Manager and Admin see a seat-usage history on the Dashboard. Users never see it: the UI does not show it and the
  API refuses them (auth wrapper, SYS-01)."
- "A line chart per day of assigned seats and total seats, org-wide and per room, with ranges of 30, 90 and 365 days
  (UTC+7 days, D35)."
- "The history is rebuilt from the audit log (SYS-03; D38 keeps audit rows forever) from the seat actions
  `seat.create`, `seat.delete`, `seat.assign`, `seat.unassign`, `seat.release` and `seat.replace`. No cron, no
  background job, and no snapshot table is required. [...] so the history is exact from then on; before that it stays
  approximate (D124)."
- "Seats of a disabled room (ROO-03) do not count in the history on the days the room is disabled, as in DSH-01 (D124)."
- "It never reads presence (D78)." / "History starts at the org's first audit row; days before it show no data." /
  "Org-scoped (R6); read-only, writes nothing."

Decisions: D123 (history from the audit log, 30/90/365, org-wide and per room, no cron/snapshot), D124 (OQ-91 (a):
per-seat `seat.*` rows from SIM-120 on; disabled rooms not counted), D35 (UTC+7), D38 (audit kept forever), D78
(presence never used for reporting), R6, R7.

Ticket scope: "Rebuild daily series (UTC+7 days) from audit rows [...] (and room create/delete where needed), starting
at the first audit row." / "API for Manager+ [...] Users get 403 from the auth wrapper." / "Never reads presence data
(D78). Seats of a disabled room are left out on the days it is disabled (D124)."

SIM-120 dependency: satisfied. `work/tickets/SIM-120/impl-log.md` lines 6-9: deleteRoom and deactivateLocked now write
per-seat rows; "No change to layout save / AI generation (they create/delete no seats)". The current writers of seat
rows are exactly: `seats.ts` addSeats (L405 `seat.create`), deleteSeat (L458 `seat.delete`), writeOccupant (L347
assign/replace/unassign, also used by request approve `requests.ts:223-230`), releaseSeat (L584 `seat.release`);
`rooms.ts` deleteRoom (L328-365 `room.delete` + `seat.release` + `seat.delete`); `manage.ts` deactivate (L525-554
`member.deactivate` + `seat.release`); `disable.ts` (L129-142 `seat.unassign`, L178 `room.disable`, L236
`room.enable`); `import.ts` (L180-200 `room.create` + `seat.create` at +1 µs). The only `insert into seats` / `delete
from seats` / `set occupant_id` statements in `src/server` are in those functions (grep verified).
POST `/api/rooms/from-plan` (SIM-119.7b, `from-plan.ts:88`) calls `insertRoomTx` (`rooms.ts:104-130`), which writes
`room.create` with `meta.code` (plus `source`, `runId`, `w`, `h`, `kept`) and creates no seats, so a from-plan room
enters the replay with 0 seats like any ROO-01 room.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | For a seeded audit history the API returns the expected `total`/`assigned` per day, org-wide and per room. | `seat-history.test.ts` › "create/assign/replace/unassign/release series"; `seat-history.db.test.ts` › "seeded audit rows: org and room series" (explicit `created_at` over several days). |
| 2 | Day boundaries are UTC+7 (fixed +7 h, computed in TS); a day's value is the state at the end of that UTC+7 day; the last day (today) is the state as of now. | Unit › "16:59:59.999Z and 17:00:00Z fall on different days", "today is as of now"; DB › "UTC+7 boundary". `grep -nE "::date|at time zone|date_trunc" src/server/dashboard/seat-history.ts` returns nothing. |
| 3 | `range` 30, 90 and 365 return a dense `days` array of exactly that length, oldest first, `to` = today (UTC+7), `from` = today − (range − 1); any other `range`, a missing/repeated `range`, a non-canonical-uuid or repeated `room` → 400 `invalid_request`. | Unit › "dense arrays of length 30/90/365"; `seat-history-query.test.ts`; route test › "invalid query → 400". |
| 4 | Days before the org's first audit row (any audit row, not only seat rows) have `total: null, assigned: null`; `firstDataDay` is that row's UTC+7 day, or null for an org with no audit rows (all days null). In room scope, days before the room's `room.create` day are also null. | Unit › "days before firstDataDay are null", "room scope before room.create is null"; DB › "first audit row is a non-seat row". |
| 5 | Seats of a room count in neither `total` nor `assigned` on days the room is disabled at day end; room-scope days show `0/0` with `disabled: true`; counts come back after `room.enable`. | Unit › "disable then enable"; DB › "disabled room". |
| 6 | Deleted seats, forced room deletes, member deactivation with release, room renames and code reuse give the right counts, and rows sharing one `created_at` give the same result in any id order. | Unit › "deleted seat", "forced room delete with and without per-seat rows", "member.deactivate released with and without seat.release rows", "rename and code reuse", "same-timestamp shuffle"; DB › "same created_at ties". |
| 7 | Invariant: after driving the real services, today's point equals the live counts (DSH-01 `TOTALS_SQL` seats/occupied for the org; per room, its seats and occupied seats in a counted room). | DB › "invariant: today's point equals live counts". |
| 8 | Manager+ only: a User gets 403 `forbidden` from `withAuth` before any DB call; Manager and Admin get 200 with `Cache-Control: no-store`. | Route test › "user → 403, service not called", "manager/admin → 200 no-store". |
| 9 | Org-scoped (R6): another org's rows never change the result; `room` = another org's room id or an unknown/deleted id → 404 `not_found`. Every query goes through `orgQuery`. | DB › "R6: other org's rows ignored", "other org's room → 404". Code read of `seat-history.ts`. |
| 10 | No presence table is read (D78); read-only (one `repeatable read, read only` transaction with a transaction-local `statement_timeout`); a timeout answers 503 `unavailable`. | DB › "query spy: begin, set transaction, set_config, reads, commit; no SQL mentions presence"; server unit › "57014 → 503 unavailable". |
| 11 | The response carries numbers only (no member ids, no points, no presence). | Unit › DTO snapshot of keys; code read. |

## Ming verification after merge
None (no UI in this ticket; SIM-098.2 adds the chart). Optional: Ming may call `GET /api/dashboard/seat-history?range=365`
as a Manager on production once and confirm today's point matches the Dashboard totals.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/dashboard/seat-history.ts` | create | Pure module: `SEAT_HISTORY_RANGES`, `SEAT_HISTORY_ACTIONS`, DTO types, event/hint input types, `ACTION_RANK`, `buildSeatHistory()`. No I/O, clock injected. The DTO lives here so SIM-098.2 imports it directly. | no |
| `src/lib/dashboard/seat-history.test.ts` | create | Unit tests of the replay (R5). | no (low) |
| `src/lib/validate/seat-history-query.ts` | create | `parseSeatHistoryQuery(URLSearchParams)`: `range` ∈ {30,90,365} (required), `room` optional canonical uuid (`isCanonicalUuid` from `@/lib/validate/uuid`); repeated params refused. Same shape as `device-history-query.ts`. | no |
| `src/lib/validate/seat-history-query.test.ts` | create | Validator tests. | no (low) |
| `src/server/dashboard/seat-history.ts` | create | `import "server-only"`; `getSeatHistory(pool, scope, q, now = new Date())`: one read-only transaction, the four reads, calls `buildSeatHistory`. | no |
| `src/server/dashboard/seat-history.test.ts` | create | Server unit test with a fake pool: statement order, 57014 → 503, 404 for an unknown room before the event read. | no (low) |
| `src/server/dashboard/seat-history.db.test.ts` | create | `pnpm test:db`: seeded audit series, invariant with real services, R6, D78 spy, ties, boundaries. | no (low) |
| `src/app/api/dashboard/seat-history/route.ts` | create | `GET`, `withAuth(..., { tier: "manager" })`, `dynamic = "force-dynamic"`, `no-store`. | no |
| `src/app/api/dashboard/seat-history/route.test.ts` | create | Tier gate, 400, 404, 503, 200 headers (pattern of `src/app/api/dashboard/route.test.ts`). | no (low) |

No existing file is modified. In particular: no audit writer changes (Q4), no move of the UTC+7 helpers out of
`src/lib/audit/day-range.ts` (the architect suggested it; it is a refactor outside the ticket, R4). Instead reuse the
existing pure helpers `workDateUtc7(date)` and `endOfWorkDate(day)` from `src/lib/presence/work-date.ts` (lines 4-8,
21-25; fixed +7 h, D79 work date = UTC+7 day). That file is a date helper only; importing it reads no presence data
(D78). If the reviewer prefers, a 6-line local copy in `seat-history.ts` is acceptable; record the choice in impl-log.

## Data model / migration
None. No new table, column or index; no migration (Gate stays `none`).
Reads only: `audit_log` (`id, action, entity, entity_id, created_at, meta`), `seats (id, room_id)`, `rooms (id, code,
name, disabled_at)`. Index use: `audit_log_org_entity_idx (org_id, entity, entity_id, created_at desc)` serves
`org_id = $1 and entity = any(...)` (action filtered on the heap); `audit_log_org_created_idx (org_id, created_at desc,
id desc)` serves `min(created_at)` (consult-db finding 1, consult-architect finding 4). Record the row count / EXPLAIN
of the seeded DB test in impl-log; a partial index is a follow-up only if it is slow (Q6).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/dashboard/seat-history` | Query: `range` = `30` \| `90` \| `365` (required); `room` = room uuid (optional; absent = org-wide) | `SeatHistoryDto` (below), header `Cache-Control: no-store` | 200; 400 `invalid_request` (bad/missing/repeated param); 401/403 from `withAuth` only (`unauthenticated`, `forbidden`, `member_deactivated`, `org_required`); 404 `not_found` (`room` not a room of this org); 503 `unavailable` (no pool, or `statement_timeout`) | Manager+ (`withAuth` tier `manager`) |

Note: bad query parameters answer **400** `invalid_request`, as every other query-validating route does
(`/api/audit/route.ts:14`, `/api/search/route.ts:12`, `/api/devices/[id]/history/route.ts:17`); the architect's "422"
is adjusted to the repo convention.

Final DTO (in `src/lib/dashboard/seat-history.ts`):
```ts
export const SEAT_HISTORY_RANGES = [30, 90, 365] as const;
export type SeatHistoryRange = (typeof SEAT_HISTORY_RANGES)[number];

/** One UTC+7 day. total/assigned are both null (no data) or both numbers. */
export type SeatHistoryDay = {
  day: string; // YYYY-MM-DD, UTC+7 (D35)
  total: number | null;
  assigned: number | null;
  disabled?: true; // room scope only: the room is disabled at that day's end; then total = assigned = 0
};

export type SeatHistoryScope =
  | { kind: "org" }
  | { kind: "room"; roomId: string; roomCode: string; roomName: string };

export type SeatHistoryDto = {
  range: SeatHistoryRange;
  scope: SeatHistoryScope;
  from: string; // first day, inclusive (UTC+7) = to - (range - 1)
  to: string; // last day, inclusive = today (UTC+7)
  firstDataDay: string | null; // UTC+7 day of the org's first audit row (any action); null = no audit rows
  generatedAt: string; // ISO instant of `now`; today's point is "as of now"
  days: SeatHistoryDay[]; // dense, oldest first, length === range
};
```
`roomCode`/`roomName` are the live values. No member ids, points or presence fields (spec line 2686).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `seat-history.test.ts` › create/assign/replace/unassign/release series | AC1: per-day totals and assigned, org and room, carry-forward over days without events |
| › deleted seat (deleteSeat row without `roomId`) | AC6; room resolved from `seat.create` `meta.room` code at that time |
| › forced room delete with per-seat `seat.release`+`seat.delete` rows, and the same with a bare `room.delete` (pre-SIM-120) give identical series | AC6, Q1 fallback, idempotency |
| › `member.deactivate {released:true}` with and without `seat.release` rows; `released:false` empties nothing | AC6, Q1 fallback |
| › disable then enable: room scope `0/0` + `disabled:true` on disabled days, org total and assigned drop; disable writes `seat.unassign` rows at the same timestamp | AC5 |
| › disable and enable on the same day: day-end state counts (not disabled) | AC5, Q2 |
| › rename (`room.update` from/to) then `seat.create` under the new code; code reused after `room.delete` maps new seats to the new room | AC6 |
| › seat → room resolution order: `meta.roomId`, then live `seats.room_id`, then code-at-that-time, then null (null seat counts org-wide only) | AC1, AC6 |
| › assign on an unknown seat adds it (approximate pre-SIM-120 data) | AC6 |
| › same-timestamp shuffle: room.create + seat.create + seat.assign, and seat.release + seat.delete + room.delete, in every id order give the same series | AC6, rank + idempotency |
| › 16:59:59.999Z and 17:00:00.000Z fall on different UTC+7 days | AC2 |
| › today is as of now: an event at now − 1 min counts in the last point; events with a timestamp after `now` (clock skew) are folded into today | AC2, AC7 |
| › days before firstDataDay are null; firstDataDay from a non-seat audit row; no audit rows → firstDataDay null, all null | AC4 |
| › room scope: days before the room's `room.create` day are null; a live room with no `room.create` row counts from firstDataDay | AC4 |
| › dense arrays of length 30/90/365, `from`/`to` correct across a month and a year boundary | AC3 |
| › events before `from` build the carried-in state of the first day | AC1, AC3 |
| › DTO keys: only the documented keys; no member ids | AC11 |
| `seat-history-query.test.ts` › accepts 30/90/365 with and without `room`; refuses `7`, `030`, ` 30`, missing `range`, repeated `range`/`room`, non-canonical uuid | AC3 |
| `src/server/dashboard/seat-history.test.ts` › statement order: begin, `set transaction isolation level repeatable read, read only`, `set_config('statement_timeout', …, true)`, then reads, commit | AC10 |
| › 57014 from a read → `{ ok:false, status:503, code:"unavailable" }`; other errors rethrow | AC10 |
| › `room` not found → 404 and no event query runs | AC9 |
| `route.test.ts` › user → 403 `forbidden`, `getSeatHistory` not called, `getPool` not called | AC8 (R7) |
| › manager and admin → 200, body passed through, `Cache-Control: no-store` | AC8 |
| › `?range=7` → 400 `invalid_request`; no pool → 503; service 404 → 404 | AC3, AC9 |
| `seat-history.db.test.ts` › seeded audit rows: org and room series | AC1 (rows inserted with explicit `created_at` over several days, as `devices/history.db.test.ts:336-339` does) |
| › UTC+7 boundary with rows at 16:59:59.999Z and 17:00:00Z | AC2 |
| › first audit row is a non-seat row → firstDataDay is its day | AC4 |
| › same created_at ties: rows inserted in one transaction (release+delete; create+assign) | AC6 |
| › disabled room (via `disableRoom`/`enableRoom`) | AC5 |
| › invariant: today's point equals live counts — drive `createRoom`, `confirmRoomImport`, `addSeats`, `setOccupant` (assign, replace, unassign), `releaseSeat`, `deleteSeat`, `deleteRoom` forced, `disableRoom`, `deactivateMember` with release; compare to the DSH-01 totals (`getDashboard(...).totals.seats/occupied`) and per room to `count(*)` / `count(occupant_id)` of its seats in a counted room | AC7 |
| › R6: a second org with rows (including the same seat uuid in `entity_id`) leaves org 1 unchanged; org 2's room id → 404 | AC9 |
| › query spy: SQL sequence as above, every statement text contains no `presence`, no `::date`, no `at time zone` | AC10, AC2 |
| › 365-day range on ~10k seeded rows completes; log row count and EXPLAIN to impl-log (not an assertion on timing) | cost note |

## Approach
1. **Lib module `src/lib/dashboard/seat-history.ts`** (pure, R1 lib → lib only):
   - `SEAT_HISTORY_ACTIONS` = `seat.create, seat.delete, seat.assign, seat.replace, seat.unassign, seat.release,
     room.create, room.update, room.delete, room.disable, room.enable, member.deactivate`.
   - Input event type: `{ id, action, entity, entityId: string | null, atUs: number, code, roomId, room, memberId, from,
     to, released: boolean }` (strings nullable). Hints: `{ seatRoom: ReadonlyMap<seatId, roomId>; rooms:
     readonly { id, code }[] }` (live rows).
   - `ACTION_RANK`: room.create 0 → room.update 1 → seat.create 2 → seat.assign/seat.replace 3 →
     seat.unassign/seat.release 4 → seat.delete 5 → room.delete 6 → member.deactivate 7 → room.disable/room.enable 8.
     Sort by `(atUs, rank, id)`.
   - State: `seats: Map<seatId, { roomId | null; occupant | null }>`, `rooms: Map<roomId, { code; disabled;
     exists; createdDay }>`, `codeToRoom: Map<code, roomId>`.
   - Handlers, all idempotent: room.create (exists, code from `meta.code`, falls back to the live code; set codeToRoom);
     room.update (if `from`/`to`: move codeToRoom, update code); room.delete (remove seats with that roomId — Q1
     fallback; exists = false; drop codeToRoom entry if it points at this id); seat.create (add if absent; room =
     `meta.roomId` → live `seatRoom` → `codeToRoom.get(meta.room)` → null); seat.assign/replace (occupant =
     `memberId`; unknown seat → add it, room resolved by the same chain); seat.unassign/release (occupant = null if
     known); seat.delete (remove if known); member.deactivate with `released` (empty seats whose occupant = entityId —
     Q1 fallback); room.disable/enable (flag; unknown room → create an entry so the flag sticks).
   - Counting: org = seats whose room is null or not disabled; room scope = seats with that roomId, unless the room is
     disabled → `0/0` and `disabled: true`.
   - Days: `to = workDateUtc7(new Date(nowMs))`, `from = to − (range − 1)` (string day arithmetic via `Date.UTC`).
     Walk the sorted events with one pointer; for each day `d` apply events with `atUs < endOfWorkDate(d) * 1000`; for
     the last day apply all remaining events (today = as of now, skew-safe). Before `firstDataDay` → null; room scope
     before the room's `createdDay` → null.
   - `buildSeatHistory(events, { nowMs, range, scope, firstAuditAtUs: number | null, hints }) → SeatHistoryDto`.
2. **Validator `src/lib/validate/seat-history-query.ts`**: returns `{ ok: true, value: { range, roomId? } } | { ok:
   false, field }`.
3. **Server `src/server/dashboard/seat-history.ts`** (`import "server-only"`; R6 every org query via `orgQuery`):
   - `withTx(pool, …)`: first `set transaction isolation level repeatable read, read only` (must precede any query),
     then `select set_config('statement_timeout', $1, true)` with `SEAT_HISTORY_TX_LIMITS = { statementTimeoutMs:
     5_000 }` (plain `c.query`, as `rooms/import.ts:146-149` does).
   - (a) if `roomId`: `select id, code, name from rooms where org_id = $1 and id = $2`; none → 404 `not_found`.
   - (b) `select (extract(epoch from min(created_at)) * 1000000)::bigint::text as first_us from audit_log where
     org_id = $1`.
   - (c) `select id, action, entity, entity_id, (extract(epoch from created_at) * 1000000)::bigint::text as at_us,
     meta->>'code' as code, meta->>'roomId' as room_id, meta->>'room' as room, meta->>'memberId' as member_id,
     meta->>'from' as "from", meta->>'to' as "to", (meta->>'released') = 'true' as released from audit_log where
     org_id = $1 and entity = any($2::text[]) and action = any($3::text[])` with `['seat','room','member']` and
     `SEAT_HISTORY_ACTIONS`. No whole `meta`, no `actor_sub`, no `::date`/`at time zone`/`date_trunc` (UTC+7 is done
     in TS); microsecond epoch keeps import's +1 µs ordering and is session-time-zone independent (PG 17, exact numeric).
   - (d) hints: `select id, room_id from seats where org_id = $1`; `select id, code from rooms where org_id = $1`.
   - Build with `now.getTime()`; return `{ ok: true, value }`. Catch: `txTimeout(err) === "statement"` (from
     `@/server/devices/pg-error`, as `rooms/import.ts:207-209`) → 503 `unavailable`; else rethrow.
   - Never touches presence tables (D78).
4. **Route `src/app/api/dashboard/seat-history/route.ts`**: `withAuth(async (req, ctx) => …, { tier: "manager" })`
   (R7: 401/403 only from the wrapper, before any side effect; this route has no side effect); parse → 400; `getPool()`
   null → 503; call service; map `!ok` with `apiError(status, code)`; 200 with `{ "Cache-Control": "no-store" }`.
   `export const dynamic = "force-dynamic"`. Layer R1: api → server, lib (check with `pnpm check:layers`).
5. Run checks: `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers`, `pnpm test`, `pnpm test:db` (if a local DB is
   available; CI runs it otherwise), `pnpm build`.

Rules: R1 (layers as above), R3 (no new env), R4 (no writer changes), R5 (unit + route + DB tests), R6 (org filter on
every query, `orgQuery`; per-room scope check 404 for other orgs), R7 (no late 401/403). R2 not touched (no migration).

## Specialist input used
Architect (`consult-architect.md`), adopted:
- module split lib/validate/server/route, DTO in lib (Rec. 1-2); one series per request; live-room-only room scope;
- forward replay from an empty state, idempotent handlers, action rank for same-timestamp ties (Rec. 3, finding 2);
- seat → room resolution chain and `codeToRoom` with rename/reuse (Rec. 3);
- pre-SIM-120 fallbacks for bare `room.delete` and `member.deactivate {released:true}` (Rec. 3, Q1 default yes);
- end-of-UTC+7-day sampling, today = now (Rec. 3, Q2);
- no migration, `repeatable read, read only`, `statement_timeout` → 503 (Rec. 4);
- route `withAuth` tier manager, `no-store`, `force-dynamic` (Rec. 1);
- invariant test against live counts (Trade-offs, Tests).
Adjusted: 422 → 400 for invalid query (repo convention, see API contract); timeout 5 s kept (import uses 30 s — the
architect's "as the import does" refers to the mechanism, not the value); helper move out of `day-range.ts` replaced by
reuse of `lib/presence/work-date.ts` (no refactor, R4).

DB optimizer (`consult-db.md`), adopted:
- timestamptz comparisons only, no `::date` / `at time zone` in SQL, fixed +7 h in TS (Timezone);
- JS tie handling by action rank (finding 4) — merged into the architect's fuller rank list;
- separate `min(created_at)` over all audit rows (Recommendations: read query);
- minimal `meta->>` fields, no `actor_sub`, no presence join; no new index in v1, partial index only as a follow-up
  (Indexes; Q6);
- DB tests 1-7 and 9 (as the EXPLAIN/row-count note, not a timing assertion).
Rejected:
- Finding 2 / Q1 (layout save and AI generation miss `seat.create`/`seat.delete`): wrong. Layout save and AI generation
  create or delete no seats (SIM-120 impl-log line 9; architect finding 1 last bullet; grep of `insert into seats` /
  `delete from seats` in `src/server` finds only seats.ts, import.ts and rooms.ts). No SIM-120 dependency planned. The
  DSH-03 / D124 / OQ-91 wording that names them is a spec text issue (follow-up).
- Read query bounded by `created_at < $2` (end of range): unnecessary, the range always ends today; the replay reads all
  rows to now.
- One response with all rooms (DB Q6): replaced by one series per request (architect; smaller DTO for SIM-098.2).
- Keyset chunking of the event read: not needed at v1 scale (the consult itself calls one query enough).

## Assumptions
1. SIM-120 is merged on `main` (the worktree has the D124 rows in `rooms.ts:341-365` and `manage.ts:539-554`).
2. Audit rows of the same transaction share `created_at` (`now()`); only the import adds +1 µs. The rank + idempotency
   make the replay independent of id order inside one transaction.
3. `audit_log.created_at` is the transaction **start** time. Two concurrent transactions that wait on the same row lock
   can be logged in an order different from their commit order (e.g. an unassign that commits before an assign whose
   transaction started earlier). This is rare at this scale; the drift lasts until that seat's next change. Not fixed
   here (it would need a writer change); listed as a risk and a follow-up candidate.
4. History before SIM-120 stays approximate (D124); the two fallbacks reduce the known gaps. `pnpm seed:dev` data that
   inserts seats without audit rows will not match the live counts in dev; this is expected and not a bug.
5. A room's `disabled` value on a day = its state at the end of that day (Q2). A room created and disabled before the
   first audit row is impossible (room.create is an audit row).
6. Room scope uses the live room's code and name; a deleted room cannot be picked (404), its seats still count in the
   org line on the days they existed (Q3).
7. Hotspots: no other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` (board checked); all files are new. SIM-098.2 (BACKLOG)
   will import the DTO from `src/lib/dashboard/seat-history.ts`.
8. Size: about 450 lines of production code and about 800 of tests; no split, because the replay, the read and the route
   are one testable unit.

Follow-ups (not in this ticket):
- Spec DSH-03 (line 1212) and D124 / OQ-91 name "layout save and AI generation" as seat-creating paths; they create no
  seats (SIM-120 impl-log line 24). Amend the spec text.
- Optional: add `roomId` to `seat.create` (addSeats, import) and deleteSeat's `seat.delete` meta (Q4).
- Optional: partial index `audit_log (org_id, created_at, id) where action = any(...)` if EXPLAIN shows a problem (Q6).
- Optional: per-org in-memory memo keyed by the latest audit row (architect Rec. 4).
- Optional: write audit `created_at` from `clock_timestamp()` for seat rows to close Assumption 3.

## Blocking questions
Merged from both consults. None blocks implementation: the plan implements every default below, so Status is READY;
Ming may override any of them before IMPLEMENT (an override changes only the noted part).
1. **Pre-SIM-120 fallbacks** (architect Q1). Should the replay also treat a bare `room.delete` as deleting that room's
   seats and `member.deactivate {released: true}` as emptying that member's seats? D124 chose OQ-91 (a) but does not
   forbid it; both are exact and idempotent, so post-SIM-120 per-seat rows become no-ops. **Default: yes** (accuracy
   only). Override "no" → drop two handlers and their tests.
2. **A day's value** (architect Q2, DB Q4, DB Q5). State at the end of the UTC+7 day; today's point is the live state
   "as of now"; a room disabled at the end of the day does not count that day. **Default: yes.** Alternative: the day's
   maximum, or "disabled at any time of the day".
3. **Per-room view and response shape** (architect Q3, DB Q6). One series per request (org, or one live room via
   `room=<uuid>`); deleted rooms cannot be picked and count only in the org line on the days they existed. **Default:
   yes** (architect). DB's alternative: org plus all rooms in one response.
4. **`roomId` in more audit meta** (architect Q4, DB Q2). Add `roomId` to `seat.create` (addSeats, import) and deleteSeat's
   `seat.delete` (DB also lists assign/replace/unassign and disable's unassign) now? **Default: no** (architect) — keep
   it as a follow-up; rooms are resolved by `meta.roomId` → live `seats.room_id` → room code at that time.
5. **"Approximate before SIM-120" note** in the response/chart (architect Q5). **Default: no** (with Q1 on, the known
   gaps are closed).
6. **New partial index** on `audit_log` (DB Q3). **Default: no** in v1; a follow-up migration (with plan approval) only
   if EXPLAIN on ~100k rows shows a problem.
(DB Q1 — "is SIM-120 fully merged, incl. layout save / AI generation" — is resolved: those paths create no seats; see
Specialist input, Rejected.)

## Split proposal
None.
