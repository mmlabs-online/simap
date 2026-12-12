Status: READY

# Plan — SIM-120: Write per-seat `seat.*` audit rows on every seat-changing path

## Scope summary
- `docs/spec-v1.md` DSH-03 (lines 1027-1032): "The history is rebuilt from the audit log ... from the seat actions
  `seat.create`, `seat.delete`, `seat.assign`, `seat.unassign`, `seat.release` and `seat.replace`. ... From now on every
  path that creates, deletes, fills or empties a seat writes per-seat `seat.*` rows (layout save and AI generation,
  forced room delete, member deactivation with release, ROO-04 import, room disable), so the history is exact from then
  on; before that it stays approximate (D124)."
- `docs/spec-v1.md` SYS-03 (line 1057): "Every change writes an audit row in the same transaction: actor `sub`, action,
  entity, id, small meta. The row holds no secrets and no tokens."
- OQ-91 / D124 (spec line 3141, answered 2026-12-03): "(a) those paths also write per-seat `seat.*` rows from now on
  (history before that stays approximate)".
- Ticket scope: forced room delete → `seat.delete` per seat and `seat.release` per occupied seat, besides `room.delete`;
  member deactivation with release → `seat.release` per released seat, besides `member.deactivate`; room disable → one
  row per released seat; layout save / AI generation → `seat.create` / `seat.delete` per seat created or deleted; same
  transaction; meta holds seat id/code and room id.

**What the code actually needs (verified, see consult):**
- Layout save (`src/server/layout/save.ts`) and AI generation (`src/server/layout-ai/**`) create and delete **no** seats.
  The only `insert into seats` / `delete from seats` in production code are `addSeats` (`src/server/seats/seats.ts:396`,
  already writes `seat.create` per seat at :402-410), `deleteSeat` (`seats.ts:446`, already writes `seat.delete` at
  :456) and `deleteRoom` (`src/server/rooms/rooms.ts:313`). The OQ-91 premise for layout save no longer holds → no code
  change; the existing test `layout.db.test.ts:573` already asserts a save writes exactly one audit row
  (`room.layout_save`), i.e. zero `seat.*` rows.
- Room disable (`src/server/rooms/disable.ts:129-142`) already writes one row per released seat, action `seat.unassign`,
  meta `{code, memberId: null, previousOccupantId, reason: "room_disabled"}`. DSH-03 reads `seat.unassign`, so the
  requirement is met; AC2 ("existing rows unchanged") forbids renaming it to `seat.release`. No code change; add a test.
- Genuinely missing: `deleteRoom` (rooms.ts:270-347) and `deactivateLocked` with `decision === "release"`
  (`src/server/members/manage.ts:432-547`, also reached by `requestMemberRemoval` at :560).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Each listed path writes exactly one matching `seat.*` row per affected seat in the same transaction | `pnpm test:db` (CI): `rooms.db.test.ts › forced delete writes one seat.release per occupied seat and one seat.delete per seat`, `rooms.db.test.ts › plain delete of a room with free seats writes one seat.delete per seat and no seat.release`, `manage.db.test.ts › deactivate with release writes one seat.release per released seat`, `manage.db.test.ts › requestMemberRemoval writes seat.release for the released seat`, `disable.db.test.ts › one seat.unassign per released seat with entity id and reason room_disabled`, existing `layout.db.test.ts:573` (save writes only `room.layout_save`). Same transaction: `rooms.test.ts` / `manage.test.ts` order tests show the inserts between `begin` and `commit`; the existing rollback tests still pass |
