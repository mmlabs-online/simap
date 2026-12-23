<!-- Consult given on 2026-12-23 for the whole pet battle feature, before the tickets existed. -->

# Consult: pet arena (turn-based pet fights with cookie stakes)

Read-only consult. I ran no tests and no DB. "Verified" means I read it in code or in a migration. "Assumption" and "Proposal" are marked. All paths are under `/home/user/simap/`.

## Verdict
Feasible without a new stack or a worker. About 70% of the server shape already exists in SiLoteri and cookie gifts.
- **State:** keep match state in Postgres, not in process memory.
- **Clock:** advance the match lazily, on request.
- **Escrow:** debit both stakes in one transaction at **accept**.
- **SSE:** keep signals data-free.

**Spec conflict Ming must decide first.** `docs/spec-v1.md:2906-2909` says a cookie gift (D233) is "the one transfer between members". A winner-takes-pot stake is a second transfer, so it needs a new D-number and a PTS constraint amendment before any ticket. GAM so far is member against the system, not member against member.

## 1. Reuse (verified)

| Need | Reuse | Change |
|---|---|---|
| Proximity | `src/server/lottery/near.ts:24-68`, `src/lib/lottery/near.ts:4-35` | It uses only `roomId`, `tileX/Y`, `w`, `h`. Widen the `Kiosk` parameter type and move it to a neutral module. |
| Find the placed object | `src/server/lottery/kiosk.ts:19-54` | Take the sprite key as a parameter. |
| Lazy settlement | `src/server/lottery/settle.ts:355-396`, `src/app/api/lottery/route.ts:12-27` | Copy the pattern: unlocked "is it due?" read, then lock, then settle. A failure never fails the read. |
| Spend lock and balance | `src/server/points/music-charge.ts:37`, `src/server/points/balance.ts:25` | None |
| Ledger writer | `src/server/points/ledger.ts:41` | None. `inserted: false` is not proof of a replay (`:38-39`). |
| Transfer and replay pattern | `src/server/points/gifts.ts:56-190` | Request id = row id = ledger `ref`. |
| Room signal | `src/server/realtime/notify.ts:11` (`pg_notify` inside the transaction, delivered on commit) | Add kind `arena` in `src/lib/realtime/signal.ts:4` and a branch in `src/ui/checkin/useRoomEvents.ts:34`. |
| Client sync and server clock | `src/ui/gaming/lottery-sync.ts:21-147`, `src/lib/lottery/clock.ts` | Same boundary re-read. The 1000 ms margin and 15 s fallback poll are too slow; use about 200 ms and 2-3 s during a match. |
| Map UI | `KioskDisplay.tsx` and `KioskOverlay.tsx` in `src/ui/roomlayout/`, mounted at `RoomMap.tsx:843` and `:888` | Add an `arena` slot in `presenceView`. The kiosk slot is hardcoded, not generic. |
| Pet drawing | `src/lib/sprites/pet.ts:153` (`petOps`), `:182` (`petPoseOps`), `:233` (`zzzOps`) | None |

Do **not** copy the in-memory stores (positions, emotes, music). They are per process and lost on restart. That is fine for display, not for stakes.

## 2. Tables, ledger sources and R2

**Proposed tables** (all with `org_id`):
1. `arena_settings`: `enabled` (default false), `max_stake`. This is also the kill switch.
2. `arena_matches`
   - `id` = the challenger's request id
   - `room_id`, both member ids, a snapshot of both pets
   - `stake`, `status` (`waiting`, `active`, `finished`, `draw`, `expired`, `cancelled`)
   - `round_no`, `round_deadline_at`, both HP values, `winner`, timestamps
   - Partial unique index on `(org_id)` where status is `waiting` or `active`. With one arena per org, this also stops a member being in two matches.
3. `arena_moves`: primary key `(org_id, match_id, round_no, member_id)`; `move` is `attack`, `guard`, `special` or `none` (timeout).

Do not store a foreign key to the fixture. Every layout save deletes and reinserts all sprite fixtures (`src/server/layout/save.ts:220-228`), so fixture ids are not stable.

**Ledger sources:** `arena_stake` (−), `arena_payout` (+, the whole pot), `arena_refund` (+). `ref` = match id. The existing unique (org, member, source, ref) then allows one of each per member per match.

**Does the previous image break?**

| Change | Previous image keeps working? | Basis |
|---|---|---|
| Wider source and sign checks | Yes. It never writes the new sources. | Same expand as `db/migrations/20261221100000_cookie_gifts.sql:59-72` |
| New catalog item | Yes. It ignores the unknown row. | Documented in `20261216110000_lottery_schema.sql:6-9` |
| New signal kind | Yes. Unknown kinds are dropped. | `src/lib/validate/room-signal.ts:29`, `useRoomEvents.ts:24-31` |
| New notification kind, if any | Needs its own expand of `notifications_kind_check`. | Same gift migration, `:45-57` |

