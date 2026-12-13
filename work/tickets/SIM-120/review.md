## Attempt 1 — 2026-12-13
Verdict: PASS

### Checks (run by reviewer)
Windows machine, Node 22 via fnm. Every local failure below was checked as environmental and unrelated to the diff.
- `pnpm format:check` — could not run: oxfmt fails with "Cannot find native binding" (optional native dependency
  missing on this machine). Added lines checked by hand; the only lines over 100 chars are `it(...)` titles and one
  SQL string literal, which the formatter leaves as they are (repo style). CI must be green.
- `pnpm typecheck` — exit 2, only TS2305/TS1261/TS1149 in `src/ui/announcements/*` (`OfficeScene.tsx` vs
  `officeScene.ts`; both names exist in `git ls-tree origin/main`, so they collide on a case-insensitive FS). No error in
  the changed files. `pnpm check:layers` — "2268 files, no violations".
- `pnpm test` — 15 failed | 9245 passed | 12 skipped. 14 failures in `src/ui/announcements/*` (same casing collision),
  plus 1 in `src/server/realtime/stream.test.ts` ("closes at 60 min…", timed out after 5000ms; it fails in isolation too;
  neither `stream.ts` nor its test imports a changed file). The diff touches no `src/ui` or `src/server/realtime` file.
  Changed areas on their own: `vitest run src/server/rooms src/server/members` all pass (94/94 outside the stream test).
- `pnpm build` — EPERM unlinking `.next\node_modules\pg-…` (Windows file lock) before compiling; environmental. CI must
  be green.
- `pnpm test:db` — not run (no local Postgres). The new DB tests were read against `src/test/db/fixtures.ts`
  (`addRoom`, `addSeat` code format `<room>-NN`), the local helpers (`seedOccupied`, `world()`, `occupiedRoom()`,
  `audits`, `auditCount`) and the schema triggers (`seats_primary_owner_trg`, `seats_occupant_room_enabled_trg`). No
  mismatch found. CI runs them on the PR and must be green before merge.

### Acceptance criteria
- [x] Each listed path writes exactly one matching `seat.*` row per affected seat in the same transaction — evidence:
  `src/server/rooms/rooms.ts:328-352` (`seat.release` per `occupied` row, `seat.delete` per locked seat, inside `inTx`
  after `room.delete`, before notifications); `src/server/members/manage.ts:539-554` (`seat.release` per `released`
  row, empty unless `decision === "release"`; also reached by `requestMemberRemoval` at manage.ts:576). Unit tests pass:
  `rooms.test.ts › forced delete: room.delete first, then seat.release…` (actions, entity ids, meta, all before
  `commit`), `manage.test.ts › release: one seat.release per released seat…`. DB tests (CI): `rooms.db.test.ts › forced
  delete writes one seat.release per occupied seat and one seat.delete per seat`, `› plain delete of a room with free
  seats…`, the zero-row assertions on the refused delete; `manage.db.test.ts › deactivate with release writes one
  seat.release per released seat`, zero-row assertions on the refused/no-seat paths, removal path count = 1;
  `disable.db.test.ts › one seat.unassign per released seat…` (room disable, no code change, plan default 1). Layout
  save / AI generation create or delete no seats (only `insert into seats` / `delete from seats` writers are `addSeats`,
  `deleteSeat`, `deleteRoom`); the existing `layout.db.test.ts` exact-one-row test covers it.
- [x] Existing room/member audit rows are unchanged — evidence: the `room.delete` and `member.deactivate` `writeAudit`
  calls are byte-identical in the diff; existing assertions are not edited (only the lock-query string in
  `rooms.test.ts:340,437`, which the plan names). `rooms.test.ts` / `manage.test.ts` pass.
- [x] Tests cover every listed path — evidence: the tests above (room delete forced + plain + refused, member
  deactivation release + non-release + removal, room disable, layout save existing).

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: server-only files, no new imports. R6: every new write goes through `writeAudit` → `orgQuery`
with the scope org; the meta holds only seat/room ids and codes and the member uuid, as existing rows do. R7: no new
auth codes; the refused delete aborts before any write. R2: no schema change (`audit_log.entity_id` has no FK, so the
ids of deleted seats are fine). R4: the changed files match the plan's file list exactly. R5: new logic has unit and DB
tests.

### Blockers from review agents
None. `security-review.md` attempt 1 (security-ai-generated-code-auditor): no 🔴, no 🟡; all findings 🟢.

### Nits (do not block)
- `rooms.db.test.ts:266-272`: the `rows` helper sorts with `order by entity_id`, and then the test sorts again in JS;
  one of the two is enough.
- `manage.db.test.ts:171-172`: two extra queries to read the seat's code and room_id; `world()` could return them,
  but that would change a shared fixture, so leaving it is fine.

### Follow-ups (out of scope)
- Spec DSH-03 / OQ-91 still list "layout save and AI generation" as seat-creating paths; they create no seats. Raise a
  spec amendment or a `debt` issue (impl-log Handoff note).
- DSH-03 rebuild: rows from one transaction share `created_at` and have random ids. A forced delete of an occupied seat
  gives `seat.release` + `seat.delete`, so the rebuild must not depend on the order within one transaction. Room
  disable writes `seat.unassign` (reason `room_disabled`), not `seat.release`.
