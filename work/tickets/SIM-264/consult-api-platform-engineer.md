## SIM-264 API consult

### Findings
1. **Never call `advance` or `pickMove` on a finished match** (contract, `src/lib/pet-battle/match.ts:4`). `giveUp` (`match.ts:155-165`) leaves the current round unresolved. A later `advance` would resolve it and append more rounds. That round may also hold a secret move.
2. `pickMove` refusals can carry overdue rounds or a result (`match.ts:5-8`, `129-137`). Persist and settle them before answering 409.
3. The DB does not stop a double outcome, such as a payout plus a refund (ticket line 46). The status check under the lock is the only guard.
4. `petOfStored` (`src/lib/character-look/resolve.ts:150`) returns a draw key, but the match needs the wardrobe item id. Take it from `parseStoredLookV2(members.pixel_look_v2).pet` and check `slot='pet'`.
5. `checkKioskReach` (`src/server/lottery/near.ts:24-68`) is reusable per room with an arena-shaped `Kiosk`. `findKiosk` (`kiosk.ts:19-38`) takes one per org, so the arena needs its own lookup by room, including the disabled flag.
6. `dispatchSignal` (`src/ui/checkin/useRoomEvents.ts:34-41`) ignores unknown kinds, so adding `battle` to `ROOM_SIGNAL_KINDS` (`src/lib/realtime/signal.ts:4`) is safe.
7. The lottery settles on the balance read detached (`src/app/api/points/me/route.ts:17`), so that response can be stale.

### Recommendations

**Routes** (all `withAuth` tier `user`, `no-store`):

| Route | Body | Success |
|---|---|---|
| `GET /api/pet-battles?roomId=` | | arena state (spectator map, SIM-266) |
| `GET /api/pet-battles/me` | | own live match or null, balance, cap left, pet |
| `GET /api/pet-battles/[id]` | | one match view |
| `POST /api/pet-battles` | `{requestId, roomId, stake}` | 201, replay 200 |
| `POST .../[id]/cancel` | | 200 |
| `POST .../[id]/accept` | `{requestId, expectedStake}` | 201, replay 200 |
| `POST .../[id]/moves` | `{round, move}` | 200 |
| `POST .../[id]/give-up` | | 200 |

`expectedStake` is optional hardening, since the stake of a challenge never changes. Drop it if you want the body minimal.

**Shapes** (AC4). Build them in one pure whitelist function in `src/lib/pet-battle/view.ts`, never by spreading rows.
- Envelope: `{serverNow, battle: BattleView | null}`. The room read adds `arena: boolean`. Mutations return the same envelope.
- Everyone: `id, roomId, status, you: "challenger"|"opponent"|"spectator"`, `challenger`/`opponent` as `{memberId, name, petKey, hp}`, `expiresAt` (open only), `round: {no, opensAt, deadlineAt}` (running only), `past: [{no, moves, damage, resolvedAt}]` from rows with `resolved_at` set only, and `result: {outcome, winner, endedAt}`.
- Fighter and opponent also get: `stake`, `pot`, `yourMove` (current round), `opponentReady: boolean`, and `cookies: -stake | +stake | 0` when finished (the net: lost, won, returned).
- Spectator: `stake` only while `status = "open"` (AC4). No `pot`, `cookies`, `yourMove` or ready flags.
- A round left unresolved by give-up is never serialised, to either fighter's opponent or anyone else.
- D86 accounts have no member row and are always spectators.

**Visibility**
- The room read applies `roomInOrg` (`src/server/realtime/room.ts:7`, tier-aware), else 404.
- It returns the open or running match, or one that finished within a short `RESULT_LINGER_MS` (about 10 s), so the winner line can show without a public match list (GAM-12).
- Fighters read `[id]` regardless of where they are or whether the room is disabled (AC6).
- Non-fighters get 404 on `[id]` unless the room is visible and the match is live or lingering.

**Refusal order** (AC1). Validation gives 400 `invalid_request` first.
- **Open:**
  1. 422 `not_allowed` (D86).
  2. Replay by `(challenger, open_request_id)`.
  3. 409 `points_off`, `battles_off`, `no_arena`.
  4. 409 `not_checked_in`, then 422 `not_checked_in_here`, `too_far`.
  5. 422 `no_pet`.
  6. 409 `already_in_battle`, `arena_busy`.
  7. 422 `stake_limit`, `daily_stake_limit` (with `remaining`), `not_enough_points`.
