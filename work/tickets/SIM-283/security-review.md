Attempt 1, commit fc644e46

# SIM-283 security review

**Verdict: no 🔴 blockers. Two 🟡 and three 💭.** I found no way to create, lose or double-return cookies, overspend, cross orgs, or open a round while `XIDACH_AVAILABLE` is false.

This was a static review. I had no shell, so I did not run the tests, the checks or `git diff`; the green-check evidence (R5) must come from you.

## Findings

### 🟡 1. `betCap` lets a spectator work out another player's exact bet and the bank (AC 7, GAM-16)
- **Where:** `/home/user/simap/src/lib/xidach/view.ts:69-89`, `/home/user/simap/src/lib/xidach/round.ts:19-22`. The room read serves it through `/home/user/simap/src/server/xidach/read.ts:48-50`.
- **Risk:**
  - `betCap = min(maxBet, floor(bank / 2) - betTotal)`. Once the bank term is the smaller one, the drop between two reads is exactly the new player's bet.
  - Example: bank 100, max 50 (the smallest bank allowed, so probably common). The cap goes 50 → 20 when An sits down, so An bet 30.
  - Once one bet is known, `bank = 2 × (cap + bets)`, give or take 1.
  - Any non-playing member who can see the room can do this with GET, from anywhere, without a check-in. The `xidach` signal tells them when to re-read. It works when no more than one bet lands between two reads.
  - Ming approved "roughly what is left of the bank" (plan, point 2), not exact bets per person.
  - `view.test.ts:63-72` misses it because its bank is 987,654, so the cap never moves off `maxBet`.
- **Fix:** GAM-16 needs the number on the bet sheet, so it cannot simply be removed.
  - Smallest code change: leave `betCap` out of the general room read. Send it only to a member who passes `checkKioskReach` and has no `xidach_participants` row, by passing a `canBet` flag from `readRoomXidach` into `readRoundView` and `roundViewFor`.
  - That shrinks the audience but does not remove the inference. A near member can still do it, and 422 `bank_limit` gives the same number.
  - So also have Ming accept the remainder explicitly and record it in `work/decisions.md`. Add a test with bank = 2 × max that pins who receives the key.

### 🟡 2. One member can hold a table forever; the empty-round limit never triggers
- **Where:** `/home/user/simap/src/lib/xidach/round.ts:8` (`EMPTY_ROUNDS`), used in `/home/user/simap/src/server/xidach/rounds.ts:187-200`.
- **Risk:**
  - Ten rounds × 60 s is exactly the 600 s window. If each round lapses, the 11th opens at least 600 s after the first, which has then left the window (`opened_at > now - 600 s`). `too_many_rounds` is never returned.
  - A banker can set `minBet = maxBet` above everyone's balance, so nobody can bet. The bank comes back each time, so it costs nothing.
  - The limit does stop fast open/cancel spam (10 per 10 minutes).
- **Fix:** the code matches GAM-15, so this needs a spec decision. Not a merge blocker while the game is off; decide before SIM-288. Either:
  - lower `EMPTY_ROUNDS.max` to 5, which caps one member at about half the window; or
  - refuse an open when the same member's previous round at that table ended empty less than 60 s ago.
  - Add a test with ten rounds opened 60 s apart.

### 💭 3. A bank held in a round escapes the event hold until SIM-284
- **Where:** `/home/user/simap/src/server/points/event-hold.ts:100-128`. `rounds.db.test.ts:718-731` pins the current behaviour.
- **Risk:** open with the whole balance, an Admin starts the hold, then cancel or let the round lapse. The bank returns after everyone else was set to 0. GAM-17 requires 409 `xidach_running`. The plan defers this to SIM-284, and it is unreachable while the flag is false.
- **Fix:** none here. In SIM-284, after `lockOrg`, resolve overdue rounds and refuse if any is live. That ticket must also change this test. Make it a precondition of SIM-288.

### 💭 4. Cancel tells a stranger that a round exists in a room they cannot see
- **Where:** `/home/user/simap/src/server/xidach/rounds.ts:357-359`.
- **Risk:** for a round in a disabled room, a User gets 422 `not_allowed` from cancel but 404 from bet. Same org only, and it needs the round's UUID, so the impact is negligible.
- **Fix (optional):** for a non-banker, return `NOT_FOUND` when `findVisibleRoom` is null. Keep the banker exempt so they can always get the bank back.

### 💭 5. The write gate is per process
- **Where:** `/home/user/simap/src/server/xidach/in-flight.ts:17`.
- **Risk:** N instances allow N parallel writes per member. Cookie safety does not depend on it, because the member lock covers that. It only affects the share of the 5-connection pool (`src/server/db/pool.ts:15`).
- **Fix:** none for one instance. Revisit if simap is scaled out.

## Checked and sound
| Area | Evidence |
|---|---|
| **Opening while unavailable** | Open and bet default `available` to the constant, and no route passes it (`routes.test.ts:155-168`). A stored "on" is still refused (`rounds.db.test.ts:114`). `saveXidachSettings` refuses off → on. |
| **Org isolation (R6)** | Every query filters by the token's org, including the resolver's subqueries and joins. Another org's room or round is 404. |
| **Overspending** | Open and bet read the balance under the own-member `for no key update` lock. |
| **Cookies in and out** | `closeEmptyRound` is the only return path. It runs under the round lock with a guarded update, and throws if either write does nothing. The ledger key and the ended-round trigger back it up. |
| **Bank cover and seats** | Checked under the round lock, with database constraints behind it. |
| **Re-sends** | Open is keyed by (org, banker, request id), bet by (org, member, request id). A bet id reused for another round is `not_allowed`, whether or not that round exists. |
| **Leaks** | No query selects `deck` or `banker_cards`. `withXidachTx` drops the database detail, and logs hold the SQLSTATE and round id only. |
| **Waiting on others** | Resolver locks time out after 1 s and unrelated locked rounds are skipped. Statements stop at 5 s. No code path takes a second connection inside a transaction. |
| **Grant accounts** | Refused before any database work in the three services; they get no `betCap`, bank or bets. |
| **Maintenance** | `withAuth` refuses non-Admins before the handler. An Admin's request can still resolve a lapsed round, as GAM-15 asks. |
| **R7** | No 401 or 403 outside `withAuth`. |

## Follow-ups
- **SIM-284:** the live-round check in the event hold (finding 3). Until it ships, a round with a bet cannot finish, so the flag must stay false.
- **SIM-288:** decide findings 1 and 2 before it. Confirm SIM-280 and SIM-284 were live one release earlier.
