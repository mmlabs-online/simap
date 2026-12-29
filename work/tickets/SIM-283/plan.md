Status: READY

# Plan — SIM-283: Open a xì dách round and bet: service and API (GAM-15)

> **For plan approval.** No High path, but this moves cookies between members without a cap (SIM-264 precedent). To confirm:
> 1. **Release rule, changed from the ticket note and the SIM-280 plan:** SIM-283 may be merged, and released together with
>    SIM-280. The real condition is on SIM-288: **SIM-280 and SIM-284 are both live one release before SIM-288** (*Release safety*).
> 2. **What the bet limit reveals:** a member who may bet sees the highest bet the bank still covers, as GAM-15 and GAM-16
>    require. It is capped at the round's highest bet; below that it shows roughly what is left of the bank.
>
> **For the orchestrator:** start only after SIM-279, SIM-280 and SIM-282 are on `main`. Names below come from their plans;
> if a merged name differs, use the merged one and record it in `impl-log.md`.

## Release safety: can merging or releasing SIM-283 create a xì dách ledger row?
**No, as long as SIM-282 merges as planned.** Also not after a rollback. Evidence:

1. **The danger is real.** `src/server/points/balance.ts:7` builds "not earned" from the image's own source list. An image without SIM-280 would count every `xidach_return` as earned.
2. **Three writers only.** `insertLedgerRow` takes its source from code, never from a request. Nothing under `src/`, `db/` or `scripts/` mentions xì dách today. This ticket adds three writes: open, bet, and the return of the bank. The last two need an existing round, and only open creates one.
3. **Open needs the game on.** It reads `xidach_settings` in the writing transaction and answers 409 `xidach_off`. No row = off, the column defaults to false, and SIM-280 inserts no row.
4. **Nothing can switch it on.** `saveXidachSettings` is the only writer of that table. It refuses off → on while `XIDACH_AVAILABLE` is false, and its route never passes the test flag (SIM-282 plan, API contract and route test).
5. **Deploy and rollback.** The deploy runs `migrate` before it replaces the app; a rollback restores the previous image and leaves the schema (README, *Release and deploy*). After rolling back from SIM-283 there are no rows to misread, whichever image comes back.

**So "SIM-280 live before SIM-283" is not needed. "SIM-280 live one release before SIM-288" is right but incomplete:**
- The stored switch survives a rollback, and opening does not check the constant. After a rollback from SIM-288 the game stays on through the API. The previous image must know the ledger sources (SIM-280) **and** be able to finish a round (SIM-284), or bets stay held.
- Once rounds exist, never roll back below that release; roll forward (SIM-280 migration header).

**Outside this guarantee:** SQL by hand, and `pnpm dev:prod`, which runs local code on production data. Nobody may run a checkout with `XIDACH_AVAILABLE = true` through `dev:prod` before SIM-288 is released.

This rests on plans, not merged code. Approach step 1 rechecks it, and `rounds.db.test.ts` › "game cannot be switched on" pins it.

## Scope summary
`docs/spec-v1.md`:
- GAM-15 *Where* (4149): "an active check-in in the table's room and the member's own character within 2 tiles of the table (the GAM-03 *Where* rule), checked only at these two steps."
- *Open* (4151): "whole cookies, at least 1, no upper limit from simap [...] The bank must be at least 2 × the highest bet and within their balance. It is held at once".
- *Bet* (4154): "Up to 6 members each place one bet within the range. simap holds **2 × the bet** [...] accepted only while the bank covers 2 × all bets [...] otherwise 422 `bank_limit` with the highest bet that still fits. A bet is final."
- *Start* (4157): "Betting lasts at most 60 s. [...] With no bet the round is cancelled and the bank returned. The banker may cancel only before the first bet".
- *Timeout or leaving* (4173): "If the banker is gone during betting, bets are still taken".
- *No scheduler* (4178): "An overdue step is resolved by the next xì dách request in the org or a participant's own balance read".
- *Refusals* (4183), *Number size* (4191), *Who* (4193): "Every active member of every tier, Admins included (OQ-368). Grant accounts may configure and watch only."
- GAM-13 *Stopping* (4122): "stops new rounds and bets at once. A round with no bet yet is cancelled and its bank returned. [...] Both also write their ledger rows while points are off".
- GAM-16 (4209, 4212): "Each bet is shown only to its player and the banker, the bank only to the banker."; "Each change sends a data-free `xidach` room signal (D93)".
- GAM-17 *Ledger* (4225): `xidach_hold`, `xidach_return`, "ref = round id for the banker and hand id for a player. The rows of a round sum to 0. Each hold is written under the member's lock".