- **Accept:**
  1. `not_allowed`.
  2. Replay by `(opponent, accept_request_id)`.
  3. 404 `not_found`, 422 `own_challenge`, 409 `challenge_gone`.
  4. The same switch, reach, pet, `already_in_battle`, limit and balance gates for the accepter.
  5. Recheck of the challenger. On failure, set `cancelled`, commit, signal, and answer 409 `challenge_gone`.
- Checking the accepter first means an ineligible member cannot cancel someone's challenge. The recheck cancellation is the one spec-mandated write before a 409, and is allowed by R7.
- A `removal_requested_at` or `left_org_at` caller should be refused as gifts does (`gifts.ts:51-52`, `member_not_assignable`).
- **Moves:** 404 for a non-fighter; 409 `already_picked` or `round_closed` (also for a match that is not running).
- **Cancel:** non-challenger 422 `not_allowed`; already cancelled or expired 200; running or finished 409 `challenge_gone`.

**Idempotency** (AC7)
- Replay runs before every gate and returns the match in its current state.
- A `requestId` reused for a different room or match: return the first result for open (D168); 409 `not_allowed` for accept.
- Moves are keyed by match, round and side. On a finished match, compare the stored move directly (same: 200; different: `already_picked`; none: `round_closed`).
- Give-up and cancel are idempotent by status. If overdue rounds already decided the match, give-up returns that result with 200.

**Locking and settlement** (AC2, AC3)
- Use one per-org advisory lock `simap.pet_battle:<org>` for all battle writes, like `settle.ts:28-45`. Volume is tiny and this removes match-to-match lock ordering.
- Then take both members `for no key update` in id order (`music-charge.ts:37`), then read balances.
- Retry the whole transaction once on 40P01. `sync.ts:123-124` locks all members unordered, and ledger inserts also take FK share locks.
- Map the 23505 constraints as backstops: fighters key to `already_in_battle`, room live key to `arena_busy`, request keys to replay.
- Insert round 1 (`firstRound`) at acceptance.
- Finish with `update ... where status='running' returning`, then ledger rows from the locked row, asserting `inserted` as `gifts.ts:161` does.
- Daily cap: the sum over either side of started matches on the UTC+7 date, excluding finished `draw` and `void`.

**Overdue resolution** (AC5)
- `settleBattlesDue(pool, scope)` starts with an unlocked probe: running matches with a passed unresolved deadline, and open challenges older than 120 s.
- If anything is due, lock and process all of them, including rows that block opening or accepting (ticket line 48).
- Call it at the start of every battle route and in `GET /api/points/me`. I suggest awaiting it there inside try/catch, so the returned balance includes the payout.
- A settle failure never fails a read. Log the SQLSTATE only (`settle.ts:379-386`).
- For mutations, settle in its own committed transaction before the action, so a later rollback cannot lose it.

**Clock and signals**
- Take one `now` from `date_trunc('milliseconds', clock_timestamp())` after acquiring the lock, and use it for `started_at`, `advance` and `pickMove`.
- Return `serverNow` everywhere; clients reuse `src/lib/lottery/clock.ts`.
- `notifyRoom(..., "battle")` on every state change, including the first pick (it drives "Ready") and lazy resolution.
- SIM-265 and SIM-266 must also refetch at `deadlineAt` and `expiresAt`: with no scheduler, silence emits no signal.

**Tests** (AC4, AC6): view tests per viewer including the give-up round; finished-match replay; refusal order; switch-off during a match; deadlock retry.

### Risks
- PRE-09 positions live in process memory. After a restart the challenger recheck falls back to the seat spot and may wrongly cancel a challenge.
- `checkKioskReach` needs the challenger's tier. Do not read `members.tier` (R6, D127). Pass the accepter's: the arena room is already known to be enabled.
- A fighter who leaves the room gets no room signal, so the SIM-265 sheet needs the 2 s poll whenever it is not subscribed to the arena's room.
- Two-second polling by fighters also drives settlement, so keep the probe cheap.

### Open questions
- Should an open challenge be hidden or cancelled when the arena is removed or battles are switched off? Recommendation: leave it to expire, refuse acceptance, and have the room read hide it when there is no arena.
- Is `member_not_assignable` acceptable for a member who has left or requested removal? GAM-09 lists no code for it.
- Cancel on a sheet closed before the open response arrives has no id to use. Is the 2-minute expiry an acceptable fallback?

Files are under `/home/user/simap/`; the ticket is `/home/user/simap/work/tickets/SIM-264/ticket.md`.