**The real hazard is rolling back after data exists:**
- **Earned totals go wrong.** "Earned" is computed by exclusion (`balance.ts:35`), so an older image counts payouts as earned. History is safe: unknown sources get a neutral label (`src/ui/points/history-format.ts:40-43`).
- **A placed arena disappears.** An older image drops it on read and deletes it at that room's next save (lottery migration header `:7-9`). Assumption: an editor tab still running the old bundle can do the same.
- **Mitigation:** ship the schema, `sources.ts` and the sprite registry entry **one release before** the first writer.

**Migration traps:**
- `map_items_seed` is a full-body replace. Start from the latest copy, `20261217200100_map_items_xmas.sql:20`. Backlog ticket SIM-255 (Tết decor) probably replaces it too, so do not run the two in parallel.
- `points_ledger_before_insert()` is also a full-body replace. Start from the gift migration `:75-95` and refuse reversal of all three arena sources.
- Add a partial unique index for one arena per org, and extend `src/server/layout/pg-error.ts:3-9`, which knows only the kiosk index.

**Leaderboards.** `SPEND_SOURCES` feeds both "not earned" and the top-spenders board (`sources.ts:32-49`, `balance.ts:7-10`), and that board subtracts only `music_refund` (`ranking.ts:51-57`). If `arena_stake` goes in there, two friends trading matches can top the board. Proposal: put all three arena sources in `NOT_EARNED_SOURCES` but keep them out of `SPEND_SQL`, which means splitting that list. The richest board uses raw balance, so it still moves, as it does for gifts.

## 3. Keeping the pending move hidden
- **SSE is already safe.** The payload is exactly `{org, room, kind}`, and the parser refuses anything else (`room-signal.ts:18-30`).
- **One read function** returns moves only where `round_no < match.round_no`, or the match is over. A player also gets their own pending pick, resolved from the token's `sub`. Spectators get none.
- **Never return the opponent's move** in the answer to a move POST unless that POST resolved the round.
- **One final pick per round.** The same pick again returns 200; a different one returns 409 `already_picked` and shows only the caller's own pick.
- **Do not signal the first pick.** Signal only on accept, round resolved and match end. This hides timing and halves the reads.
- Never log moves or put them in audit meta. Commit-reveal is not needed: the server draws nothing at random here.
- **Tests:** serialise the opponent's and a spectator's state while a pick is pending, and assert the move is absent.

## 4. Rounds and timeouts without a worker
**Verified:** there is no worker. The spec says so (`docs/spec-v1.md:3651-3659`); the server's recurring timers are in-memory sweeps (`positions.ts:163`, `emotes.ts:88`).

**Proposal:** a pure `advanceMatch(state, moves, now)` in `src/lib/arena/`, run under the match row lock using the DB clock.
- It runs on every arena GET or POST, and on `GET /api/points/me`, as SiLoteri does. That way a member who left still gets settled.
- **One player misses a round:** `none` loses to any pick. Two misses in a row is a forfeit.
- **Both miss the same round:** the match is void and both are refunded. This also covers a restart or deploy, and a lone loser cannot trigger it.
- Settlement continues when the arena or points are switched off, as for SiLoteri (`spec:3660-3663`).
- An in-process `setTimeout` may be added later to cut latency. Correctness must not depend on it.

**Length:** with 3 HP, one damage per decisive round and random picks, a match averages about 6.2 rounds. At 8 s to pick plus 2 s to reveal, that is about 62 s at most on average, and less when both pick early. Cap it at 9 rounds; equal HP at the cap is a draw with refunds.

**Counter cycle:** Attack beats Special, Special beats Guard, Guard beats Attack, same pick does nothing. No pick dominates, and pets are cosmetic only.

## 5. Escrow, locking and idempotency

| Option | Gain | Cost |
|---|---|---|
| **A. Debit both at accept (recommended)** | An unanswered challenge moves no cookies. Fewer rows in an append-only ledger. | Locks two members. Accept can fail because the challenger has since spent the cookies. |
| B. Debit the challenger at create, the opponent at accept | One member lock per transaction | Every expired challenge needs a refund, and escrow can sit until someone triggers settlement. |

With A, the challenger agrees to the stake when creating the challenge, which expires after 60 s.

**Accept transaction:**
1. Settle anything due in a **separate, earlier** transaction.
2. Lock both member rows in one statement, `order by id for no key update`.
3. Lock the match row and re-check status, expiry, points on, both active, both near, both with a pet, and both balances.
4. Insert two `arena_stake` rows, set the match active, notify the room.

**Settle transaction:** lock the match row, guard on `status = 'active'`, write the payout or both refunds, close the match, notify. Payouts need no explicit member lock, as with gifts.

