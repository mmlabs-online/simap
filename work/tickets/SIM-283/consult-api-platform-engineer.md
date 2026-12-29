# SIM-283: open and bet

## Findings
- Precedents: `pet-battle/{challenge,read,settle,tx,in-flight,respond}.ts`, `lottery/near.ts` (`checkKioskReach`), and `lib/validate/pet-battle.ts`.
- **The bank can leak.** GAM-16 and `bank_limit` require "the highest bet the bank still covers". Unclamped, that number gives the bank away (AC7). Clamp it to `maxBet`.
- With a server-side enable refusal in SIM-282, merging or releasing SIM-283 before SIM-284 cannot trap production cookies, because nobody can turn the game on.
- `parseRoomSignal` drops unknown kinds (`lib/validate/room-signal.ts:29`), so adding `xidach` here is safe.

## Recommendations
**Routes** (all `withAuth` tier user, `no-store`)

| Route | Body (exact keys) | Success |
|---|---|---|
| `GET /api/xidach?roomId=` | none | 200 `{serverNow, hasTable, enabled, round}` |
| `GET /api/xidach/me` | none | 200 `{serverNow, enabled, balance, round}` |
| `POST /api/xidach/rounds` | `{requestId, roomId, minBet, maxBet, bank}` | 201, re-send 200 |
| `POST /api/xidach/rounds/[id]/bets` | `{requestId, bet}` | 201, re-send 200 |
| `POST /api/xidach/rounds/[id]/cancel` | none | 200 |

- Writes answer `{serverNow, round}`.
- SIM-284 adds `POST .../[id]/deal` (no body), `/draw` `{cardCount}` and `/stand` (no body), with the same answer. The server takes banker or player from the caller.
- `enabled` means: points on, game on, no event ranking, table present and room enabled.
- `balance` is null for grant accounts.

**RoundView**, built by one pure whitelist function in `src/lib/xidach/view.ts`
```ts
{ id, roomId,
  status: "betting" | "players" | "banker" | "finished" | "cancelled",
  you: "banker" | "player" | "spectator",
  minBet, maxBet,
  deadlineAt: string | null,
  banker: { memberId, name, cardCount, cards: Card[] | null, bank? },
  players: [{ seat, memberId, name, cardCount, cards: Card[] | null, bet? }],
  betCap? }
```
- `bank` is present only for the banker. `bet` is present only for its owner and the banker. Omit the keys; do not send null (AC7).
- `betCap = min(maxBet, floor((bank - 2*betTotal) / 2))`, or 0 when that is below `minBet`. Send it only while betting.
- `cards: null` and `cardCount: 0` exist now, so SIM-284 fills them without a shape change.
- SIM-284 adds only optional keys: own `ended`, `result` and `amount`, and `tableFreeAt`. It must never put `ended`, a total or "played by server" on another member's entry.
- The view queries never select `deck`, and never `select *`.
- Test exact key sets for banker, player, spectator, grant account, Manager and Admin.

**Reads**
- Use a repeatable-read snapshot.
- The room read uses `findVisibleRoom`, else 404. It returns the live round; SIM-284 adds the 10 s finished one. Cancelled rounds are not shown.
- `/me` finds the caller's live round wherever they are.

**Validation**
- 400 `invalid_request`: wrong keys, non-canonical uuid, non-integer or negative number.
- 422 `invalid_range`: `minBet < 1`, `maxBet < minBet`, or `bank > 1_000_000_000` (the spec gives the ceiling no code).
- 422 `bank_too_small`: `bank < 2*maxBet`.

**Open, refusal order** (wrapper codes and 400 first)
1. 422 `invalid_range`, `bank_too_small` (pure, no DB).
2. 422 `not_allowed` for a grant account.
3. 429 `too_many_xidach_requests` (the gate), then the overdue resolver.
4. In the transaction: event-hold advisory key **shared**, then own member `for no key update`. A member who is not active gets `not_allowed`.
5. Re-send lookup on `(banker, requestId)`: 200 with that round's current view, before every other gate (D168).
6. 404 `not_found` for a room not in the org or not visible (R6). This differs from pet battles, which answer `no_arena`.
7. 409 `points_off`, `xidach_off`, `event_running`, `no_table`.
8. 409 `not_checked_in`; 422 `not_checked_in_here`, `too_far`.
9. 409 `already_playing`, then `table_busy` (include the 10 s reveal window now).
10. 422 `not_enough_points`.
11. 429 `too_many_rounds` with `Retry-After`: 10 rounds with `bet_total = 0` opened by this member in the last 10 minutes.
12. Writes: round, `xidach_hold` of `-bank` with ref = round id (assert inserted), signal.

