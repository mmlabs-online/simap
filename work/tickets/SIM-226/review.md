# Review — SIM-226

## Attempt 1 — 2026-12-17
Verdict: PASS

### Checks (run by reviewer)
Local Postgres 16 (system cluster), reached through a temporary local login role created for this run and dropped afterwards.
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 2496 files, no violations".
- `pnpm test` — exit 0, Test Files 987 passed | 1 skipped; Tests 10381 passed | 7 skipped.
- `pnpm build` — exit 0.
- `pnpm test:db` — exit 0, Test Files 89 passed (89), Tests 1445 passed (1445) (matches impl-log).
- `pnpm test:db src/server/presence/presence-schema.db.test.ts` — 11/11 passed.
- `pnpm schema:check` — exit 0, "schema check ok" (675 pass lines, incl. all new stage 9 / section 14a cases).
- `pnpm migrate:smoke` — exit 0, "migrate smoke ok".

### Acceptance criteria
- [x] Forward-only, expand-only; previous image passes its tests on the migrated schema — evidence: diff adds one new migration file, no applied migration edited, no app code under `src/` changed (only the new test file); whole `pnpm test:db` suite (current = previous image's server code: presence, rooms, disable, positions, music/chat/lottery) green on the migrated schema; schema-check "1 later run applies lobby_expand" pass.
- [x] Every existing presence row has `room_id` = its seat's room — evidence: schema-check "1 stage 9: presence rows before lobby_expand get room_id from their seat" (3 rows, 3 rooms, 2 orgs, inserted before the migration) and "14 no presence row with a seat has a room_id other than its seat's room", both pass.
- [x] Old code path (no `room_id`) gets the seat's room from the trigger — evidence: `presence-schema.db.test.ts` › "insert without room_id gets the seat's room", "update of seat_id only moves room_id to the new seat's room (R1 -> R2), and back", "checkIn, reopen in another room and moveSeat (current server code) write room_id" pass.
- [x] Mismatched `room_id` rejected by the composite FK — evidence: "insert with a mismatched room_id -> 23503 presence_seat_room_fkey", "update of seat_id and room_id to a mismatched pair -> 23503 presence_seat_room_fkey" pass.
- [x] Seat delete cascades; room delete cascades incl. seatless rows — evidence: "deleting a seat cascades its presence rows", "deleting a seatless room cascades its seatless presence rows" pass; schema-check "14 seat delete cascades presence" pass; existing `presence.db.test.ts` deleteRoom case green in the full suite.
- [x] Seatless row with valid `room_id` inserts; no app code writes one — evidence: "seatless row with a valid room_id inserts; the trigger leaves it unchanged" pass; grep: the only presence insert in app code is `src/server/presence/presence.ts:167` (no `room_id`, always a seat).

Ming verification after merge (not verified here; carry into the PR):
- The deploy applies `20261217120000_lobby_expand.sql` without a `lock_timeout` failure and check-in, move seat and check-out keep working on production.
- Optional: on production, `select count(*) from presence where seat_id is not null and room_id is null` returns 0.

### Issues
None.

Code review notes (no action):
- Trigger `db/migrations/20261217120000_lobby_expand.sql:27-43`: fill-only, org-scoped seat lookup, not security definer; a `select into` with no row sets `room_id` null, so an unknown/other-org seat is refused by `presence_seat_room_check` (23514), as Ming approved. The update branch fills only when the seat changes and the room is left as it was, so an explicit mismatched pair reaches the composite FK.
- Previous image: no app code updates `seats.room_id` (grep of `update seats` in `src/server/**`), so the composite FK without an ON UPDATE action cannot block existing writes; the reopen (`presence.ts:157`) and move (`presence.ts:423`) set `seat_id` and get the room from the trigger.
- R6: both new FKs carry `org_id`; the backfill joins on `org_id`.
- Scope: changed files match the plan's file list exactly (plus ticket workflow files); the one High path (`db/migrations/**`) was named in the plan and the plan was approved (ticket notes, batch 2026-12-17-4).
- The ticket brings the seat/room tie forward from the spec's contract step (spec §4 Presence); the plan flagged this under Assumptions and it is safe because the trigger fills `room_id` for every previous-image write.

### Rules (CLAUDE.md)
No violations found (R1: test file only under `src/server`; R2: new forward-only expand migration with README entry and rollback note; R4: in plan; R5: checks green, every AC has a DB or schema-check case; R6: org-scoped FKs and trigger lookup).

### Blockers from review agents
None at the time of this review (to be filled by the orchestrator from `security-review.md` if it reports any).

### Nits (do not block)
- `scripts/schema-check.mjs:478-486`: the stage 9 check runs its per-row queries with `Promise.all` on one `pg` client, which makes pg print the "client.query() when the client is already executing a query" deprecation warning. Other checks in the file already do this, so the warning may not be new; a sequential loop would avoid it.

### Follow-ups (out of scope)
- None.
