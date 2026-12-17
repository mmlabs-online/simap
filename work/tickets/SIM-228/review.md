## Attempt 1 — 2026-12-17
Verdict: PASS

Reviewed against the approved split (ticket Notes, batch 2026-12-17-6): slice 1 = lobby flag, seat guards, unmark ends
check-ins, lobby check-in, spawn tile. Move room, provider lobby fallback and kiosk spawn fallback are SIM-228.2 and are
not judged here (ticket AC 3 and AC 6 are out of this slice).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 2518 files, no violations"
- `pnpm test` — exit 0, "Test Files 994 passed | 1 skipped (995); Tests 10458 passed | 7 skipped"
- `pnpm build` — exit 0
- `pnpm test:db` (local Postgres 16, temporary role) — first run: 92/93 files, 1486/1487 tests passed; the one failure
  was `disable.db.test.ts` › "moveSeat is refused with 422 room_disabled (raced disable, trigger bypassed)" with
  `permission denied to set parameter "session_replication_role"`, i.e. my temporary role was not a superuser
  (environment, not this diff). Re-run with a superuser role of `disable.db.test.ts`, `lobby-flag.db.test.ts` and
  `lobby-checkin.db.test.ts`: exit 0, "Test Files 3 passed (3); Tests 40 passed (40)". Consistent with impl-log
  (1487 tests passed). Role dropped, cluster stopped afterwards.

### Acceptance criteria
- [x] AC1 A seatless User checks in to an open lobby, active there with seat null; a second identical call returns 200
  and writes nothing — evidence: `src/server/presence/lobby-checkin.db.test.ts` C1 (DTO `seatId: null`, row
  `seat_id` null / `room_id` lobby, `getMyPresence` active, second call `toEqual(r)`, presence/audit/ledger counts
  unchanged), green. Logic: `src/server/presence/presence.ts:243` (`same` returns the DTO with no write).
- [x] AC2 Every slice-1 refusal returns its code and status, no 401/403 after the auth wrapper (R7) — evidence:
  C3 (409 `already_checked_in` {room} both ways), C4 (422 `room_disabled`), C5 (409 `lobby_no_space`, nothing
  written), C6 (422 `not_allowed` for super_admin and for no member row; seat room keeps 422 `no_linked_member`),
  C9 (404), F2 (409 `room_has_seats`), F4/F5 (422 `lobby_no_seats`), F6 (404). Grep of added lines in
  `src/server` and `src/app/api` for `40[13]`: no hit. Manager PATCH stays 422 `not_allowed` at
  `src/app/api/rooms/[id]/route.ts:16`. All refusals are thrown inside the transaction before any write.
- [—] AC3 Move room — moved to SIM-228.2 (approved split).
- [x] AC4 Marking a room with seats is refused; adding a seat to a lobby is refused on every seat write path —
  evidence: F2 (flag and audit unchanged); F4 `addSeats` (`src/server/seats/seats.ts:375`, no seat row,
  `seat_counter` 0); F5 layout save (`src/server/layout/save.ts:79`). ROO-04 import refuses existing codes
  (`src/server/rooms/import.ts:206`, `room_code_taken`) and only creates new rooms with the column default
  `lobby = false`; from-plan also creates a new room; F8 asserts a created room is not a lobby. The only `insert into
  seats` sites are `seats.ts:398` (guarded) and `import.ts:112` (new rooms only).
- [x] AC5 Unmarking, disabling or deleting a lobby ends its active check-ins with `system` in the same transaction —
  evidence: F3 (unmark: both rows `checked_out_by = 'system'`, reason `lobby_unmarked`, one `room.lobby` audit; done in
  `updateRoom`'s transaction at `src/server/rooms/rooms.ts:189` before the flag update); F7 (unforced delete, reason
  `room_deleted`); disable via existing `disable.ts:118` (`lobby-read.db.test.ts` L5 green in the full run).
- [—] AC6 Provider fallback — moved to SIM-228.2 (approved split).
- [x] AC7 All reads and writes scoped by the token's `org` (R6); another org's lobby is 404 — evidence: C9, F6; every
  new SQL statement goes through `orgQuery` with `org_id = $1` (rooms.ts seat-exists read, save.ts/seats.ts lock
  selects, presence.ts room select and insert/reopen, spawn via `readLayoutRows`).
- [x] AC8 (slice 1) Spawn tile deterministic: free door entry, else free walkable tile, else none — evidence:
  `src/lib/presence/spawn.test.ts` (5 cases) green; C5 (null tile gives 409); C11 (no headcount cap, OQ-282).

Ming verification after merge: none (plan: the manual dev check belongs to SIM-229.1).

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: `src/lib/presence/spawn.ts` imports lib only; `src/server/presence/spawn.ts` starts with `import "server-only"`;
  `check:layers` clean.
- R2/R3: no schema, migration or config change; no High path touched (`src/server/http/**`, `**/config.*`,
  migrations unchanged).
- R4: every changed file is in the plan's file list; `seats.test.ts` mock-prefix update is justified in impl-log.
- R6/R7: see AC7 and AC2.
- R5: new logic has unit tests (spawn, `decideLobbyCheckIn`, validator) and DB tests (F1-F8, C1-C11).

### Blockers from review agents
None.

### Nits (do not block)
- 💭 F3's plan title says "signals the room", but the test does not assert the `notifyRoom` signal (it comes from the
  shared `endWhere`, `src/server/presence/end.ts:56-58`, already covered for disable/delete).
- 💭 F8 tests `createRoom` only; import and from-plan rely on the same column default without a direct assertion.
- 💭 Behaviour change on the seat path: a `super_admin` access token is now treated as having no member row
  (`presence.ts:214-215`), so it gets 422 `no_linked_member` on a seat room even if a stale member row exists.
  `accessFromToken` (`src/lib/auth/tier.ts:50`) requires `org_roles` empty for the grant, so this matches D86 and
  the plan's assumption; noted for the PR description.
- 💭 impl-log lists `src/server/rooms/rooms.test.ts` as out-of-plan, but the plan already names it (fixture row).
- 💭 Running `pnpm test:db` locally needs a superuser role (`disable.db.test.ts` sets `session_replication_role`);
  the README says the role needs `create database` only. Pre-existing, not from this diff.

### Follow-ups (out of scope)
- SIM-228.2: Move room, provider lobby fallback, kiosk spawn fallback (approved split).
- `DeleteImpact` active check-ins count (rejected in plan; possible SIM-229.2).
- README `test:db` role requirement (superuser for `disable.db.test.ts`), see nit above.
