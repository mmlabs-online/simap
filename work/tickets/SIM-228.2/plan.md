Status: READY

# Plan — SIM-228.2: Lobby API part 2: move room, provider lobby fallback, kiosk spawn fallback

Batch-round questions are listed under *Blocking questions*. Each has a default, and the plan is written to those
defaults, so the status stays READY. The gate is `plan-approval` because the ticket is P1; no file in this plan is a
High path.

## Scope summary
- docs/spec-v1.md PRE-16 *Move room* (lines 2513-2522):
  - "While checked in, the member moves the check-in from a lobby to a room where they have a seat (lowest seat code,
    D77), from a seat room to a lobby, or from one lobby to another (OQ-286), without checking out: the row keeps its
    checked-in at and source, its room (and seat) change, and no points are paid again. One active check-in stays the
    rule; a move from one seat room to another seat room is still 409 `already_checked_in`."
  - "Refusals: no active check-in 409 `not_checked_in`; a non-lobby target where the member has no seat 422
    `no_seat_in_room`; a disabled target 422 `room_disabled`; a lobby target with no free tile 409 `lobby_no_space`.
    Moving to the room of the active check-in returns 200 and writes nothing (idempotent, R7). Every move is audited."
  - "A move clears the member's PRE-09 position and sit spot; the character walks out of the old room and walks in to
    the new one for every viewer (room signals, D93)…"
- PRE-16 *On the map* (2528): "With no position (just checked in, position cleared, layout change, server restart) a
  lobby member is drawn at that spawn tile instead of a seat." The kiosk-reach fallback applies this on the server.
- PRE-16 *Entry points* (2540): "Provider check-in (PRE-04) of a seatless member goes to the default lobby (OQ-281)."
- PRE-04 (1881-1883): "A provider check-in counts exactly like a self check-in, with source `provider`. If the member
  is already checked in, nothing changes (first source wins). A member with no seat is checked in to the org's default
  lobby (first open lobby by room code); with no open lobby the check-in is skipped as before."
- PRE-03 (1873-1875): "…a reopen (D81) or move never pays again. … a move room (PRE-16) never pays."
- §4 Room position (165): the position is "cleared on … move room (PRE-16)".
- OQ-282: no headcount cap. OQ-289: `lobby_no_space` means only "a lobby with no door and no free walkable tile". It
  is never a headcount.
- D77 (decisions.md:84): "default: lowest seat code". As in SIM-228 (plan.md:208-211), this follows `lowestSeat`, which
  orders by `seq`. Seat codes are `formatSeatCode(roomCode, seq)`, so seq order is the numeric code order.
