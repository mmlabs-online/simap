# Security review: SIM-288 (history, cached walk grid, log throttle, runbook, switch) and readiness of the game

This was a static read of the working tree. I had no shell, so I ran no tests, SQL or `git diff`. Test, `explain` and runbook results are the implementer's (`impl-log.md`).

**Verdict: 0 🔴, 2 🟡, 5 💭.** Both 🟡 are in documentation and operations steps, not in game code. The game code is ready to be switchable once these are done:
- Both 🟡 are fixed.
- The release condition is met: SIM-280 and SIM-284 live one release earlier. I found no proof of that in the repo. The ticket's *Notes* hold no release tag, and M-288 is unticked.

## Findings

### 🟡 1. The runbook's stop condition also matches a healthy running round
**Where:** `/home/user/simap/docs/xidach-runbook.md:54-56` (go/no-go), `:63-76` (repair)

**Risk (wrong payout).** "Status `players` or `banker`, holds only, one hold per member" describes every normal dealt round. Nothing requires that the round is overdue or fails a check.
- With a mistyped id, or a loser claiming "our round is stuck", the operator ends a live round as a tie. Everyone gets their hold back and the real result is lost for good.
- The final check (net 0, 2n + 2 rows) passes in that case, so it does not catch the mistake.
- The statements also filter by `id` only, although the key is `(org_id, id)`.

**Fix:**
- In step 1, also select `deadline_at < now() - interval '2 minutes' as overdue`.
- Go on only if `overdue` is true **and** a `xidach_settle_failed` line for this id, with a code other than `55P03`, is newer than the deadline. An overdue round that nobody has read yet is healthy, so trigger a read first.
- Repeat `and deadline_at < now() - interval '2 minutes'` in the `for update` select, the ledger insert and the final round update.
- Give the hands update the same guard through `exists (select 1 from xidach_rounds …)`. Today it checks neither status nor deadline.
- Say "no row from the `for update` select: `rollback;` and stop".
- Add `\set org '…'` and `org_id = :'org'` to every statement.

### 🟡 2. The Postgres logging check (M-288) can pass while the deck is still logged
**Where:** `/home/user/simap/work/ming-todo.md:301`; plan step 4a relies on it

**Risk.** The whole deck is a bind parameter at the deal, and it stays in play for up to 70 s. The check has three gaps:
- `show …` reports the settings of the session that runs it. A superuser session does not show what role `simap` gets.
- `pg_roles.rolconfig` leaves out settings made with `ALTER ROLE … IN DATABASE`, and those override the role-wide fix.
- `log_parameter_max_length_on_error` is displayed, but the listed fix never sets it.

**Fix:**
- Run the `show` commands while connected as `simap` to database `simap`.
- Add `select d.datname, r.rolname, s.setconfig from pg_db_role_setting s left join pg_roles r on r.oid = s.setrole left join pg_database d on d.oid = s.setdatabase;`
- Add `ALTER ROLE simap SET log_parameter_max_length_on_error = 0;`
- Also check `log_min_duration_sample`, `log_transaction_sample_rate`, and whether `auto_explain` or `pgaudit` is loaded.

### 💭 3. The log line does not say what is broken
**Where:** `/home/user/simap/src/server/xidach/tx.ts:76-86`; runbook lines 35-41

- Every non-database fault has `code: "error"`: a bad table, holds that do not match, a ledger conflict, or a plain bug. A second, different fault of the same round within the minute is dropped as a duplicate.
- Runbook step 1 promises to show "which check of the app fails", but it cannot show a card held by two players.

**Fix:** throw a small error class with a fixed `reason` word (`deck`, `hand_size`, `repeated_card`, `holds_mismatch` …). Log it and add it to the throttle key. Never log `err.message` in general.

### 💭 4. Two kinds of failure are still logged without a limit
**Where:** `tx.ts:79`

`55P03` and failures without a round id (the probe query) write one line per occurrence. A stuck session that holds a member row, or a repair transaction left open, keeps producing lines. The runbook calls `55P03` "busy, not broken" and stops there.

**Fix:** in the runbook, say that `55P03` for the same round for over 2 minutes means a stuck session: look in `pg_stat_activity` and `pg_blocking_pids`. Also say to commit or roll back the repair promptly. Throttling these lines is optional.

### 💭 5. A Postgres error during the repair could print cards in `psql`
**Where:** `docs/xidach-runbook.md:58-84`

A failed check prints "Failing row contains (…)", which includes the deck, and operators are told to keep output. I found no check these updates should fail, so this is only a precaution.

**Fix:** put `\set VERBOSITY terse` and `\set ON_ERROR_STOP on` at the top of both blocks.

### 💭 6. Several members can build the same grid at once after a layout change
**Where:** `/home/user/simap/src/server/lottery/near.ts:59-66`