**Deadlocks:**
- The ledger's member foreign key takes `KEY SHARE`, which is compatible with `NO KEY UPDATE`. Parallel gifts, purchases and matches therefore do not deadlock each other (same reasoning as `gifts.ts:15-22`).
- **Residual risk:** member sync locks every member row `for update` with no `order by` (`src/server/identity/sync.ts:123-124`). It can deadlock with any two-member lock or a double refund. `withTx` has no retry (`src/server/db/tx.ts:10-27`), so retry once on `40P01`; the rollback leaves nothing written.
- Member deactivation must **not** touch match rows, or it reverses the lock order. Let the match time out, and pay a deactivated winner as SiLoteri does (`settle.ts:226`).

**Idempotency:** create uses the request id as match id. Accept by the already-recorded opponent returns the current state. Moves use the primary key. All domain refusals are 409/422 before the first write (R7).

## 6. Proximity
- The existing check covers active check-in, right room, and within 2 tiles.
- Check **both** players at accept, and the challenger also at create. Do not check on each move: positions are lost on restart, and the fallback is the seat spot (`near.ts:54-64`), so a deploy would block a player mid-match.
- The stored position is the walk's **destination** (`positions.ts:15`), so a member counts as near before their character visibly arrives. Harmless here.

## 7. Sprites
**Enough for v1.** The frame set is `walk` in 4 directions (west mirrored), `sit` and `sleep` (`spec:2824-2828`), and `petPoseOps` takes a pixel offset and falls back to `sit`.

| Moment | Drawing |
|---|---|
| Attack | `walk` frames plus a lunge offset |
| Guard | `sit` plus a code-drawn shield |
| Special | Code-drawn projectile or burst |
| Hit | Shake plus impact pixels |
| Knock-out | `sleep` frame plus the existing "zzz" |

- **New art:** the arena object only (Claude draws, Ming reviews, D138).
- **Main UI work:** hide the two fighters' normal following pets **and** their `PetHearts` buttons during the match, or each pet appears twice.
- **Special cases:** the butterfly never rests on a tile (`FLYING_PETS`, `pet.ts:35`), so it needs its own arena pose. Uploaded pets may lack walk frames.
- **Also needed:** reduced motion, and a text result for screen readers.

## 8. Main risks
1. **Policy:** colleagues staking against each other is closer to gambling than the lottery. Default off, a low stake cap, and Ming's explicit decision.
2. **Read load:** each signal makes every viewer in the room re-read, and the DB pool is 5 (`src/server/db/pool.ts:15`). Signal only on phase changes, jitter spectators, keep the state query small, and use `skip locked` when settling from a GET.
3. **Collusion:** a thrown match moves cookies like a gift, so it adds no new ability. It is less visible, so name the opponent in history.
4. **Pressure to accept:** use an open challenge at the arena, not a targeted one, with no push notification in v1.
5. **Occupied arena:** one match per org means a queue at busy times. Accept this for v1.

## 9. Ticket split

| # | Ticket | Tier | Depends on |
|---|---|---|---|
| 0 | Spec: new GAM requirements, D-number, PTS transfer amendment | Low (`docs/**`) | Ming |
| 1 | Schema, ledger sources, `sources.ts` and spend-board split, catalog item with placeholder art, one-per-org index and 422 | **High** (`db/migrations/**`) | 0 |
| 2 | Pure rules in `src/lib/arena/`: counters, `advanceMatch`, timeouts, draw | Medium | 0 |
| 3 | Match service and API: create, accept, cancel, move, state, lazy settle, signal kind, DB race tests | Medium by path; **ask for plan approval** (it moves balances) | 1 **released**, 2 |
| 4 | Gaming settings section (on/off, stake cap) | Medium | 1 |
| 5 | Player UI: challenge, accept, pick, result | Medium | 3 |
| 6 | Map view for spectators, effects, arena art | Medium | 3, art review |
| 7 | History labels, Cookie rules row, celebration | Medium | 3 |

Order: 0 → 1 and 2 in parallel → release → 3 → 4 and 5 → 6 and 7. Keep `enabled` off until 5 and 6 are live. If ticket 3 is too big, split settings-free match flow from settlement, but do not release accept without settlement.

## 10. Open questions for Ming (with defaults)
1. Is a member-to-member stake allowed? **Blocks everything.**
2. Stake: who sets it, and what cap? Default: the challenger picks, the Admin caps it at 50.
3. Does the winner take the whole pot? Default: yes, no fee.
4. Is a pet required? Default: yes, 422 `no_pet`.
5. Do stakes count on the top-spenders board? Default: no.
6. Can Admins play? Default: yes, as in SiLoteri; super-admin grant accounts cannot.
7. Is one arena and one match at a time per org enough for v1? Default: yes.
8. Arena removed or its room disabled mid-match? Default: the match continues; if both stop picking, it is refunded. Rooms can be hard-deleted (`src/server/rooms/rooms.ts:361`), so the plan for ticket 1 must also choose how `room_id` behaves then.