D168: "a re-send or double click writes nothing new and returns the first result". D254, D255; R1, R6, R7.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Bank and 2 × bet held, each with its row in one transaction; never below 0 | `rounds.db.test.ts` › open, bet, "parallel spends" |
| 2 | Bet outside the range or above the bank refused; `bank_limit` gives the highest bet that fits | `round.test.ts` › betCap, betRefusal; `rounds.db.test.ts` › bank limit; `routes.test.ts` › `cap` |
| 3 | At most six players; parallel bets take only what fits | `rounds.db.test.ts` › "last place", "last of the bank" |
| 4 | Cancel only before the first bet; lapse after 60 s; the bank returned once | `rounds.db.test.ts` › cancel; `settle.db.test.ts` |
| 5 | Every refusal before any write | `rounds.db.test.ts` › refusal tables (row counts unchanged); `routes.test.ts` › in-flight limit |
| 6 | A re-send writes nothing and returns the first result; another org is 404 | `rounds.db.test.ts` › re-sends, org scope; `read.db.test.ts` › org scope |
| 7 | Bet visible to its player and the banker only, bank to the banker only | `view.test.ts` › exact keys per viewer; `read.db.test.ts` › viewers |

## Ming verification after merge
None now: nobody can open a round in production. Before SIM-288 is released: confirm that the release before it contains SIM-280 and SIM-284.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/xidach/round.ts` + `.test.ts` | Create: times, limits, pure refusals | AC 2, 5 | No |
| `src/lib/xidach/view.ts` + `.test.ts` | Create: answer types and the one viewer filter | AC 7 | No |
| `src/lib/validate/xidach.ts` + `.test.ts` | Create: open and bet bodies | AC 5 | No |
| `src/lib/realtime/signal.ts` (4-12) + `.test.ts`, `src/lib/validate/room-signal.test.ts` | Kind `xidach` and its cases | GAM-16 *Updates* | No |
| `src/lib/api/error.ts` (after 202; comment 221-224), `src/ui/copy/api.ts` (after 219) | 15 codes and messages; `cap` comment names `bank_limit` | AC 5 | No |
| `src/server/xidach/tx.ts` + `.test.ts` | Create: conflict mapping, log line | Backstops | No |
| `src/server/xidach/store.ts` | Create: row types, lock, gate, view read, `closeEmptyRound` | Shared by all steps | No |
| `src/server/xidach/rounds.ts` + `rounds.db.test.ts` | Create: open, bet, cancel | AC 1-6 | No |
| `src/server/xidach/settle.ts` + `settle.db.test.ts` | Create: overdue resolver | AC 4 | No |
| `src/server/xidach/read.ts` + `read.db.test.ts` | Create: room and own state | AC 7 | No |
| `src/server/xidach/in-flight.ts`, `src/server/xidach/respond.ts` | Create: write budget; result to response | AC 5 | No |
| `src/server/pet-battle/arena.ts` | Extract `findRoomFixture(db, scope, roomId, spriteKey)`; `findArena` calls it | Reuse for the table | No |
| `src/server/points/event-hold.ts` (49-56) | Export `lockEventHoldShared(c, scope)` beside `lockOrg`; both use one key constant | Shared key in one place | No |
| `src/app/api/xidach/route.ts`, `me/route.ts`, `rounds/route.ts`, `rounds/[id]/bets/route.ts`, `rounds/[id]/cancel/route.ts` | Create | API | No |
| `src/app/api/xidach/routes.test.ts` | Create | AC 5, R7 | No |
| `src/app/api/xidach/settings/route.ts` + `route.test.ts` | Call the resolver: GET before the read; PUT after a successful save, before the view | GAM-13 *Stopping* | No |
| `src/app/api/points/me/route.ts` (20) + `src/app/api/points/points-routes.test.ts` | Settle the caller's own round before the balance | GAM-15 *No scheduler* | No |
| `src/test/db/xidach.ts` | Create: world, player, table, seeded switch, backdating | DB tests | No |

**Not touched:** `db/**`, `src/ui/**` except the API messages (`useRoomEvents.ts` ignores a kind without a handler; SIM-287 adds it), `sync.ts`, `near.ts`.

## Data model / migration
None. Uses the SIM-280 tables, triggers and indexes. No query selects `deck` or `banker_cards`, and none uses `select *`.

## API contract
All through `withAuth` at tier `user`, `no-store`. Every route also answers 503 `unavailable` without a pool. A malformed `[id]` is 404.

| Method | Path | Request | Response | Codes |
|---|---|---|---|---|
| GET | `/api/xidach?roomId=` | — | 200 `RoomXidachState` | 400, 404 |
| GET | `/api/xidach/me` | — | 200 `MyXidachState` | — |
| POST | `/api/xidach/rounds` | `{ requestId, roomId, minBet, maxBet, bank }` | 201, re-send 200: `XidachAnswer` | see *Open* |
| POST | `/api/xidach/rounds/[id]/bets` | `{ requestId, bet }` | 201, re-send 200: `XidachAnswer` | see *Bet* |
| POST | `/api/xidach/rounds/[id]/cancel` | none | 200 `XidachAnswer` | see *Cancel* |

```ts
// src/lib/xidach/view.ts
export type XidachStatus = "betting" | "players" | "banker" | "finished" | "cancelled";
type Seated = { memberId: string; name: string; cardCount: number; cards: Card[] | null };
export type RoundView = {
  id: string; roomId: string; status: XidachStatus;
  you: "banker" | "player" | "spectator";
  minBet: number; maxBet: number;
  deadlineAt: string | null;
  banker: Seated & { bank?: number };                    // bank: key only for the banker
  players: (Seated & { seat: number; bet?: number })[];  // bet: key only for its player and the banker
  betCap?: number;                                       // key only for a member who could still bet
};
export type XidachAnswer = { serverNow: string; round: RoundView };
export type RoomXidachState = { serverNow: string; hasTable: boolean; enabled: boolean; round: RoundView | null };
export type MyXidachState = { serverNow: string; enabled: boolean; balance: number | null; round: RoundView | null };
/** `viewerId` null = grant account. */
export function roundViewFor(viewerId: string | null, r: RoundRecord, now: number): RoundView;
```
- A key the viewer may not see is **left out**, never sent as null.
- `betCap` is sent only while `betting`, before the deadline, to a spectator who has a member row.
- `cards` is null and `cardCount` 0 for everyone here. `RoundRecord` has no card field, so SIM-284 adds them on purpose.
- Room `enabled` = points on, game on, no event ranking, table placed, room not disabled. `/me` `enabled` = the first three.
- `balance` is null for a grant account and while points are off (PTS-05).

```ts
// src/lib/xidach/round.ts (MAX_PLAYERS and HOLD_MULTIPLIER come from ./rules)
BETTING_MS = 60_000; REVEAL_MS = 10_000; MAX_BANK = 1_000_000_000; EMPTY_ROUNDS = { windowMs: 600_000, max: 10 };
openRefusal(i): "invalid_range" | "bank_too_small" | null   // minBet < 1, maxBet < minBet, bank > MAX_BANK; then bank < 2 * maxBet
betCap({ minBet, maxBet, bank, betTotal }): number          // min(maxBet, floor(bank / 2) - betTotal); 0 when below minBet
betRefusal(terms, bet): { code: "bet_out_of_range" } | { code: "bank_limit"; cap: number } | null
emptyRoundsWaitS(recent: Date[], now): number | null        // the tenth newest + window; whole seconds, at least 1
```

**Validation.** Exact keys, canonical uuids and safe integers ≥ 0, else 400 `invalid_request`. A 0 or too large number passes on to the 422 codes. Compare in JS before any value reaches SQL.

**Open, in this order**
1. 422 `not_allowed` for a grant account; 422 `invalid_range`, `bank_too_small`.
2. In the transaction: event hold key **shared**, then the own member row `for no key update`. Member not active: `not_allowed`.
3. Re-send on (banker, request id): 200 with that round as it is now, before every other gate.
4. 404 `not_found`: room not in the org, or not visible to the tier.
5. 409 `points_off`, `xidach_off`, `event_running`, `no_table` (also a disabled room).
6. 409 `not_checked_in`; 422 `not_checked_in_here`, `too_far`.
7. 409 `already_playing`, then `table_busy` (a live round, or one finished less than 10 s ago).
8. 422 `not_enough_points`.
9. 429 `too_many_rounds` with `Retry-After`: 10 rounds with `bet_total = 0` opened by this member in 10 minutes.
10. Writes: round (`opened_at` = now, `deadline_at` = now + 60 s), `xidach_hold` of −bank with ref = round id, signal.

**Bet, in this order**
1. `not_allowed` as above; own member lock.
2. Re-send on (member, request id): same round 200; another round 422 `not_allowed`.
3. Unlocked read: 404 `not_found`. Then lock the round, then read the DB clock.
4. 409 `round_gone`: cancelled, finished, or overdue without a bet. 409 `round_started`: `players`, `banker`, or overdue with a bet. An overdue round is refused without writing.
5. 409 `points_off`, `xidach_off`, `event_running`, `no_table`; check-in and distance as for open.
6. 409 `already_playing` (also the banker on their own round), then `table_full`.
7. 422 `bet_out_of_range`, then `bank_limit` as `{ error: { code, cap } }`.
8. 422 `not_enough_points` when 2 × bet is over the balance.
9. Writes: hand in seat = number of hands + 1, `xidach_hold` of −2 × bet with ref = hand id, signal.

The banker is not rechecked at a bet.

**Cancel, in this order:** `not_allowed` for a grant account; unlocked read: 404, then 422 `not_allowed` for anyone but the banker; lock the round. Already cancelled: 200. `bet_total > 0`: 409 `round_has_bets`. Otherwise `closeEmptyRound`. No switch, points or check-in gate.

**All writes:** 429 `too_many_xidach_requests` with `Retry-After: 1`: per member 1 running and 4 waiting for up to 5 s. It covers the resolver and the service.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `round.test.ts` | `openRefusal` at each edge (min 0, max < min, bank 1,000,000,000 and + 1, bank = 2 × max and − 1); `betCap` with bank 100, max 50: 50, 20 after bets of 30, 0 with min 25; odd bank; never above `maxBet`; `betRefusal` order; `emptyRoundsWaitS` with 9, 10 and 11 rounds and at the window edge |
| `view.test.ts` | **Exact key sets**, nested ones too, for banker, player, spectator, grant account, Manager and Admin; a player sees only their own bet; `betCap` missing for banker, player and grant account, after the deadline and when not betting; no bank or other bet anywhere in the JSON text |
| `validate/xidach.test.ts` | Missing and extra keys, non-canonical uuid, negative, fraction, string, `1e300`; 0 passes |
| `signal.test.ts`, `room-signal.test.ts` | `xidach` payload is exactly org, room, kind |
| `tx.test.ts` | Each constraint to its meaning; other codes null; the log holds SQLSTATE and round id only |
| `routes.test.ts` (pattern: pet battles) | `withAuth` on all; 401 before any work; resolver before the service, with its wait argument; 201 and 200; `cap`; both 429 with `Retry-After`; 400 and 404 before the resolver; 503; caller and scope from the token |
| `rounds.db.test.ts` › game cannot be switched on | `saveXidachSettings` with its default flag refuses, open answers `xidach_off`, and there is no round or ledger row. SIM-288 removes this test |
| › open | Round, hold and balance; bank equal to the whole balance; largest bank; exactly one signal, sent with the commit |
| › open and bet refusals (table) | One case per code in the orders above, with round, hand, participant and ledger counts unchanged; User gets 404 and Admin `no_table` for a disabled room; deactivated member |
| › refusal order | Two reasons at once for each neighbouring pair that can occur together |
| › parallel spends | One balance: an open and a gift; two bets by one member at two tables; one member opens in one room and bets in another. One wins, balance ≥ 0 |
| › two openers at one table | One 201, one `table_busy`; no hold for the loser |
| › last place; last of the bank | 5 hands and two bets: one accepted, one `table_full`; two bets that fit alone: one accepted, one `bank_limit` with the right `cap` |
| › re-sends | Open and bet, in sequence and in parallel; after the round was cancelled; after the game was switched off; a bet id reused for another round |
| › cancel | Return once; repeated; two in parallel; against a parallel bet (either the bet or the cancel wins, never both); stranger refused without waiting for the round lock; works with points off, game off and after checkout |
| › too many rounds | The eleventh empty round refused with the wait; a round with a bet does not count |
| › table busy after a finish | A finished round (rows inserted by SQL with a deck) blocks for 10 s, then not |
| › event hold | An open waits for a hold in progress and then sees the emptied balance; a hold waits for an open; no deadlock |
| › org scope | Another org's room and round are 404 for open, bet and cancel |
| `settle.db.test.ts` | Lapse: `ended_at` = deadline, sum 0; each stop reason (points, game, event, table removed, room disabled, room deleted) cancels at once with `ended_at` = now; two resolvers in parallel pay once; a deactivated banker is paid; a round **with** a bet stays unchanged when overdue and when stopped; another org untouched; a locked round is skipped or gives up after 1 s |
| `read.db.test.ts` | Room and own state for each viewer; cancelled round not shown; `/me` finds the round from another room and after checkout; balance null rules; 404 for another org and for a User in a disabled room |
| `points-routes.test.ts`, `settings/route.test.ts` | Own round settled before the balance, and a failure does not fail the read; a grant account skips it; PUT resolves after the save and not after a refusal |

## Approach
1. On `main`, recheck *Release safety* points 2 to 4: search for writers of `xidach_settings` and uses of `XIDACH_AVAILABLE`. If the server refusal is missing, **stop and tell the orchestrator**. Check that SIM-279, SIM-280 and SIM-282 names match.
2. Pure code first: `round.ts`, `view.ts`, the validator, the signal kind, codes and messages, with unit tests (R1).
3. `store.ts`:
   - `lockRound(c, scope, id, "wait" | "skip")`, as `lockMatch`.
   - `roundGate(c, scope, roomId)`: the four 409 codes in order, or the table. Used by open, bet, the resolver and the room read, so they cannot disagree.
   - `closeEmptyRound(c, scope, round, endedAt, actor)`: the **only** way a round is cancelled. Update to `cancelled` where status is `betting` and `bet_total = 0`, `xidach_return` of +bank with ref = round id, signal. Throw if either write affects no row, so both roll back.
   - Reuse `dbNow`, `ownMemberId`, `notActive`, `MemberRow` and `MEMBER_COLUMNS` from `pet-battle/store.ts`, and `withBattleTx` from `pet-battle/tx.ts`.
4. `rounds.ts`. **Lock order, written at the top of the file:**
   - open: event hold key shared → own member → insert
   - bet: own member → round
   - cancel and resolver: round only. The ledger foreign key takes `for key share` on the banker, which fits beside the lock a spend holds.

   A refusal returns normally; only an unexpected error rolls back.
5. **Backstops.** On open: `xidach_rounds_org_room_live_key` gives `table_busy`, `xidach_participants_pkey` gives `already_playing`, and the request key looks the first result up. On a bet, any constraint of the SIM-280 error table runs the whole transaction **once** more, so the service gives the reason. A second failure is a 500.
6. `settle.ts`, after `pet-battle/settle.ts`: an unlocked probe, then one transaction per round with `lock_timeout` 1 s.
   - Due = `betting`, `bet_total = 0`, and the deadline is over or the game is stopped. Use `exists` checks; no inner join to `rooms`, so a deleted room still returns the bank.
   - Under the lock, decide again with `dbNow` and `roundGate`. `ended_at` = the deadline when it is over, else now. Actor `system`.
   - Wait only for the caller's own round, the room's round (open) or the named round (bet); skip other locked rounds.
   - Exports: `settleXidachDue`, `settleXidachQuietly`, `settleOwnXidachQuietly`.
7. `read.ts`: a repeatable-read, read-only snapshot. The room read shows the live round even when the table is gone.
8. Routes in the pet battle shape. Writes: validate → budget → resolver → service. `in-flight.ts` calls `createBattleGate(BATTLE_WRITES)` with its own global (`__simapXidachGate`) and code.
9. Run all Checks and `pnpm test:db`. PR body: no screenshot, because no screen changes.

**R7:** only `withAuth` answers 401 and 403. Every refusal of a step comes before that step's first write. The resolver commits earlier in its own transaction, as for pet battles. **R3, GAM-17:** logs hold the SQLSTATE and round id only.

### Extension points for SIM-284 (no code for them here)
| Where | What SIM-284 adds |
|---|---|
| `settle.ts`: the due condition and the locked step, which returns early when `bet_total > 0` | Deal, timeouts, settlement |
| `rounds.ts`: after the hand is written, before the signal | Deal at the sixth bet |
| `RoundRecord` and `roundViewFor` | Cards, counts, results; optional keys only |
| `read.ts` | The round finished less than 10 s ago |
| `in-flight.ts` | Deal, draw and stand share this budget |
| `event-hold.ts` | The live-round check after the exclusive key; opening already takes the shared one |

Until then a round with a bet stays untouched after its deadline: bets get `round_started`, cancel gets `round_has_bets`.

## Specialist input used
`consult-api-platform-engineer.md`
- **Adopted:** routes, views, refusal orders, clamped limit, own budget, resolver, signal, code list. Open questions 1 to 3 take their defaults: `cap: 0` and the round waits out its 60 s; a bank over the ceiling is `invalid_range`; the lapse covers a sheet closed before the answer.
- **Changed:** a bet id reused for another round is **422** `not_allowed`, not 409, because GAM-15 lists the code under 422 and pet battles do the same.
- **Changed:** `betCap` goes only to members who could still bet, not to every viewer. The others cannot use it, and it hints at the bank.
- **Changed:** `not_allowed` for a grant account comes before the range checks; both are free of writes.

`SIM-280/consult-software-architect.md`
- **Adopted:** hold key before the member lock, clock after the round lock, plain read of the event switch, lazy settlement, the deadlock retry.
- **Changed:** its release order (SIM-280 live before SIM-283 merges) is replaced by *Release safety*.

## Assumptions
- "Returns the first result" (D168) means the same round as it is now, as for pet battles. No answer is stored.
- Opening and betting do not check `XIDACH_AVAILABLE` (API consult for SIM-282); DB tests seed the switch directly.
- After a stop, a bet through the API on a round **without** bets gets `round_gone`, because the resolver has just cancelled it; with bets it gets the stop code.
- A stop takes effect on the next xì dách request or the banker's own balance read, not at the moment of the switch.
- The number of players may be seen by everyone; bets may not.
- `not_enough_points` and `too_far` keep their existing texts, which name an item and the kiosk. SIM-285 shows its own.
- Positions live in process memory. After a restart the seat spot counts, so a near member may get `too_far` until they move.
- `sync.ts` still locks members in no order; the retry covers it (open SIM-264 follow-up).
- **Hotspots:** SIM-282 also edits `error.ts` and `copy/api.ts` and creates the settings route; it merges first. SIM-284 edits most new files and `event-hold.ts`.
- **Follow-ups for the orchestrator:** correct the release notes in the tickets of SIM-283 and SIM-284 and the release step in the SIM-280 plan; add "SIM-280 and SIM-284 live one release earlier" to SIM-288.

## Blocking questions
None

## Split proposal
**One PR recommended.** Estimate: about 1,200 production lines and 1,400 test lines. That is over the 400-line guide but below SIM-264 (about 4,000 lines, also size M, one PR). Lock order, holds and returns have to be reviewed together.

If a smaller diff is wanted, the safe cut is:
- **SIM-283:** pure code, reads, open, cancel, lapse, signal. Every round ends by itself, so it can be released alone.
- **SIM-283.1:** bets, with `bank_limit`, `table_full` and their parallel tests (about 700 lines).