There is no single-flight, so members without a stored position who read together each build the grid once, on up to 5 pool connections. After that it is cached, which meets the SIM-284 request.

**Fix:** none needed now.

### 💭 7. Actions on a broken round log without the round id
Deal, draw and stand on such a round log `api_unhandled` per request (already listed in `impl-log.md`). The settle line still gives the id once the round is overdue.

**Fix:** follow-up. Catch it in `act()` and call `logXidachFailure(err, id)`.

## Focus points checked and sound

**Org scope of the history join** (`src/server/points/history.ts:87-104`)
- Rounds, hands and both `members` joins repeat `org_id = l.org_id`, and the ledger row is bound to the token's org.
- The row's member must be that round's banker or that hand's member. A foreign ref gives no `xidach` key, and a DB test covers it.
- The uuid cast is guarded by source. The join gives at most one row, so paging is unchanged.

**What history shows during a round**

| Reader | Sees |
|---|---|
| Player | The banker's name and their own hold |
| Banker | Players' names in seat order and the own bank |
| Admin | The same rows, so bets can be worked out from the hold. Ming accepted this on 2026-12-29 |
| Manager, User | Nothing of other members: the member route is `tier: "admin"` |

- Amounts are null until `finished`, also for an overdue round. Result, returns and status commit together, so no result shows early.
- No card, bet field, seat, `ended` or round id is returned.
- Deactivated and departed members keep their name for the others, as in gift rows, and an Admin can still read their history. They cannot read it themselves (auth wrapper).
- Exports: no export code reads `points_ledger`.

**Cached walk grid**
- The key is `org:room`, checked against layout version plus a stamp of seats, seat sets and map items. Another org's room cannot match.
- The cache is capped at 256 rooms, evicting the entry stored longest ago.
- Stamp and layout are read in one repeatable-read snapshot, so an old grid is not stored under a new key.
- Sharing it between tiers is safe. Room visibility is checked on every call, and the tier and caller differences in the layout do not feed the grid.
- Only the advisory `betCap` read uses it. Open and bet still check the position without the cache.

**Log throttle size:** entries older than a minute are removed at each new line and round ids come from the database, so the map cannot grow without bound.

**Second-tab read**
- `unfollowedRound` changes only with a new round or status, so it adds a handful of `/me` reads per round and tab, not one per bet or draw.
- Spectators and grant accounts add none. A failed read has three retries and no endless poll.

**Switch against a running round**
- An open that passed the gate just before "off" can still commit. Its empty round is then cancelled and the bank returned by the next xì dách request or the banker's balance read.
- A round with a bet plays out and pays. New bets are refused. No cookie is lost, and off then on cannot create a second live round in a room.

**Also checked**
- The runbook SQL returns exactly what was held, does nothing on an ended round, contains no secrets and selects no cards.
- The later tug migration keeps both xì dách sources in the ledger checks and the reversal trigger, and the Tết seed keeps the table.
- The four xì dách demo pages are served only in development.

## Open points of SIM-280 to SIM-287

**Closed**
- **SIM-280:** `bet_total` guard, repeated cards, results written before `finished`, zero-sum check.
- **SIM-282:** points, switch and event ranking are checked inside the round transaction.
- **SIM-283:** `betCap` limited and the rest accepted, 5 empty rounds (both D260), event hold check.
- **SIM-284:** member locks before the shuffle, 1 s lock limit, grid cache, Admin sees bets (accepted). The runbook exists but needs finding 1. The logging check needs finding 2.
- **SIM-285:** passed in attempt 3. Its two leftovers were re-checked in SIM-286.
- **SIM-286:** "simap drew" is fixed by `phaseRanOut` and neutral wording.
- **SIM-287:** second tab or device is fixed here. The wiring has no committed test.

**Still open, none blocks**
- `src/server/identity/sync.ts:124` locks all members without an order and has no deadlock retry. The game side retries, so a sync may fail but no cookie is at risk. Do this first, because each deal now locks up to 7 members.
- A User's cancel on a round in a disabled room answers `not_allowed` instead of 404 (`rounds.ts:396-399`). Same org, and it needs the round's UUID.
- The write limit is per process. That is fine for one instance.
- A broken round still blocks its members and the event hold until it is repaired by hand (accepted design).
- UI limits: a tag in front can cover cards on the map, no focus target on the welcome page, and a second tab showing another room gets no signal.
- Not tested by anyone: a real server with sign-in, two real browsers, a screen reader, a real phone.

## Before release
1. Fix findings 1 and 2.
2. Record the tag of the live release with SIM-280 and SIM-284 in the ticket, then merge.
3. Run the `xidach_settings where enabled` query (plan step 4) and the corrected logging check.
4. Play the first real round in one test org. It also covers most of the untested items.
