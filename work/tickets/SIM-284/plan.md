Status: READY

# Plan — SIM-284: Deal, draw and settle a xì dách round: service and API (GAM-15, GAM-17)

> **For plan approval.** No migration and no High path, but this moves cookies between members. To confirm:
> 1. **Last result.** For 24 hours a banker or player can read their own latest ended round again on `/api/xidach/me`, with all
>    hands but only the bets they may see. Without it, a member who comes back after the 10 s never sees what happened.
> 2. **What a phase change shows.** With one player, the banker learns that the hand ended when their own turn starts. The spec's
>    phases make this unavoidable (*What a viewer can learn*).
>
> The game stays off (`XIDACH_AVAILABLE` is false), so merging this creates no ledger row in production.

## Scope summary
`docs/spec-v1.md`:
- GAM-15 *Start* (4171): "Betting lasts at most 60 s. The banker may deal earlier once there is a bet, and cards are dealt at once when the sixth player has bet."
- *Deal* (4174): "If the banker has xì bàng or xì dách, the round goes straight to the reveal".
- *Players draw* (4176): "A hand ends only when its player stands or the time ends, also at five cards, over 21 or with a special hand."
- *Banker draws* (4179): "When all players have ended, the banker has 30 s to draw or stand by choice, from 16 like a player".
- *Reveal* (4181): "Results and ledger rows are written in the same transaction, once per round, when the 10 s start. The round is then finished for every other rule; only the table stays busy".
- *Draw* (4185): "A draw names the number of cards its holder already has [...] so a re-send never draws or pays twice (D168)."
- *Timeout or leaving* (4187): "the server draws for that hand until it has 16 or more, then stands."
- *No scheduler* (4192): "resolved by the next xì dách request in the org or a participant's own balance read, in seat order from the stored deck, so the result does not depend on when it is read."
- GAM-13 *Stopping* (4134): "A round with a bet is dealt, finishes by the GAM-15 rules and pays. Both also write their ledger rows while points are off".
- GAM-16 *On the map* (4223): "at the reveal all hands and who won. Each bet is shown only to its player and the banker, the bank only to the banker."
- GAM-17 *Server deals* and *Hidden cards* (4232, 4234): "The deck is never sent. No undealt or hidden card is in a signal, log, error or audit row."
- *Ledger* (4239): "`xidach_return` (+ what is left after the result; no row when nothing is left) [...] The rows of a round sum to 0."
- *Event hold* (4245), PTS-02 (3021): "Starting a hold first resolves every overdue round. If a round in the org is still open or running it is refused with 409 `xidach_running`, also when a round opens at the same moment [...] Returning a hold is never blocked."

D259: the highest bet still covered goes "only to a member near the table who is in no round"; "at most 5 opened rounds without a bet per member in 10 minutes". D168, D254, D255; R1, R3, R6, R7.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Cryptographic shuffle after betting closes, stored, never reshuffled | `shuffle.test.ts`; `play.db.test.ts` › deal (deck null until the deal, unchanged after). The schema trigger backs it up |
| 2 | Before the reveal: own cards, and only counts for the rest | `view.test.ts` › exact keys and hidden cards; `read.db.test.ts` › "running round" for banker, player, spectator, Manager, Admin and grant account |
| 3 | No card in a signal, log, error or audit row | `play.db.test.ts` › "nothing leaks"; grep: only `play.ts` selects `deck` |
| 4 | 40 s, then 30 s; a banker with xì bàng or xì dách goes straight to the reveal | `phases.test.ts`; `play.db.test.ts` › deal, phases |
| 5 | A re-sent draw gives no second card | `play.db.test.ts` › "re-sends", in sequence and in parallel |
| 6 | Pays once under parallel requests, rows sum to 0 | `play.db.test.ts` › "parallel settlement", "random rounds" |
| 7 | An overdue round gives the same result whenever it is read | `phases.test.ts` › "one step or many"; `settle.db.test.ts` › "late reads", maintenance, points off, deactivated |
| 8 | Event hold resolves overdue rounds, then 409 `xidach_running`; return never blocked | `rounds.db.test.ts` › event hold; `admin-points-routes.test.ts`; `EventHoldCard.test.tsx` |
| 9 | D259: `betCap` for a near member in no round; the sixth empty round refused | `read.db.test.ts` › betCap; `round.test.ts`; `rounds.db.test.ts` › too many rounds |

