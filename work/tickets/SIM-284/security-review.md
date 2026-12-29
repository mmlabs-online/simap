# Security review: SIM-284 (deal, draw, settle)

Static read only. I ran no tests, and I had no `git diff`, so I reviewed the files as they are in the tree.

**Result: 0 🔴, 1 🟡, 5 💭.** I found no way for a viewer to read a hidden card, the deck or another hand's `ended`, no double payment, and no cross-org path.

## Findings

### 🟡 1. A failed deal is reshuffled, and only deals where the banker has xì bàng or xì dách can fail this way
**Where:** `src/server/xidach/play.ts:89-94` (`pay` takes the member locks after the cards are known), `play.ts:174-185`, `settle.ts:66-74`, `actions.ts:112-114`, `rounds.ts:354-357`; retry in `src/server/pet-battle/tx.ts:13-20`.

**Risk (CWE-362, biased outcome).**
- An on-time deal normally touches only the round and hand rows. If the banker is dealt xì bàng or xì dách, the same transaction also runs `pay`, which locks every participant's member row `for key share`.
- That lock conflicts with `for update` on a member row. These callers take it:
  - `src/server/identity/sync.ts:124`: every member of the org, in no fixed order, held through the audit inserts.
  - `src/server/members/look.ts:60` and `:143`, and `members.ts:64` (display name): the caller's own row, on demand.
  - `members/manage.ts:263`, `members/photo.ts:56`, `groups/groups.ts:183`.
- If the lock fails, the whole deal rolls back. That happens on the 1 s `lock_timeout` in the resolver, the 5 s statement timeout in the actions, or a deadlock with the sync. The next attempt calls `shuffledDeck()` again.
- So the discarded decks are exactly the ones that are best for the banker. The plan says an aborted deck "was never stored or seen". That is true, but the selection still biases the result, and GAM-17 says the server "never reshuffles".

**Attack.** Players in a round send many look or display-name saves around the betting deadline, or the deadline falls during a member sync. An ordinary deal commits. A deal with a special banker hand waits, fails and is redrawn, so the banker loses some of their 2x wins. Holding the row for over 1 s through self-service writes is hard, because those transactions are short. A sync of a large org, or a deadlock with it, is the realistic trigger. The probability is low, but the bias always goes against the banker.

**Fix.** Make lock failures independent of the cards. Whenever the loaded status is `betting`, lock the banker and all players `for key share`, `order by id`, **before** `shuffledDeck()` is called.
- Move the member-lock query from `pay` into a helper, for example `lockParticipants(c, scope, m, loaded.hands)`.
- Call it at the end of `loadTable` when `m.status === "betting"` and there are hands. That covers the resolver, `dealRound` and the sixth bet.
- Keep the call in `pay` for the other phases; it is harmless there.
- The lock order stays round, then members by id.
- Update the lock comment at `rounds.ts:50-51`, which says "at the reveal only".

**Test.** Another client holds one player's member row `for update`. Mock the shuffle with a special banker deck. Run the resolver and expect `55P03`, the round still `betting`, and `shuffledDeck` **not called**. Repeat with a plain deck and expect the same result.

### 💭 2. Deal, draw and stand have no short lock timeout, and the pool has 5 connections
**Where:** `actions.ts:75` (`lockRound`), `src/server/db/pool.ts:15-18`.

**Risk.** The resolver limits lock waits to 1 s "so a held row cannot drain the pool" (`settle.ts:24`). The actions wait up to the 5 s statement timeout. If a settlement holds the round while it waits on a member row (see 1), five participants who each send one `stand` occupy all five connections. The app then stalls for every org for up to 5 s. The per-member gate does not help, because these are different members. Strangers are refused before the lock, so only participants can do this.

**Fix.** Run `set local lock_timeout = '1s'` at the start of the `act` transaction, and map `55P03` to a retryable answer (503, or 429 with `Retry-After`). Not 401 or 403 (R7).

### 💭 3. A round that fails `tableProblem` has no way out and is retried on every request
**Where:** `play.ts:26-29`, `settle.ts:96-98`, `event-hold.ts:110-116`.

**Risk.** The plan accepts that such a round pays nobody. Three consequences are worth recording:
- Its members cannot play in any round of the org.
- `POST /event-hold` answers `xidach_running` permanently, and the advice "turn xì dách off and try again" cannot help.
- Every xì dách read or write in the org opens a transaction and logs a line. With 2 s polling that is a continuous log stream.

I found no user input that causes this state; it needs a bug or a manual SQL change.

**Fix (follow-up, before SIM-288).** Write a short repair runbook, and log each round id at most once a minute per process.