| 2 | Existing room/member audit rows are unchanged | Existing assertions stay green unedited: `rooms.db.test.ts:242-254` (`room.delete` meta), `manage.db.test.ts:147-156` (`member.deactivate` meta), `disable.db.test.ts:137-153` (`room.disable`, `seat.unassign` counts), `rooms.test.ts:351-358` |
| 3 | Tests cover every listed path | Test table below; `pnpm test` and `pnpm test:db` green |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/rooms/rooms.ts` | `deleteRoom` (270-347): lock query at 282 becomes `select id, code from seats where org_id = $1 and room_id = $2 order by id for update` and its rows are kept; after the existing `room.delete` `writeAudit` (315-327) and before `writeNotifications` (328), write `seat.release` per `occupied` row, then `seat.delete` per locked seat | Forced (and plain) room delete must emit per-seat rows | No |
| `src/server/members/manage.ts` | `deactivateLocked`: add `s.room_id` to the end of the `released` select (439, keep the `select s.id, s.code, r.code as room_code` prefix); after the `member.deactivate` `writeAudit` (525-538) and before `writeNotifications` (540), write one `seat.release` per `released` row | Member deactivation with release must emit per-seat rows | No |
| `src/server/rooms/rooms.test.ts` | Update the lock-query string at 339-341 and the `startsWith("select id from seats")` at 393 to the new query; add one unit test for the audit sequence | Lock query text changes; new logic needs a test (R5) | No |
| `src/server/members/manage.test.ts` | Add one unit test for `seat.release` rows and their position | R5 | No |
| `src/server/rooms/rooms.db.test.ts` | Two new tests in `describe("case 4: delete")` | AC1, AC3 | No |
| `src/server/members/manage.db.test.ts` | Two new tests (release path, removal path) plus a zero-row assertion for the non-release path | AC1, AC3 | No |
| `src/server/rooms/disable.db.test.ts` | One new test asserting per-seat `seat.unassign` rows (entity id, reason) with two occupied seats | AC3 (room disable path, no code change) | No |

No file matches a High path in `.claude/loop.config.md` (no migration, no auth/config, no deploy files).

## Data model / migration
None. `audit_log` (`db/migrations/20261120150000_init.sql:209`) already has `entity_id uuid null` with no FK, so rows for
deleted seats are fine.

## API contract
None. No endpoint, request or response change; no new 401/403 (R7: all new writes are inside the existing transaction,
after the auth wrapper).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `rooms.test.ts › forced delete: room.delete first, then seat.release per occupied seat, then seat.delete per seat, before notifications and COMMIT` (mock lock query returns two seats `s1`,`s2`; occupied read returns `s1` with an occupant) | Order and actions `["room.delete","seat.release","seat.delete","seat.delete"]`, entity ids, meta shapes; all before `commit` |
| `rooms.test.ts` existing tests (updated lock string only) | Lock order unchanged (room → seats → impact) |
| `manage.test.ts › release: one seat.release per released seat, after member.deactivate and before notifications` (mock `select s.id, s.code, r.code as room_code...` returns two seats) | Actions order, meta `{code, room, roomId, previousOccupantId, reason}` |
| `manage.test.ts` existing `lock order` test unchanged | First `insert into audit_log` still after `update members` (seat rows come after `member.deactivate`) |
| `rooms.db.test.ts › forced delete writes one seat.release per occupied seat and one seat.delete per seat` (seed via `seedOccupied` + one free seat, force) | 2 `seat.delete` (entity ids = both seat ids), 1 `seat.release` (entity id = occupied seat, meta `previousOccupantId` = member), still 1 `room.delete` |
| `rooms.db.test.ts › plain delete of a room with free seats writes one seat.delete per seat and no seat.release` | Non-forced delete path also emits `seat.delete` (see Assumptions 1) |
| `rooms.db.test.ts` existing `plain delete with an occupant -> 409` + one added assertion: `auditCount(a.orgId, "seat.delete")` is 0 | Refusal writes no seat rows (rollback) |
| `manage.db.test.ts › deactivate with release writes one seat.release per released seat` (use `world()`; target holds `w.seat`) | 1 `seat.release`, entity id `w.seat`, meta `{code: "C1-01"-style code, room: "C1", roomId, previousOccupantId: w.target, reason: "member_deactivated"}`; no row for `w.otherSeat`; `member.deactivate` meta unchanged |
| `manage.db.test.ts › deactivate without release on an empty member writes no seat.release` (or add the assertion to the existing test at 185) | Non-release / noop paths write none |
| `manage.db.test.ts › requestMemberRemoval writes seat.release for the released seat` (or one assertion added to the test at 635) | Removal step 2 path |
| `disable.db.test.ts › one seat.unassign per released seat with entity id and reason room_disabled` (occupy two seats, disable) | Room disable path: 2 rows, entity ids = the two seats, `reason: "room_disabled"` |

Use the existing helpers: `auditCount` (`rooms.db.test.ts:48`, `disable.db.test.ts`), `audits` (`manage.db.test.ts:48`;
extend its select with `entity_id` only in a new local helper, do not change the shared one's shape if other tests
compare its rows with `toEqual`).

## Approach
1. `deleteRoom` (`rooms.ts`):
   - Line 282: change to `select id, code from seats where org_id = $1 and room_id = $2 order by id for update` and keep
     `const { rows: seats } = ...` typed `{ id: string; code: string }`. Lock order is unchanged (room, then seats in id
     order; comment at 254-269 still holds).
   - After the `room.delete` audit (keep it byte-identical, AC2), loop `occupied` (already read at 290-295 before the
     writes): `writeAudit(c, scope, { actorSub, action: "seat.release", entity: "seat", entityId: s.id, meta: { code:
     s.code, room: room.code, roomId: id, previousOccupantId: s.occupant_id, reason: "room_deleted" } })`.
   - Then loop `seats`: `action: "seat.delete"`, `entityId: s.id`, `meta: { code: s.code, room: room.code, roomId: id,
     reason: "room_deleted" }`.
   - Rows are written whether or not `force` is set: a non-forced delete of a room with only free seats also deletes
     seats (Assumption 1). A refused delete aborts before any write, so it writes none.
2. `deactivateLocked` (`manage.ts`):
   - Select at 439: `select s.id, s.code, r.code as room_code, s.room_id from seats s ...`; type gains `room_id: string`.
   - After the `member.deactivate` audit (unchanged), loop `released`: `action: "seat.release"`, `entity: "seat"`,
     `entityId: s.id`, `meta: { code: s.code, room: s.room_code, roomId: s.room_id, previousOccupantId: id, reason:
     "member_deactivated" }`. `released` is empty unless `decision === "release"`, so `keep`/`noop`/refusals write none.
3. Keep the loops inline with per-row `writeAudit`, like `addSeats` and `disable.ts` (no new helper; R4).
4. No change to `save.ts`, `layout-ai/**` or `disable.ts`.
5. Rules: R1 (server-only files, no new imports across layers), R6 (`writeAudit` uses `orgQuery`, scope org only; meta
   holds ids and codes, member uuids as existing rows do — no names/emails), R7 (no new auth codes), R2 (no schema), R5
   (tests above). Run `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`,
   and `pnpm test:db` locally if a Postgres is up (else CI).

Estimated diff: ~40 lines production, ~180 lines tests.

## Specialist input used
`consult-api-platform-engineer.md`:
- Adopted: layout save creates/deletes no seats → no code change, rely on the existing exact-one-row test (recommendation 4;
  the extra negative test it suggests already exists at `layout.db.test.ts:573`, so none added, and no comment added to
  `save.ts` to keep the file list minimal).
- Adopted: room disable already writes `seat.unassign` per released seat → keep it (open question 1 default; AC2).
- Adopted: forced delete writes release then delete per seat with `reason: "room_deleted"`; reuse the lock query to get
  seat codes (recommendation 1). Changed: rows go after `room.delete` instead of before, so existing index-based unit
  tests keep `room.delete` at the same position; order inside one transaction is not observable anyway (`audit_log.id`
  is a random uuid and `created_at = now()` is identical).
- Adopted: member deactivation rows only for actually released seats; covers `requestMemberRemoval` (recommendation 2,
  open question 4).
- Rejected: a shared `writeSeatAudits` helper (recommendation 5) — three short loops, matches existing style.
- Added beyond the consult: `roomId` in meta (ticket: "meta holds seat id/code and room id"), and `seat.delete` rows on a
  non-forced delete of a room with free seats.

## Assumptions
1. "Forced room delete" in the ticket means "room delete": a plain delete of a room whose seats are all free also removes
   seats (`rooms.test.ts:401` "an empty room is deleted without force" with `seats: 2`), so D124 ("every path that ...
   deletes ... a seat") requires `seat.delete` rows there too. Reversible.
2. Same-transaction rows share `created_at` and have random uuid ids, so DSH-03's rebuild must not rely on intra-
   transaction order; a forced delete of an occupied seat yields `seat.release` + `seat.delete` (net: assigned −1,
   total −1). The implementer records this in the Handoff for the DSH-03 ticket.
3. The spec text in DSH-03 / OQ-91 still names "layout save and AI generation" as seat-creating paths. This ticket does
   not edit the spec; the implementer notes the mismatch in the Handoff so the orchestrator can raise a spec amendment
   (or a `debt` issue) when it pushes. If a future layout/AI path starts creating seats, it must write its own rows.
4. Hotspots: SIM-094 (same batch, PLANNING) reads `rooms.ts` (`createRoom`, `allocateSeatSeq`) and may edit near it;
   SIM-120 only touches `deleteRoom`. Expect a trivial rebase if both edit `rooms.ts`. No other open ticket
   (IN_PROGRESS/REVIEW/DONE) touches these files.
5. Meta key names follow existing rows: `code`, `room` (room code), `previousOccupantId`, `reason`; `roomId` is new.

## Blocking questions
None blocking. Reversible choices made with defaults (Ming may override in the batch approval round):
1. Room disable keeps `seat.unassign` (not `seat.release`) per released seat. Why: AC2 and DSH-03 already reads it.
   Default: keep, no code change.
2. Layout save / AI generation: no code change because they create/delete no seats. Default: as planned; note the spec
   wording in the Handoff (Assumption 3).
3. Plain (non-forced) room delete also writes `seat.delete` per seat. Default: yes (Assumption 1).

## Split proposal
None.