## Ming verification after merge
None now. Before SIM-288 is released: SIM-280 and this ticket were both live one release earlier.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/xidach/phases.ts` + `.test.ts` | Create: deal, draw, stand, `advance`, returns, table check | AC 4, 6, 7 | No |
| `src/lib/xidach/round.ts` (4-8, 33-40) + `.test.ts` | `PLAYERS_MS`, `BANKER_MS`, `EMPTY_ROUNDS.max` = 5; rename `tenth` | AC 4, 9 | No |
| `src/lib/xidach/view.ts` + `.test.ts` | Cards, results, optional keys, `canBet` | AC 2, 9 | No |
| `src/lib/validate/xidach.ts` + `.test.ts` | Draw body | AC 5 | No |
| `src/lib/api/error.ts` (after 218), `src/ui/copy/api.ts` (after 236), `src/ui/copy/no-literals.test.ts` (39-46) | Six codes and messages; one exempt string | Refusals | No |
| `src/server/xidach/shuffle.ts` + `.test.ts` | Create: `shuffledDeck()` | AC 1 | No |
| `src/server/xidach/play.ts` + `play.db.test.ts` | Create: load, check and save a table; settlement; resolve | AC 1, 3, 6 | No |
| `src/server/xidach/actions.ts` | Create: deal, draw, stand | AC 4, 5 | No |
| `src/server/xidach/store.ts` | Row columns, view query, header comment | AC 2 | No |
| `src/server/xidach/rounds.ts` | Deal at the sixth bet; new refusal codes; export `answer` and shared constants; lock comment | *Start* | No |
| `src/server/xidach/settle.ts` + `settle.db.test.ts` | Due condition, participants, wait `"all"`, resolve rounds with a bet | AC 7 | No |
| `src/server/xidach/read.ts` + `read.db.test.ts` | Reveal, last result, `canBet` | AC 2, 9 | No |
| `src/server/points/event-hold.ts` (23-28, 100-106) | Live-round check after the key | AC 8 | No |
| `src/app/api/admin/points/event-hold/route.ts` + `../admin-points-routes.test.ts` | Resolver before the hold | AC 8 | No |
| `src/app/api/xidach/rounds/[id]/{deal,draw,stand}/route.ts` | Create | API | No |
| `src/app/api/xidach/routes.test.ts` | The three routes | R7 | No |
| `src/app/api/points/me/route.ts` (22) | Comment only: the call now also deals and pays | Stale comment | No |
| `src/ui/points/EventHoldCard.test.tsx` | The dialog shows the new message | AC 8 | No |
| `src/server/xidach/rounds.db.test.ts` | Changed cases, see *Tests* | AC 8, 9 | No |
| `src/test/db/xidach.ts` | Fixed decks, `age`, `deal`/`draw`/`stand`, results in `addFinishedRound` | DB tests | No |

**Not touched:** `db/**`, `src/server/identity/sync.ts` (see *Assumptions*), `respond.ts`, `in-flight.ts`, `EventHoldCard.tsx` (it already shows any code's message).

## Data model / migration
None. SIM-280 has every column. The `/me` result uses `points_ledger_org_member_created_idx`.

## API contract
All through `withAuth` tier `user`, `no-store`, `asXidachWrite` for writes; 503 without a pool; malformed `[id]` 404.

| Method | Path | Request | Response | Codes |
|---|---|---|---|---|
| POST | `/api/xidach/rounds/[id]/deal` | none | 200 `XidachAnswer` | 404; 422 `not_allowed`; 409 `round_gone`, `no_bets` |
| POST | `/api/xidach/rounds/[id]/draw` | `{ cardCount }`, whole, 2 to 5 | 200 `XidachAnswer` | 400; 404; 422 `not_allowed`, `cannot_draw`; 409 `round_gone`, `not_your_turn`, `hand_ended` |
| POST | `/api/xidach/rounds/[id]/stand` | none | 200 `XidachAnswer` | 404; 422 `not_allowed`, `under_16`; 409 `round_gone`, `not_your_turn` |
| GET | `/api/xidach`, `/api/xidach/me` | as today | as today plus the keys below | as today |
| POST | `/api/admin/points/event-hold` | as today | as today | plus 409 `xidach_running` |

All three writes also answer 429 `too_many_xidach_requests`. The server takes banker or player from the caller.

```ts
// src/lib/xidach/view.ts — every new key is optional; a key the viewer may not see is left out, never null.
type Seated = {
  memberId: string; name: string;
  cardCount: number;            // everyone, once dealt
  cards: Card[] | null;         // own cards while running; every hand when finished; else null
};
export type RoundView = {
  id: string; roomId: string; status: XidachStatus;
  you: "banker" | "player" | "spectator";
  minBet: number; maxBet: number;
  deadlineAt: string | null;    // end of the current phase; when finished: END OF THE 10 s REVEAL; null when cancelled
  banker: Seated & {
    bank?: number;              // banker only (as today)
    amount?: number;            // finished, banker only: own net = -(sum of the players' amounts)
  };
  players: (Seated & {
    seat: number;
    bet?: number;               // its player and the banker (as today)
    result?: Result;            // finished, every viewer: "win" | "lose" | "tie", from the player's side
    amount?: number;            // finished, its player and the banker only: +bet, +2*bet, -bet, -2*bet or 0
  })[];
  handEnded?: boolean;          // status players or banker, only when `you` is "player": the caller's own hand
  betCap?: number;              // betting, only a near member in no round (D259), and only in the room read
};
export type XidachAnswer = { serverNow: string; round: RoundView };          // unchanged
export type RoomXidachState = { serverNow; hasTable; enabled; round };       // unchanged; `round` = live, or in its reveal
export type MyXidachState = {
  serverNow: string; enabled: boolean; balance: number | null;
  round: RoundView | null;      // the caller's live round, or their round in its reveal
  last?: RoundView;             // only when `round` is null: the caller's latest round, finished or cancelled
};
export function roundViewFor(viewerId: string | null, r: RoundRecord, now: number, canBet?: boolean): RoundView; // default false
// src/lib/validate/xidach.ts
export type DrawInput = { cardCount: number };
```

### The six requests of the UI consult
| # | Decision |
|---|---|
| 1 | **Yes.** Both reads return the finished round in `round` while now < `ended_at` + 10 s, with `deadlineAt` = that moment |
| 2 | **Yes:** `handEnded`, one top-level key about the caller only. A banker needs none: their hand ends with the round |
| 3 | **Result and net yes:** `result` for all, `amount` as above. **Kind no:** all cards are present by then and `evaluateHand(cards)` from `rules.ts` gives kind and total, as GAM-14 asks of the sheet. Cookies back: player `2 * bet + amount`, banker `bank + amount` |
| 4 | **Yes:** `last` on `/me`, matched by round id. No `GET /rounds/[id]`: one more route to guard for the same data |
| 5 | **Yes,** see the rules below. Deal and stand: a repeat is 200. Draw: any `cardCount` other than the stored count is 200 with the current round and no card |
| 6 | **Yes.** `betCap` may be missing for someone who can then bet (older position, `/me`, write answers); 422 `bank_limit` keeps `cap`. 0 = the bank cannot cover the lowest bet |

## Rules
### Phases (pure, `src/lib/xidach/phases.ts`)
```ts
type Hand = { seat: number; bet: number; cards: Card[]; ended: boolean; result: Result | null; amount: number | null };
type Table = { status: "betting" | "players" | "banker" | "finished"; bank: number; deadlineAt: number | null;
  dealtAt: number | null; endedAt: number | null; deck: Card[] | null; bankerCards: Card[]; hands: Hand[] };
dealTable(t, deck, at); drawFor(t, who); standFor(t, who, at)      // who: "banker" | seat
advance(t, now, shuffle: () => Card[]): Table                      // every phase whose deadline is <= now, in order
returnsOf(t): { banker: number; players: { seat: number; amount: number }[] }
tableProblem(t, betTotal): string | null                           // a fixed word, never a card
publicChange(before, after): boolean                               // status or any card count changed
```
| Step | Time used | Next |
|---|---|---|
| Deal: banker's button or sixth bet | DB clock under the lock | `players`, deadline + 40 s |
| Deal: betting over, with a bet | the betting deadline | the same |
| Banker dealt xì bàng or xì dách | the deal | `finished`, `endedAt` = the deal |
| Last player stands | that moment | `banker`, deadline + 30 s |
| Players' time over | their deadline; `playTimeout` in seat order | `banker`, deadline + 30 s |
| Banker stands / time over | that moment / their deadline | `finished` |

- A time is over when now >= deadline. Late reads never extend a phase: next deadlines come from stored ones.
- The next card is `deck[number of cards dealt]`, counted under the round lock. A draw never ends a hand, not even at five cards.
- A stopped game (switch, points, event, table, room) changes nothing for a round with a bet: it keeps its betting deadline.

### Actions (`actions.ts`), in this order
Grant account: `not_allowed`. Unlocked read: 404, then `not_allowed` for anyone who is not the banker (deal) or a participant (draw, stand). Lock the round, read the DB clock, **resolve what is overdue in the same transaction**, then judge. No switch, points, check-in or `XIDACH_AVAILABLE` gate.
- **Deal:** cancelled → `round_gone`; already dealt or finished → 200; no bet → `no_bets`; else deal.
- **Draw:** cancelled → `round_gone`; betting → `not_your_turn`; `cardCount` is not the stored count → 200, nothing written; finished → `round_gone`; banker during `players` → `not_your_turn`; own hand ended → `hand_ended`; `allowedActions().draw` false → `cannot_draw`; else one card.
- **Stand:** cancelled → `round_gone`; betting, or banker during `players` → `not_your_turn`; own hand ended or round finished → 200; `stand` false → `under_16`; else end the hand.

A refusal after an overdue step commits that step. It is a 409 or 422, never 401 or 403 (R7).

### Settlement (`play.ts`, the only writer of cards and results)
1. The caller holds the round lock. `loadTable` reads deck, banker cards and hands (`order by seat`).
2. Compute in memory. `tableProblem` must be null: deck is all 52 cards; every hand and the banker have 2 to 5; dealt cards are distinct and are exactly the start of the deck; seats run from 1; the bets add up to `bet_total`; when finished, every hand is ended with a result. Otherwise throw a fixed text without cards.
3. Write only changed hands, in seat order: cards, ended, result, amount together, `where result is null`. Throw if no row.
4. When finished: lock the banker and players `for key share`, `order by id`. Check that holds and returns sum to 0, then insert the `xidach_return` rows: players by seat with ref = hand id, then the banker with ref = round id. Ids come from the locked rows. Skip 0. Throw if a row is not inserted. Actor `system`.
5. **Last:** the round row (`where status = <the status read under the lock>`): status, deadline, times, banker cards, and the deck only at the deal. Throw if no row.
6. One `xidach` signal if `publicChange`. **A stand that does not end the phase sends none.**

Player: `2 * bet + amount`. Banker: `bank - sum(amount)`; never below 0 because the bank covers 2 × all bets, and at most 2,000,000,000.

Lock order, added to the comment in `rounds.ts`: deal, draw, stand and resolver: round → members `for key share` by id. Sixth bet: own member → round → the same. `for key share` fits beside the lock of every spend. `withXidachTx` retries a deadlock up to 3 times; a deck from an aborted attempt was never stored or seen.

### Overdue resolution (`settle.ts`)
- Due: a live round and (deadline over, or `betting` without a bet and the game stopped). `settleLocked` keeps `closeEmptyRound` for no bet and calls `resolveTable` otherwise. All missed phases run in one transaction.
- The caller's own round is found through `xidach_participants`, so it covers players too, also in the `points/me` read. That read keeps its behaviour: it never waits for a held round and never fails.
- `XidachWait` gets the value `"all"`: wait for every due round (1 s each). Only the event hold uses it.

### Event hold and the race with opening
- Route: `settleXidachQuietly(pool, scope, "all")`, then `holdAllCookies`.
- Service, after the **exclusive** hold key: `points_off`, re-send (200), `not_allowed`, then a new statement: any round of the org in `betting`, `players` or `banker` → 409 `xidach_running`. Nothing is written before it.
- Opening holds the **same key shared** until it commits (SIM-283). So an open either commits first and the hold sees its round, or waits and then finds an empty balance. A round finishing at that moment either still counts as live (refused, try again) or its returns are in the sum.
- `returnHeldCookies` and its route stay as they are.
- Message: "A xì dách round is open or running. Turn xì dách off and try again in about two minutes."

### Reads (`store.ts`, `read.ts`)
- `readRoundView` never selects `deck`. The SQL returns `cards` only for a finished round or the viewer's own hand, otherwise `cardinality(cards)` only; `ended` only for the viewer's own hand. `roundViewFor` filters again, so either layer alone is enough.
- "Finished" is the status read with the round row, before the hands, so an unlocked re-send answer can only show too little.
- Room: the live round, else one with `status = 'finished'` and `ended_at` > now − 10 s.
- `/me`: the participant's round; else the member's newest `xidach_hold` row of the last 24 h, whose ref leads to a round (banker) or a hand (player). In its reveal it is `round`, otherwise `last`. Never another member's round.
- `canBet` in the room read, cheap checks first: betting, before the deadline, member row, not in the round, `roundGate` passes, no participant row, `checkKioskReach` passes. `readRoomXidach` gets a last parameter `deps = getPositions()`, which the route does not pass.

### What a viewer can learn
| Channel | Decision |
|---|---|
| A stand | No signal, no visible change. Only its owner gets `handEnded` |
| Error codes | `hand_ended`, `under_16` and `cannot_draw` describe the caller's own hand only; a stranger always gets `not_allowed` |
| Draws | The count rises and a signal is sent, as the spec allows |
| Phase change | Everyone learns that **all** hands ended. With one player this is that player's hand. The next deadline also shows whether time ran out. Unavoidable |
| `amount` | It equals the bet or twice it, so only its player and the banker get it |
| Logs | SQLSTATE and round id only. Cards are always query parameters, never SQL text; `tableProblem` prevents a failed check that would print the row |
| Top đại gia | A held bank or bet lowers a shown balance. Accepted in the spec (4115) |

## Tests to write
**Fixed decks.** `shuffledDeck` takes no argument and no service has a deck parameter, so no route can reach one. A DB test file mocks the module `./shuffle` (`vi.mock` with the real function as default) and sets `mockReturnValue(stackDeck([...]))`. `stackDeck(first)` in `src/test/db/xidach.ts` puts the given cards first and appends the rest of `newDeck()`.

| Test (file › name) | Covers |
|---|---|
| `shuffle.test.ts` | 52 distinct cards; `randomInt` from `node:crypto` is used with the right bounds; two decks differ |
| `phases.test.ts` › deal | 1 and 6 players; both special banker hands finish at once; each deadline |
| › draw and stand | Five cards, over 21 and special hands do not end by themselves; last stand starts the banker phase; `publicChange` false for a stand that is not the last |
| › one step or many | For many decks: `advance` in one late call equals `advance` at each deadline; at the exact deadline; seat order of cards |
| › `returnsOf`, `tableProblem` | Every result and multiplier; sums to 0 for random rounds; largest bank; each problem word: a repeated card in one hand, across hands and in the banker's cards, a wrong prefix, a missing result, a wrong bet total |
| `round.test.ts` | Limit 5; five rounds opened 60 s apart: the sixth waits 300 s |
| `view.test.ts` | Exact key sets per status for banker, player, spectator and grant account; with **all** cards in the record no hidden card is in the JSON text; nothing about others' `ended`; finished: all hands and results, `amount` only for its player and the banker; `deadlineAt` = end of the reveal; `betCap` only with `canBet` |
| `validate/xidach.test.ts` | 2 to 5; 1, 6, 2.5, "2", missing and extra keys refused |
| `play.db.test.ts` › deal | By the banker, at the sixth bet (its answer has the cards), and at the deadline; `no_bets`; not the banker; repeated; against a parallel bet and a parallel cancel |
| › phases | A full round with a fixed deck, 1 and 6 players; every refusal code with nothing written; an action after the deadline is judged on the resolved round |
| › re-sends | Draw twice in sequence and at once: one card; an older count: no card; stand and deal twice; banker's stand after the finish |
| › results | Win, lose and tie with 1 × and 2 ×, both directions; no row when nothing is left; exact refs and amounts |
| › parallel settlement | 6 players: stand, room read, own balance reads and deadline at once: one return per ref; also beside gifts by participants |
| › random rounds | 30 rounds with real shuffles and random actions: rows sum to 0, balances match, all dealt cards are distinct and equal the start of the deck, no participant left |
| › signals | None for a stand that is not the last; one for a draw, a phase change and a finish |
| › nothing leaks | Signals, console and audit rows of a full round hold no card; a hand changed by SQL to a card not next in the deck: no payout, status unchanged, the log has only the event, code and round id |
| `settle.db.test.ts` | Replace "a round with a bet is left alone". Late reads: the same deck read 1 s, 40 s and 1 day late, and phase by phase, gives equal hands, results, amounts and time offsets; a fresh pool; every stop reason keeps the deadline and then pays; maintenance on; points off; a deactivated player and banker; own balance read of a **player**; locked round; another org untouched |
| `read.db.test.ts` | Running round per viewer and tier (User, Manager, Admin, grant account); reveal in both reads, gone from the room after 10 s; `last` for banker and player, cancelled, older than 24 h, not for others, missing during a new round; `betCap` for near, far, not checked in, at another table and grant account; bank = 2 × max |
| `rounds.db.test.ts` | Limit 5 with rounds 60 s apart. Last place: the loser now gets `round_started`, because the sixth bet deals. Event hold: "a hold waits for an open" now ends in `xidach_running` with nothing held; refused in each live status; allowed in the reveal; an overdue round is resolved first and its return is in the hold; a re-sent hold still answers 200; a return works during a round; another org's round does not matter |
| `routes.test.ts`, `admin-points-routes.test.ts`, `EventHoldCard.test.tsx` | The three routes in every existing table, wait `{ sub, roundId }`, no extra argument passed; the resolver runs before the hold with `"all"` and not on the return; 409 `xidach_running`; its message in the dialog |

## Approach
1. Pure code first: `phases.ts`, `round.ts`, `view.ts`, validator, codes and messages, with tests (R1).
2. `shuffle.ts`: Fisher-Yates with `randomInt(0, i + 1)` from `node:crypto`.
3. `play.ts`, then `settle.ts`, then the sixth bet in `rounds.ts` (after the hold row, before the signal; exactly one signal), then `actions.ts`. `settle.ts` and `play.ts` must not import `rounds.ts` or `event-hold.ts` (import cycle).
4. Reads and D259; then the event hold.
5. Routes in the shape of `bets/route.ts`: validate → budget → resolver with `{ sub, roundId }` → service.
6. Grep `src/server/**`: no write to `xidach_participants`, no delete from `xidach_hands`, `deck` selected only in `play.ts`.
7. All Checks and `pnpm test:db`; repeat the xì dách DB tests about 8 times. PR body: no screenshot, because only one error text changes.

**R3:** no secret or card in logs. **R6:** every query is scoped by the token's org; tiers never change what a viewer sees. **R7:** 401 and 403 come only from `withAuth`.

## Specialist input used
No consult exists for SIM-284 itself; the SIM-280 and SIM-283 consults cover it.
- `SIM-280/consult-software-architect.md`: **adopted:** states, deadlines from stored times, lock order, no signal on a stand, hold check after the key, own latest result after the reveal.
- `SIM-283/consult-api-platform-engineer.md`: **adopted:** the three routes and bodies, shared budget. **Changed:** `tableFreeAt` is dropped, because `deadlineAt` now carries the end of the reveal.
- `SIM-280/security-review.md` 2, 3, 5, 6, 7: **adopted** in *Settlement* and step 6.
- `SIM-283` reviews: **adopted:** D259 and the event hold. **Not adopted:** 404 for a stranger's cancel (💭 4, same org, needs the round id).
- Frontend consults of SIM-285 to SIM-287: see the table of six requests. UX consult of SIM-286: `multiplier` and `value` are not sent (`settle` and `evaluateHand` give them).

## Assumptions
- "Same result whenever it is read" holds from the deal on. Before it no deck exists; the first resolution shuffles once and stores it.
- If nobody reads a round until its 10 s are over, the table shows no reveal; participants still get `last`.
- A member back after a long absence may find that the players' time already passed. The clients re-read at `deadlineAt`.
- `table_full` stays as a backstop but is no longer reachable: the sixth bet deals at once.
- **`sync.ts` stays unchanged.** Ordering its lock would not remove every deadlock, our side retries, and a sync chosen as victim changes nothing and can run again. It is a High path, so it stays a small separate ticket (SIM-264 follow-up).
- A stored round that fails `tableProblem` pays nobody and keeps its members busy until a fix is released. Only a bug can cause it; it logs `xidach_settle_failed` with the round id.
- **Hotspots:** SIM-285 to SIM-287 build on `view.ts`; SIM-285 also edits `src/ui/copy/`; SIM-292 and SIM-293 edit `error.ts` and `copy/api.ts`. Expect rebases.
- **For the orchestrator:** SIM-285 needs the deal route, so it should depend on SIM-284. SIM-288 must remove the block "game cannot be switched on".

## Blocking questions
None. One default for Ming to confirm with the approval: the last result stays readable to its participants for **24 hours** (alternative: only the 10 s reveal and the cookie history).

## Split proposal
**One PR recommended.** Estimate: about 800 production lines and 1,300 test lines, over the 400-line guide but below SIM-283 (about 1,150 and 1,800, also size M). Phases, settlement and viewer rules have to be reviewed together.

If a smaller diff is wanted, the safe cut is:
- **SIM-284:** phases, deal at the sixth bet and at the deadline, timeouts, settlement, reads, D259, event hold. Every round finishes by itself, so it can be released alone.
- **SIM-284.1:** the deal, draw and stand endpoints with their re-send tests (about 250 production lines). SIM-285 and SIM-286 then wait for it.
