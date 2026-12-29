# Security review — SIM-293

## Attempt 1

**No 🔴 blocker and no 🟡 should-fix. Four 💭 notes; none blocks PASS.**

This was a static read of the current files. I had no shell, so I ran no tests and did not see `git diff`. Test results are quoted from `impl-log.md`. I read the DB test names, not their bodies.

## Findings

**💭 1. Tug writes have no short lock timeout, unlike a xì dách bet (CWE-400, low)**
- **Where:** `/home/user/simap/src/server/tug/plays.ts:84-92` (`withTugTx`), with the waits at lines 99 and 116.
- **Risk:** a start or result waiting on its member row or the machine key holds one of the 5 pool connections (`src/server/db/pool.ts:15`) for up to the 5 s `statement_timeout`.
  - Example: an event hold locks every member row of the org. If it runs slowly, five members who send a tug write in that time can take all the connections, and other requests then fail after 3 s.
  - A wait that times out raises 57014, so the client gets 500 `internal`. Nothing is written, and a re-send is safe.
- **Why only a note:**
  - One member runs one tug write at a time per process.
  - The machine key is reached only after the check-in and distance checks, and is held for a few short queries.
  - Xì dách `openRound` waits the same way, and the database consult named this 5 s limit.
- **Optional fix:** in `withTugTx`, call `setLockTimeout(c)` from `src/server/xidach/tx.ts` first, and turn `isLockTimeout(err)` into the existing 503 `unavailable`, as `withShortLocks` does (`src/server/xidach/rounds.ts:290-303`).

**💭 2. Others can work out some losses from the room read**
- **Where:** `/home/user/simap/src/server/tug/read.ts:61-98`; signal at `src/server/tug/plays.ts:328`.
- **Risk:** anyone who can see the room can poll `GET /api/tug?roomId=`. If a player disappears before `until` and no entry appears in `wins`, that player lost.
- **Assessment:** no loss field is sent, so this meets the text of GAM-21 ("a loss is not announced"). It follows from two spec rules: the machine is free when the result arrives, and each end sends a signal. No code fix. SIM-295 should not show it as a loss.

**💭 3. A switch turned off at the same moment can let one start through (CWE-362)**
- **Where:** `/home/user/simap/src/server/tug/plays.ts:151`. The settings are read without a lock, and the start may then wait for the machine key.
- **Risk:** an Admin who turns off the game or points, or turns on the event ranking, just after that read can still see that one play start. It is paid for normally and can win at most its one reward.
- **Assessment:** the plan's Assumptions accept this for the game and points; the event ranking behaves the same way. It creates no unpaid play and no second reward. `TUG_AVAILABLE` is a code constant, so it has no such race.

**💭 4. Reads have no per-member limit**
- **Where:** `/home/user/simap/src/app/api/tug/route.ts:10` and `me/route.ts:9`.
- **Risk:** each read holds one connection for a short transaction of several queries, so a member sending many at once can compete for the pool.
- **Assessment:** the plan chose this, and a route test asserts it. See follow-ups.

## Checked, no problem found

**Paying less or not at all**
- The fee and reward come from constants, never from the body.
- The balance is read under the own member row lock, the one gifts and the event hold also take. The play and its −50 row commit together, and a ledger conflict throws and rolls both back.
- The seed is sent only after the fee is paid. Abandoning a match gives no refund, and a new start is refused until the match time is over.

**Being paid twice, or without a win**
- The client sends only `hold` and `input`; the server replays with the stored version, opponent and seed.
- The update has `where status = 'running'`. The reward is written only from the returned row, when `reward_paid` is true, in the same transaction. This is what the SIM-290 review asked for.
- Parallel results queue on the member row, and the second gets the stored answer. The partial unique index and the ledger key on play id back this up.
- The one retry on 23505 repeats a transaction that was fully rolled back.

**Reused, guessed or forged values**
- **Ids:** a play is found by org, own member id and play id, so another member's or org's play is 404. A reused request id returns the first play, with no new fee or seed.
- **Tiles:** x and y must match a machine placed in that room of the org before they reach a lock key or an insert, so a huge integer never reaches the `::int` cast.
- **Opponents:** the list is fixed, and the ladder is checked from this week's paid wins.
- **Weeks and times:** both come from the database clock, read after both locks. A result uses the play's own week. `ended_at` is the database clock too, as the SIM-290 review asked.
- **Rules version:** it must equal the current one before the fee. The replay uses the stored version.

**Bad or huge input**
- Bodies are capped at 8,192 bytes while streaming. Keys must match exactly.
- The replay refuses non-numbers, fractions, negative ticks, ticks going back, ticks of 300 or more, and over 1,000 entries, all before anything is stored.
- An early result is refused and writes nothing. A script that waits and sends perfect input is accepted (D257).

**Two tabs and two members**
- The lock order is member row, then machine key, then own play. The key text matches the migration header.
- "Busy" is read in a later statement, so it sees what the previous holder committed. I found no lock cycle with gifts, the event hold or xì dách; a deadlock is retried.

**When play is forbidden**
- The start itself requires `TUG_AVAILABLE`, the switch, points on and the event ranking off. This closes both SIM-292 notes.
- No route passes `available` or `deps`, and a test asserts it. A switch left on after a rollback still gives `tug_off`.
- Results skip these checks on purpose (GAM-18 *Stopping*).

**Project rules**
- **R1:** routes are the only entry, and all four new server files start with `import "server-only"`.
- **R6:** every query of org data uses `orgQuery` with the token's scope, and the member comes from the token's `sub`. D86 accounts get `not_allowed` before the transaction.
- **R7:** all four handlers use `withAuth`. The services return only 404, 409, 422 and 503, and the write gate adds 429. Every refusal comes before the first write.

**What others can read**
- The room read has the player, opponent, end time and wins of the last 5 s. It has no play id, seed, input, `hold`, `rewardPaid` or balance.
- Rooms hidden from the caller are 404. The `tug` signal holds only the org, room and kind.

**Errors and logs**
- The new code logs nothing. `withAuth` logs only the error code and answers 500 `internal`, so a database error's row detail, which could hold `input` and `hold`, does not get out.
- The new error texts are fixed strings.

**Replay cost**
- At most 300 steps over a short schedule, one at a time per member and process. An ended play is answered without a replay.

**Secrets:** none in the reviewed files.

## Follow-ups (out of scope)
- Consider one shared per-member limit for the game reads (tug-of-war, and any other game read without one).
- If note 1 is taken up, apply the same timeout to xì dách `openRound`.
- **SIM-296:** when `TUG_AVAILABLE` becomes true, the "not available" DB test must pass `false` explicitly, as the plan and the test comment say.
