# Review — SIM-228.2

## Attempt 1 — 2026-12-17
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0.
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 2522 files, no violations".
- `pnpm test` — exit 0; Test Files 995 passed | 1 skipped (996); Tests 10474 passed | 7 skipped (10481). Matches impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db` (local Postgres 16, temporary superuser role, dropped and cluster stopped afterwards) — exit 0; Test Files 95 passed (95); Tests 1511 passed (1511). Matches impl-log.

### Acceptance criteria
- [x] A lobby member moves to their seat room (lowest seat) and back without checking out; `checked_in_at` and source unchanged; no ledger row; one audit entry per move — evidence: `move-room.db.test.ts` M1 (lowest seq of two seats -> R1-01, provider source and status kept, ledger count unchanged, one `presence.move_room` audit with `{from,to,fromSeat,toSeat}`, LISTEN sees both room ids), M2 (seat room -> lobby, same row id), M3 (lobby -> lobby); all green.
- [x] Every refusal returns its code and status; never 401/403 after the auth wrapper (R7); moving to the current room writes nothing — evidence: `rules.test.ts` decideMoveRoom (order), `move-room.db.test.ts` M4 (re-send: `updated_at` and audit count unchanged), M5-M9, `room/route.test.ts` (401 only with no token and service not called; 400 before service; 404/409/422 pass-through; 409 `already_checked_in` carries `room`; 503). `presence.ts` moveRoom refusals are all thrown before the update; the only post-update refusal (no row) is 409 and rolls back.
- [x] Concurrent moves of two members across the same two rooms do not deadlock — evidence: M10 (lobby<->lobby and lobby<->seat room, 10 rounds each with `Promise.all`, every result ok). Lock order member -> rooms `for share` ordered by id in one statement -> seat `for share` -> presence row; checked against `rooms/disable.ts` (actor `for key share`, room `for update`, seats), `layout/save.ts` and `rooms.ts` lock comments: no cycle.
- [x] A provider check-in of a member with no seat lands in the default lobby, or is skipped with no open lobby; a member with seats elsewhere stays `skip_no_seat` — evidence: `provider-lobby.db.test.ts` P1 (LA before LB, seat null, source provider, audit meta, one checkin ledger row), P2, P3, P4, P5, P6; existing `presence.db.test.ts` still green in the full run.
- [x] Kiosk reach for a lobby member with no stored position uses the spawn tile — evidence: `lobby-read.db.test.ts` K1 (kiosk at the spawn tile -> ok; 3 tiles away -> `too_far`); `near.ts:56-63` uses `spawnTile(grid, memberId)` on the already-read layout; L9 trimmed to the lounge-gate part as planned.
- [x] All reads and writes scoped by the token's `org` (R6) — evidence: M11 (other org's seat room and lobby -> 404, no audit in either org), P7; every new query is `orgQuery` with `org_id = $1` (rooms lock, presence update, seat-anywhere exists, fallback lobby).

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: route is the only api -> server entry, `check:layers` green; lib changes are pure. R2: no schema change. R3: no config. R4: every changed file is in the plan's file list; no out-of-plan files. R5: green checks, new logic has unit and DB tests. R6/R7: see AC6/AC2. D36: audit label added in `src/ui/copy/audit.ts`.

### Blockers from review agents
None. `security-review.md` attempt 1 has no blocker or high finding; its three notes are informational.

### Nits (do not block)
- `src/server/presence/presence.ts` moveRoom update (`update presence set room_id = $3 ...`): could add `and member_id = <memberId>` as defence in depth (security-review note); safe today because the id comes from the member-scoped `loadActive` under the member lock.
- `lowestSeat` with `limit 1 for share` can return no row if the lowest seat is reassigned while the move waits, giving a spurious 422 `no_seat_in_room` even when the member holds another seat there. Rare, fails closed, pre-existing pattern from SIM-228.

### Follow-ups (out of scope)
- Consider the `lowestSeat` `limit 1 for share` edge above for all callers (check-in, provider, move room).