- Ticket note from Ming: a provider "seatless member" means a member with no seat anywhere in the org.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A lobby member moves to their seat room (lowest seat) and back without checking out. `checked_in_at` and source do not change, no ledger row is written, and each move writes one audit entry. | `move-room.db.test.ts` › M1, M2, M3 |
| 2 | Every refusal returns its code and status. No 401/403 comes after the auth wrapper (R7). Moving to the current room writes nothing. | `rules.test.ts` › decideMoveRoom (order); `move-room.db.test.ts` › M4-M9; `room/route.test.ts` (status mapping; 401 only when there is no token, and then the service is not called) |
| 3 | Concurrent moves of two members across the same two rooms do not deadlock. | `move-room.db.test.ts` › M10 (both orders, 10 iterations, every call resolves `ok`, no 40P01) |
| 4 | A provider check-in of a member with no seat lands in the default lobby, or is skipped when there is no open lobby. A member with seats elsewhere stays `skip_no_seat`. | `provider-lobby.db.test.ts` › P1-P6; the existing `presence.db.test.ts:434` still passes |
| 5 | Kiosk reach for a lobby member with no stored position uses the spawn tile. | `lobby-read.db.test.ts` › K1 (near the spawn: ok; far from it: `too_far`); L9 updated |
| 6 | Every read and write is scoped by the token's `org` (R6). | M11 (another org's room: 404, nothing written); P7 (fallback ignores another org's lobby); code review: every new query goes through `orgQuery` with `org_id = $1` |

`pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` and `pnpm test:db` must all be
green.

## Ming verification after merge
None. There is no UI in this ticket; the "Move here" button is SIM-229.1/229.2.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/presence/rules.ts` | Add `decideMoveRoom` and `decideProviderTarget`. Change `decideProviderCheckIn`'s `lowestSeatId: string \| null` to `hasTarget: boolean` (:42-50). | Pure refusal order and provider precedence (rule 6) | no |
| `src/lib/presence/rules.test.ts` | Add unit tests for both new functions. Update the `decideProviderCheckIn` cases (:~100-110) to `hasTarget`. | R5 | no |
| `src/lib/validate/presence.ts` | `validateMoveRoom` = `only(body, "roomId")` (after :26) | Validation at the boundary | no |
| `src/lib/validate/presence.test.ts` | Extend with `validateMoveRoom` cases | R5 | no |
| `src/server/presence/presence.ts` | New `moveRoom()`. Provider lobby branch and fallback in `applyProviderCheckIn` (:340-420). `seatAnywhere` and `firstOpenLobby` helpers. | Core of the ticket | no |
| `src/app/api/me/presence/room/route.ts` (new) | `PUT` handler | New endpoint | no |
| `src/app/api/me/presence/room/route.test.ts` (new) | Route unit test that mocks the service | R5/R7 | no |
| `src/server/lottery/near.ts` | Spawn-tile fallback for a seatless active row (:55-61) | AC5 | no |
| `src/ui/copy/audit.ts` | `"presence.move_room": "Moved a check-in to another room"` in `actions` (:27-36) | Audit page label | no |
| `src/server/presence/move-room.db.test.ts` (new) | M1-M11 | AC1-3, AC6 | no |
| `src/server/presence/provider-lobby.db.test.ts` (new) | P1-P7 | AC4, AC6 | no |
| `src/server/presence/lobby-read.db.test.ts` | Update L9 (:243-288), which now asserts the old "kiosk reach needs a stored position" rule. Add K1. | AC5. L9 encodes the behaviour this ticket changes. | no |

`src/server/presence/provider/index.ts` and `provider/config.ts` do not change: the outcome set is unchanged
(see Q1).

## Data model / migration
None. SIM-227/228 already added `presence.room_id`, the nullable `seat_id`, `rooms.lobby` and the composite FK.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| PUT | `/api/me/presence/room` | `{ "roomId": "<uuid>" }`, no other key | 200 `{ presence: MyPresenceDto }` (same shape as PUT/PATCH `/api/me/presence`), `Cache-Control: no-store` | 400 `invalid_request` (bad JSON, missing or extra key, non-canonical uuid); 401/403 only from `withAuth`; 404 `not_found` (target not in the token's org); 409 `not_checked_in`; 409 `already_checked_in` + `room` (code of the current seat room, body as PUT :35-39); 409 `lobby_no_space`; 422 `room_disabled`; 422 `no_seat_in_room`; 422 `not_allowed` (D86 super-admin or no member row); 503 `unavailable` | `withAuth` tier `user` (every tier) |

The change is additive. `PATCH /api/me/presence` `{seatId}` and `moveSeat` (presence.ts:468-530) are unchanged.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `rules.test.ts` › decideMoveRoom: no active → refuse_not_checked_in, even when the target is missing or disabled | order |
| › same room → same, even when the target is disabled | Q3 default |
| › target missing → refuse_not_found; disabled → refuse_disabled (before the type checks) | order |
| › seat room → seat room → refuse_seat_to_seat, even when the member has no seat there | order (already_checked_in before no_seat_in_room) |
| › lobby → seat room → to_seat_room; seat room → lobby, lobby → lobby → to_lobby | OQ-286 |
| › decideProviderTarget: named lobby → named_lobby (even with seats elsewhere); seat in named room → named_seat; no seat there but a seat elsewhere → skip_no_seat; no seat anywhere → fallback_lobby | OQ-281 + Ming note |
| › decideProviderCheckIn with `hasTarget` (existing cases rewritten): active → skip_active; today row → skip_today_row; no target → skip_no_seat; target → insert | unchanged semantics |
| `validate/presence.test.ts` › validateMoveRoom: ok uuid; extra key, missing key, non-uuid, array, null → not ok | boundary |
| `room/route.test.ts` › 401 with no token, service not called; 400 on bad JSON, extra key or bad uuid, service not called; 200 `{presence}` no-store with scope, sub and access passed; 409 `already_checked_in` carries `room`; 409/422/404 pass through; 503 with no pool | R7, contract |
| `move-room.db.test.ts` › M1 lobby → seat room: lands on the lowest seq of two seats (created seq 2 then seq 1 → seq 1); `room_id` and `seat_id` set; `checked_in_at`, `source` and `status_key` unchanged; ledger count unchanged; one `presence.move_room` audit with meta `{from, to, fromSeat: null, toSeat}`. The `notifyRoom` signals are asserted by spying `pg_notify` via `LISTEN` on the channel, or by counting the payloads for both room ids. | AC1 |
| › M2 seat room → lobby: `seat_id` null, `room_id` lobby, same row id, same `checked_in_at` and source (start from a provider-source row to prove the source is kept); no ledger row; one audit | AC1 |
| › M3 lobby → lobby (both with a door) | OQ-286 |
| › M4 same room twice (re-send): the second call is 200, `updated_at` unchanged, exactly one audit row | AC2, R7 re-send |
| › M5 no active check-in → 409 `not_checked_in`, also with an unknown room id | AC2 |
| › M6 seat room → other seat room where the member has a seat → 409 `already_checked_in` with `room` = current code | AC2 |
| › M7 lobby → seat room with no seat of the member → 422 `no_seat_in_room`; nothing written | AC2 |
| › M8 target disabled (seat room or lobby) → 422 `room_disabled`; target lobby 1x1 filled by `plant.large` (as C5) → 409 `lobby_no_space`; nothing written | AC2, OQ-289 |
| › M9 `access = "super_admin"` and a sub with no member row → 422 `not_allowed`; no audit row from moveRoom | AC2, D86 |
| › M10 deadlock: A in lobby L1 → L2 while B in L2 → L1 with `Promise.all`, 10 rounds swapping back; also A lobby → R1 while B R1 → lobby. Every result is ok and no 40P01 is thrown. | AC3 |
| › M11 another org's room id → 404 `not_found`; nothing written in either org | AC6 |
| › M12 position: with a stored entry in the old room (deps store), after the move `store.get(org, oldRoom, member)` is null; a refused move leaves it in place | §4 clear rule |
| `provider-lobby.db.test.ts` › P1 member with no seat anywhere, named seat room → checked in to the first open lobby by code (lobbies "LB" and "LA" → "LA"), `seat_id` null, source provider, audit meta `seat: null, source: "provider"`, checkin ledger row | AC4 |
| › P2 disabled lobbies are skipped when choosing the first one; no open lobby → `skip_no_seat`, nothing written | AC4 |
| › P3 member with a seat in another room, named room without their seat → `skip_no_seat` even with an open lobby | AC4, Ming note |
| › P4 provider names a lobby → checked in there (also for a member who has seats) | ticket scope |
| › P5 first lobby has no spawn (1x1 `plant.large`) → `skip_no_seat`; with a named lobby that has no spawn → `skip_no_seat` | Q1, Q2 defaults |
| › P6 a seatless member already active in a lobby → `skip_active` and no layout read is needed (apply twice → one row, one audit) | first source wins |
| › P7 org B has an open lobby, org A has none → an org A seatless member is `skip_no_seat` | R6 |
| `lobby-read.db.test.ts` › K1 lobby member with no stored position: the kiosk next to the spawn tile → `ok`; the kiosk ≥ 3 tiles away from the spawn → `too_far`. The spawn is computed with `spawnTile(walkGrid(...), memberId)` in the test, or a 1-row lobby with a single free door tile pins it. | AC5 |
| › L9 rewritten: keep the lounge-gate part; the kiosk part moves to K1 (its "needs a stored position" claim is no longer true) | AC5 |

## Approach
1. **Rules (pure, `src/lib/presence/rules.ts`).**
   - `decideMoveRoom(i: { active: ActiveRef | null; activeLobby: boolean; roomId: string; target: { lobby: boolean; disabled: boolean } | null })`
     returns `"refuse_not_checked_in" | "same" | "refuse_not_found" | "refuse_disabled" | "refuse_seat_to_seat" | "to_seat_room" | "to_lobby"`.
     Order:
     1. no active;
     2. `active.roomId === roomId` → same;
     3. target null → not_found;
     4. disabled;
     5. `!activeLobby && !target.lobby` → seat_to_seat;
     6. `target.lobby` → to_lobby, else to_seat_room.
   - `decideProviderTarget(i: { namedLobby: boolean; lowestSeatId: string | null; seatAnywhere: boolean })`
     returns `"named_lobby" | "named_seat" | "fallback_lobby" | "skip_no_seat"`, in that order of precedence.
   - `decideProviderCheckIn`: replace `lowestSeatId` with `hasTarget: boolean`. The semantics stay the same.
2. **Validator.** `validateMoveRoom` in `src/lib/validate/presence.ts`, reusing `only()`.
3. **`moveRoom(db, scope, sub, roomId, now = new Date(), access = "member", positions: Positions = getPositions())`**
   in `presence.ts`, all inside `inTx`:
   1. If `access === "super_admin"` → Abort 422 `not_allowed`. Otherwise `lockOwnMember(c, scope, sub, false, true)`;
      null → 422 `not_allowed` (as lobby check-in, :229-232). This is the member lock (`for no key update`) and comes first.
   2. `active0 = loadActive(...)`.
   3. Lock the rooms in one statement:
      `select id, code, lobby, disabled_at is not null as disabled from rooms where org_id = $1 and id = any($2::uuid[]) order by id for share`.
      The ids are `[roomId]` plus `active0.room_id`, deduplicated.
   4. Re-read `active = active0 ? loadActive(...) : undefined`. This catches a system end (disable, unmark, delete, D82)
      that committed between step 2 and the lock. If the re-read active room is not among the locked rows, treat it as
      no active row.
   5. `decideMoveRoom`, then map the result:
      - `same` → return `toDto(active)` with no write, no audit and no signal;
      - `refuse_*` → Abort 409 `not_checked_in` / 404 `not_found` / 422 `room_disabled` / 409 `already_checked_in` (room = `active.room_code`).
   6. For `to_seat_room`: `lowestSeat(c, scope, roomId, memberId)` (seat `for share`, seq order); none → 422
      `no_seat_in_room`.
      For `to_lobby`: `lobbySpawn(c, scope, sub, roomId, memberId)`; null → 409 `lobby_no_space`. There is no
      headcount query (OQ-282).
   7. Write:
      `update presence set room_id = $3, seat_id = $4, updated_at = now() where org_id = $1 and id = $2 and checked_out_at is null returning id`.
      It sets **both** columns, so the trigger is skipped and the composite FK holds (database-optimizer). No rows →
      Abort 409 `not_checked_in`. `checked_in_at`, `source` and `status_key` are not touched, and `grantAuto` is not
      called.
   8. `writeAudit` `presence.move_room`, entity `presence`, entityId = the row id, meta
      `{ from: oldRoomCode, to: newRoomCode, fromSeat: active.seat_code, toSeat: seat?.code ?? null }`. The meta has no
      names or emails.
   9. `notifyRoom(old, "presence")` and `notifyRoom(new, "presence")`. They are distinct rooms; pg_notify is delivered
      on commit.
   10. Return `{ dto: toDto(loadActive(...)), fromRoomId }`.

   After `inTx` resolves ok with a move, clear the position (not inside the transaction):
   `const had = positions.store.get(org, fromRoomId, memberId) !== null; positions.store.clear(...); if (had) signalRoomLocal(org, fromRoomId, "positions")`.
   This mirrors `clearAndSignal` (server/positions/positions.ts:79-83). A rollback keeps the position. The public
   return type is `Result<MyPresenceDto>`.

   The lock order is member → rooms `for share` ordered by id in one statement → seat `for share` → presence write. This
   is the order the SIM-228 security review asked for (security-review.md:58).
4. **Route** `src/app/api/me/presence/room/route.ts`. Copy the PUT pattern of `src/app/api/me/presence/route.ts:25-46`:
   `readJson` → `validateMoveRoom` → pool → `moveRoom(pool, ctx.scope, ctx.sub, roomId, new Date(), ctx.access)`.
   `already_checked_in` gets the `{error:{code, room}}` body. Other refusals go through `apiError`. It has
   `dynamic = "force-dynamic"` and does not call the provider sync. R1: the route is the only entry into
   `src/server/**`. R7: every refusal is 404/409/422, all decided before the write.
5. **Provider** (`applyProviderCheckIn`, presence.ts:340-420):
   1. Add `lobby` to the named-room select (:369-375). The unknown and disabled outcomes are unchanged.
   2. `active` and `today_` as now.
   3. Resolve the target only when `!active && !today_`. This keeps a sync of an already active member cheap: no
      layout read.
      - `namedLobby` → target = named room; requires `lobbySpawn(c, scope, locked[0].sub, room.id, memberId)` (null →
        no target).
      - Otherwise `lowestSeat` in the named room; found → seat target.
      - Otherwise run `select exists(select 1 from seats where org_id = $1 and occupant_id = $2)`; true → no target.
      - Otherwise run `select id, code from rooms where org_id = $1 and lobby and disabled_at is null order by code limit 1 for share`;
        found and `lobbySpawn` not null → lobby target.

      `decideProviderTarget` encodes this precedence; the server evaluates it lazily in the same order.
   4. `decideProviderCheckIn({ active, todayRowExists, hasTarget })`.
   5. Insert with `writeCheckIn` (`roomId` = target room, `seatId` = seat or null, source `provider`). Audit meta
      `{room: targetCode, seat: seatCode ?? null, reopened: false, source: "provider", provider}` and
      `notifyRoom(targetRoom)`. The `grantAuto` calls stay exactly as at :404-415, with the same `when` guards.
   6. Lock note: the fallback lobby is a second room `for share` taken after the named room (not id-ordered). Share
      locks do not conflict with each other, and the room writers (`updateRoom`, disable, delete, layout save) take a
      single room `for update`, so there is no cycle. See *Assumptions*.
6. **Kiosk reach** (`near.ts:55-61`). When `!tile`, read `readLayoutRows(c, scope, sub, kiosk.roomId, tier)` once and
   build `walkGrid`.
   - `a.seat_id !== null`: use `spots[a.seat_id]`, as now.
   - Otherwise (a seatless active row, which `activeWhere` allows only in a lobby): `spawnTile(grid, memberId)` from
     `@/lib/presence/spawn`. This is the same deterministic tile the client draws.

   A null tile stays `too_far`. The module stays read-only and logs nothing. This uses the lib `spawnTile` directly
   instead of `lobbySpawn`, which reuses the one layout read (api-platform-engineer #9: "reuse the readLayoutRows
   result").
7. **Audit copy.** Add one entry to `auditCopy.actions` (D36).

Rules:
- R1: lib stays pure, and the route is the only api → server entry. Check with `pnpm check:layers`.
- R2: no schema change.
- R3: no config.
- R4: only the files listed.
- R5: unit and DB tests above.
- R6: every query uses `orgQuery` with `org_id = $1`; the tests cover it (M11, P7).
- R7: see step 4.

## Specialist input used
- api-platform-engineer:
  - Adopted:
    - #1 route and shape;
    - #2 order. Changed one thing: the rooms are locked before the same-room check, so one pure `decideMoveRoom` sees
      every input. A re-send only takes a share lock, which is harmless.
    - #3 write both columns, no points;
    - #4 audit meta `{from, to, fromSeat, toSeat}`;
    - #5 two signals;
    - #6 clear the position after commit;
    - #7 re-send test (M4);
    - #8 provider order, including "named lobby first" and the seat-anywhere check;
    - #9 kiosk fallback, using lib `spawnTile` on the already-read layout.
  - Open questions: no-space outcome → Q1; 404 code → `not_found` as `checkIn`; seq vs code → seq (SIM-228 answer).
  - "Skip rooms with no spawn when choosing the first open lobby" is not adopted by default → Q2.
- database-optimizer:
  - Adopted:
    - the separate update (not `writeCheckIn`);
    - set both columns;
    - member → rooms (one statement, `order by id`, `for share`) → seat lock;
    - `lobby_no_space` only from `lobbySpawn` null (no count);
    - no `grantAuto`;
    - the seat-anywhere guard;
    - the deadlock test with `Promise.all` over iterations;
    - a second-org test.
  - Order differs: not_checked_in → same → 404 → disabled. "Same room first" is the consult's own suggested answer to
    its third question (→ Q3).
  - The seat-occupant index risk: the `exists` query runs only for a member with no active row, no row today and no
    seat in the named room, so at most once per member per day, per pull. The implementer confirms an index on
    `seats(org_id, occupant_id)` or `(occupant_id)` exists and records it in impl-log. No migration is added in this
    ticket; a missing index becomes a follow-up.
- SIM-228 security-review follow-up (:58): the lock order and an explicit `room_id` are both met (steps 3 and 5).

## Assumptions
- **Re-read after the room lock** (step 3.4) is an addition to the consults. It guards against a system end committing
  between the first read and the lock. It costs one indexed query per move.
- **Spawn tile is a hint, not capacity** (api-platform-engineer risk): two members may land on the same tile. This is
  accepted by OQ-282 and the SIM-228 plan assumption.
- **Provider second room lock**: no code path holds one room `for update` while waiting on another room, so the
  named-room share lock followed by the lobby share lock cannot deadlock. The reviewer checks
  `rooms.ts`/`disable.ts`/`save.ts` for this.
- **Unknown or disabled named room** in a provider entry stays `unknown_room` / `skip_room_disabled`. There is no
  fallback to the lobby: OQ-281 covers only "no seat".
- **A seatless member with no member row or a deactivated member** is unchanged (`unknown_member` / `inactive_member`).
- **`not_allowed` for a missing member row on move room** follows lobby check-in (C6), not `moveSeat`'s
  `no_linked_member`. Such a caller has no check-in anyway.
- **Hotspots**: SIM-239 (IN_PROGRESS, Members invite) does not touch these files. SIM-229.1/229.2 (BACKLOG) will call
  the new route.

## Blocking questions
Batch-round questions. The plan uses each default, so the status stays READY.
1. **A provider entry with no space in the lobby.** This covers a lobby named by the provider, or the fallback lobby,
   when it has no door and no free tile. Should the outcome be `skip_no_seat` or a new outcome such as
   `skip_lobby_no_space`?
   - Default: `skip_no_seat`. The `ProviderOutcome` set does not change, and nothing in `provider/index.ts` changes.
2. **Fallback lobby when the first open lobby has no space.** Should the pick try only the first open lobby by code,
   or the next open lobby that has a spawn tile?
   - Default: only the first. The spec defines the default lobby as "first open lobby by room code", the same room the
     welcome card defaults to. With no space there → `skip_no_seat`.
3. **Same-room move vs a disabled room.** Should "same room" be checked before or after `room_disabled`?
   - Default: before. A re-send returns 200 with no write, as the spec's idempotency rule says. Disabling a room ends
     its check-ins in the same transaction, so the case practically cannot occur under the locks.

## Split proposal
None. Estimate: about 220 code lines (presence.ts ~140, rules ~30, route ~40, near ~10, validator and copy ~5) plus
tests. One implement/review cycle.