**Bet, refusal order**
1. `not_allowed`, gate, resolver.
2. Own member lock.
3. Re-send on `(member, requestId)`: same round gives 200, another round gives 409 `not_allowed`.
4. Unlocked peek: 404 `not_found`. Then lock the round `for update` and read the DB clock after the lock.
5. 409 `round_gone` (cancelled or finished, or overdue with no bet) or `round_started` (players or banker, or overdue with a bet). Refuse an overdue round without writing.
6. 409 `points_off`, `xidach_off`, `event_running`, `no_table`.
7. Check-in and distance, as for open.
8. 409 `already_playing` (also the banker betting on their own round), then `table_full`.
9. 422 `bet_out_of_range`, then `bank_limit` as `{error:{code:"bank_limit", cap}}`, reusing the `cap` field, with the clamped value or 0.
10. 422 `not_enough_points`.
11. Writes: hand, `xidach_hold` of `-2*bet` with ref = hand id, signal.

Do not recheck the banker at bet time; a bet is still taken if the banker has left.

**Cancel**
1. `not_allowed` for a grant account, gate, resolver.
2. Unlocked peek: 404, then 422 `not_allowed` if the caller is not the banker (SIM-274, no lock wait for strangers).
3. Lock the round. Already cancelled gives 200 (re-send or lapsed). `bet_total > 0` gives 409 `round_has_bets`.
4. Writes: cancelled, `xidach_return` of `+bank`, signal (AC4).

Cancel has no points, switch or check-in gate.

**Constraint backstops**: map 23505 on the participant key to `already_playing`, on the live-room index to `table_busy`, on the request keys to a re-send, and the trigger's 55000 to a re-read and refusal. Use the `withBattleTx` 40P01 retry. Log SQLSTATE and round id only.

**Requests at once**: reuse `createBattleGate` with its own global map and code, keyed by org and sub, 1 running, 4 waiting, 5 s, `Retry-After: 1`. One budget covers every xì dách write, including SIM-284's. Reads are not gated.

**Lapse on the next request** (AC4)
- `src/server/xidach/settle.ts`, patterned on `pet-battle/settle.ts`: unlocked probe, one transaction per round, `lock_timeout 1s`, wait only for the caller's own or the room's round, skip the rest.
- Due means betting, `bet_total = 0`, and either the deadline has passed or the game is stopped (switch off, points off, event ranking on, table gone, room disabled or deleted). Do not inner join `rooms`.
- The return is written even with points off. `ended_at` is the deadline for a lapse, and now for a stop.
- Call it quietly from every xì dách route and, for the caller's own round, from `GET /api/points/me`, awaited as `settleOwnBattleQuietly` is (`route.ts:20`).

**Signal and polling**
- Add `xidach` to `ROOM_SIGNAL_KINDS`; `notifyRoom` on open, bet, cancel and lapse, in the same transaction.
- For SIM-284 to SIM-286: signal on draws and phase changes, never on a stand that changes no phase, or the banker learns that a hand ended.
- Clients also refetch at `deadlineAt`, because with no scheduler silence sends nothing.
- A participant outside the room gets no room signal, so they poll `/me` every 2 s, as players do while the stream is down.

**Codes to add** in `lib/api/error.ts` and `ui/copy/api.ts`: `xidach_off`, `event_running`, `no_table`, `table_busy`, `round_gone`, `round_started`, `table_full`, `already_playing`, `round_has_bets`, `invalid_range`, `bank_too_small`, `bet_out_of_range`, `bank_limit`, `too_many_xidach_requests`, `too_many_rounds`.

## Risks
- Even clamped, `betCap` below `maxBet` shows roughly what is left of the bank, and changes in it hint at others' bets. The spec requires the number, so state this in the plan.
- A round with a bet is stuck in `betting` with cookies held until SIM-284 ships. The enable refusal is the guard; keep the "release together" note too.
- The event hold does not check live rounds until SIM-284. Taking the shared key in SIM-283 means SIM-284 only adds the check.
- Member sync locks members in no order; the retry covers it.
- Positions are in process memory, so after a restart reach falls back to the seat spot and can answer `too_far`.

## Open questions
1. When the bank cannot cover even `minBet`, should the round wait out the 60 s? Default: yes; `betCap` is 0 and a bet gets `bank_limit` with `cap: 0`.
2. Should `bank > 1,000,000,000` answer `invalid_range`? Default: yes.
3. A sheet closed before the open answer arrives has no round id to cancel. Default: the 60 s lapse covers it.

Relevant paths:
- `/home/user/simap/work/tickets/SIM-282/ticket.md`
- `/home/user/simap/work/tickets/SIM-283/ticket.md`
- `/home/user/simap/work/tickets/SIM-279/plan.md`
- `/home/user/simap/src/server/pet-battle/challenge.ts`
- `/home/user/simap/src/server/pet-battle/settle.ts`
- `/home/user/simap/src/server/pet-battle/settings.ts`
- `/home/user/simap/src/server/lottery/near.ts`