### 💭 4. Card values are bind parameters, so Postgres logging settings matter
**Where:** `play.ts:139-168`.

**Risk.** "Always parameters, never SQL text" protects the app log. A server with `log_statement` or `log_min_duration_statement` enabled still writes bind values, so the whole deck could appear in the shared Postgres log while the round is running.

**Fix (ops).** `work/ming-todo.md:22` already has this check for the lottery secret. Add the xì dách deck to that entry and make it a precondition of SIM-288. No code change.

### 💭 5. `canBet` adds a heavier path to an ungated GET
**Where:** `read.ts:52-61`, reaching `src/server/lottery/near.ts:57`.

**Risk.** During betting, a checked-in member of the room who has no stored position makes each `GET /api/xidach` load the full layout and build a walk grid, inside a snapshot transaction that holds one of the five connections. Writes with the same check are limited per member; this read is not. The cheap checks do run first, and the window is 60 s per round.

**Fix.** Before SIM-288, add a small per-member in-flight limit on this GET, or cache the grid per room and `layout_version`.

### 💭 6. An Admin who plays can read exact bets during the round
**Where:** `src/server/points/history.ts:235` (`listMemberHistory`), not changed here.

**Risk.** The `xidach_hold` row appears at once with 2 x the bet, or the bank. An Admin at the table can open the other members' history and see them, while GAM-16 shows a bet only to its player and the banker. No card is exposed. GAM-17 *History* allows Admins to see held rows, so this is a spec tension and not a defect of this commit.

**Fix.** Ming accepts it, or the Admin history leaves out `xidach_hold` rows of live rounds.

## Checked and found sound

**Org scope and authorisation (R6, R7)**
- Every new query uses `orgQuery` with `org_id = $1`, and the joins carry `org_id`. Another org's round is 404. An org switch changes the scope, because it comes only from the token.
- The three routes use `withAuth` and validate the id. 401 and 403 come only from the wrapper; the services return only 404, 409, 422 and 429.
- Banker or player is derived from the caller, never from the body. Tier does not change what a viewer sees. Grant accounts are refused in the service and see a spectator view.
- The event hold is Admin only.

**Hidden information**
- Only `play.ts` selects `deck`. Cards are filtered in SQL and again in `roundViewFor`. `ended` is returned only for the viewer's own hand, and results only once the round is finished.
- `hand_ended`, `under_16`, `cannot_draw` and the `cardCount` mismatch depend only on the caller's own hand and the public phase. The order of the checks reveals nothing about others, and strangers always get `not_allowed`.
- A stand that does not end the phase sends no signal and changes no public field. Signals carry only ids and the kind.
- `last` and `/me` start from the caller's own hold and check `banker_id` or `member_id`, so nobody gets another member's round.
- An unlocked re-send answer reads the status first, so it can only show too little.
- `betCap` lets a near member work out bets. D260 accepts this, and the code limits it as decided.
- `withXidachTx` removes the pg `detail`. `withAuth` and `logXidachFailure` log only a code and the round id. `tableProblem` returns fixed words.

**Shuffle**
- Fisher-Yates with `crypto.randomInt(0, i + 1)`: unbiased and unpredictable. Betting is closed under the round lock before the shuffle, and a trigger makes the stored deck immutable. The only exception is finding 1.

**Payment, replay, races**
- All transitions run under the round row lock with `clock_timestamp()` read after the lock. The guards are `where status = <read status>`, `where result is null`, the unique ledger key, a throw on 0 rows, and the check that holds and returns sum to 0.
- A re-sent draw is stopped by `cardCount`; deal and stand are idempotent. A lost commit answer is safe to retry.
- The largest return is 2,000,000,000, which fits `integer`.
- The event hold checks for live rounds after its exclusive key, and opening holds the shared key until commit. I found no gap, and a return is never blocked.

**Deactivated members, maintenance, late reads**
- The gate refuses them before the handler. Their rounds still resolve from the stored deadlines and pay.

**Volume**
- Writes share one budget per member, and there is a limit on empty rounds. Reads skip rounds that are locked by someone else.

**Deck mock**
- `shuffledDeck` takes no argument, and no service or route has a deck parameter. The mock exists only through `vi.mock` in `*.db.test.ts`. `stackDeck` is in `src/test/db/xidach.ts`, and I found no non-test import of it.

## Follow-ups (out of scope)
- Give the member sync a fixed lock order (`order by id`) in `identity/sync.ts:124`. The plan already defers this. It lowers the deadlock rate but does not replace the fix for finding 1.
- Before SIM-288: findings 3, 4 and 5, and Ming's decision on 6.
