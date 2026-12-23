## Attempt 1

# Security review: SIM-264, attempt 1 (pet battle service and API)

**Verdict: no 🔴 blockers. 3 🟡, 6 💭.**
Static review only. I ran no tests, `EXPLAIN` or load. The DoS findings come from reading the code, the indexes and the pool settings.

## Findings

### 🟡 1. Room read scans the org's whole battle history (CWE-400)
`/home/user/simap/src/server/pet-battle/read.ts:35-37, 64-70`

**Risk**
- The query is `room_id = $2 and (status in ('open','running') or (status = 'finished' and ended_at >= $3))`.
- The only index on `room_id` is the partial `pet_battles_org_room_live_key` (migration `:81`). It cannot serve the `finished` arm, and no index covers `ended_at`.
- Postgres therefore has to read every `pet_battles` row of the org. Rows are kept indefinitely (GAM-12), including cancelled and expired ones.

**Scenario**
- Every viewer of an arena room re-reads on each `battle` signal, so cost is viewers × signals × history.
- With finding 2, one member can grow the history on purpose. Reads then approach the 5 s `statement_timeout` and hold the 5 pool connections (`db/pool.ts:15,18`), which all orgs share.

**Fix**
- Split the lookup in two. First read the live row with `status in ('open','running')`, which uses the partial index.
- Only if there is none, look for a recent result. That query needs an index such as `(org_id, room_id, ended_at) where status = 'finished'`.
- The index is a migration (High path), so it needs Ming's decision or a follow-up that lands before battles are enabled. The split alone helps only while a match is live.

### 🟡 2. No rate limit on open and cancel (CWE-770)
`/home/user/simap/src/server/pet-battle/challenge.ts:166-257`; routes `pet-battles/route.ts:29` and `[id]/cancel/route.ts:12`

**Risk**
- Opening costs nothing, and cancelling frees the arena and the member at once.
- The daily cap counts started matches only, so it does not limit this.

**Scenario**
- A checked-in member near the arena scripts open → cancel with a new `requestId` each time.
- Each cycle adds a permanent row and sends two `battle` signals. Every room viewer then re-reads (finding 1).
- It also keeps the arena `arena_busy` for most of the time.
- Chat and emotes already have limits (`too_many_messages`, `too_many_emotes`); battles have none.

**Fix**
- After the replay check and under the member lock, limit new challenges per member, for example 1 per 3 s and N per 10 minutes. Answer 429 with `Retry-After`, as chat does.
- An in-process limiter like the emote one is enough and needs no migration. A DB count by `opened_at` would have no matching index.
- The new code is not in the GAM-09 refusal list, so flag it as a spec addition.

### 🟡 3. One locked match can stall every battle write, and the shared pool (CWE-400, CWE-833)
`/home/user/simap/src/server/pet-battle/settle.ts:53-85`. Mode `"wait"` is used by all five battle POST routes and the settings PUT.

**Risk**
- In `"wait"` mode, each write first queues on every due match of the org, including unrelated ones. No `lock_timeout` is set, so each wait can last 5 s while holding a connection.
- Plan Approach 1 rejected the advisory lock to avoid this, but the `"wait"` sweep brings it back for writes.

**Scenario**
1. The member sync holds all member rows `for update` (`identity/sync.ts:124`).
2. Match A is overdue and ends. Its settler holds A's row and waits for `key share` on the members.
3. Fighters in unrelated match B post moves. Each sweep waits on A's row.
4. Five such requests use the whole pool. Requests from every org then fail after the 3 s connect timeout.
5. A B fighter can miss the 8 s window and lose 1 HP, or forfeit cookies after two misses.

**Fix**
- Use `"skip"` in the moves, give-up and cancel routes and in the settings PUT. `chooseMove`, `giveUpMatch` and `cancelChallenge` already handle their own overdue match under its lock.
- For open and accept, wait only on the match that matters (the caller's own, or the one in that room) and skip the rest.
- Set a short `lock_timeout` (for example 1 s, as `settleOwnBattle` does) on every settlement transaction. `settleOne` already accepts the parameter.
- Add a test: with match A locked, a move in match B answers without waiting.

### 💭 4. A member who left the org, or is being removed, can still play
`/home/user/simap/src/server/pet-battle/play.ts:43-48`
- `asFighter` resolves only the member id. The auth gate blocks `status = 'deactivated'` only (`members/gate.ts:22`).
- With a token that is still valid, a fighter whose `left_org_at` or `removal_requested_at` was set mid-match can keep choosing and win the pot. Open and accept refuse the same member.
- GAM-10 says only "deactivated", so this may be intended.
- **Fix:** decide and record it. To block, refuse moves for `notActive` members with a 409/422, never 403 (R7).

### 💭 5. Match ids answer differently to non-fighters
`challenge.ts:240-242, 311-320`
- Cancel by a non-challenger gives 422 `not_allowed` for an existing match and 404 for an unknown one.
- Accept gives `challenge_gone` or `no_arena` depending on state, even when the room has since been disabled (ROO-03).
- A User who saw the id earlier can learn that the match exists and whether it is still open. Ids are random UUIDs, and no names, stake or moves leak.
- **Fix (optional):** answer 404 on cancel to anyone who is not a fighter, and on accept when `findVisibleRoom` fails for the caller. The first changes the plan's API contract.

### 💭 6. An open replay ignores a changed body
`challenge.ts:150-163, 184-185`
- Re-sending a `requestId` with another `stake` or `roomId` returns 200 with the first challenge. No cookies move, and the answer shows the real stake.
- This matches D168 and the gift endpoint, so no change is needed. SIM-265 must show the stake from the answer, not from its form.

### 💭 7. A match that cannot settle is retried and logged on every request
`settle.ts:78-84`, `tx.ts:40-48`
- If settling one match always throws, every battle request in the org retries it and writes a log line without the match id. With 2 s polling this floods the log, and support cannot tell which stake is stuck.
- **Fix:** add the match id to the log entry (it is not secret) and log at most once per match per minute.

### 💭 8. The settle probe depends on the planner inferring the partial index
`settle.ts:24-28`
- `DUE_SQL` runs on every battle request and balance read. It should be able to use `pet_battles_org_room_live_key`, but only if Postgres derives the predicate from the `or`.
- **Fix:** add `b.status in ('open','running') and` explicitly, then confirm with `EXPLAIN`.

### 💭 9. Settings, arena and room state are read without a lock
`challenge.ts:95-103`
- An acceptance that overlaps an Admin switching battles off, or disabling the room, can still commit just after it. GAM-08 says "at once".
- The window is milliseconds and the match pays normally, so this is acceptable.

## Checked, no finding

| Focus | Result |
|---|---|
| Org scoping (R6) | Every data query goes through `orgQuery` with `org_id = $1`, and joins repeat `org_id`. Scope comes only from the token. |
| `members.tier` (D127) | Never selected. The caller uses `ctx.tier`; the challenger recheck uses the fixed `"user"`. |
| Disabled rooms (ROO-03) | The room read is 404 for Users. Open answers `no_arena` for both a disabled and an unknown room. A fighter keeps access to their own match, as planned. |
| Secret moves | `battleViewFor` copies field by field. The opponent gets only `opponentReady`, and a round left open by a give-up is never shown. Signals carry org, room and kind. Settlement and unhandled-error logs carry only the event and the error code. |
| Stakes | Spectators get `null` once the match starts, and `pot` and `cookies` are absent. |
| IDOR | Read, move and give-up are 404 for non-fighters. Request ids are looked up per member, so another member's id reveals nothing. |
| Double payout | Protected by the match row lock, the `status = 'running'` check, the unique ledger key with a throw on conflict, and the trigger that freezes ended rows. |
| Overspend | Both members are locked in id order before balance and cap are read. This is the same lock gifts take. |
| Late 401/403 (R7) | None. Domain refusals are 404, 409 or 422. |
| Input validation | Exact keys, canonical UUIDs, integer ranges and a move whitelist, with a capped body size. SQL is parameterised; the interpolated parts are constants. |
| R1, R3 | No layer breach or secret found in the reviewed files. |

## Follow-ups (out of scope)
- Index for recent finished matches by room (finding 1), if it is not done in this ticket.
- Ordered member lock in `src/server/identity/sync.ts` (already in the impl log). It also makes finding 3 less likely.
- Comment fix: `/home/user/simap/src/lib/pet-battle/gates.ts:5` cites OQ-348 for the 2-minute expiry; the spec cites OQ-346.

**Recommendation:** fix 3 now (small, no migration) and 2 now if Ming accepts the new 429. For 1, split the query now and get the index in before any org turns battles on.

## Attempt 2

# Security re-check: SIM-264, attempt 2 (pet battle service and API)

**Verdict: no 🔴 blockers, and no new 🟡 from the changes.** Findings 3 and 8 are resolved; 1 and 7 are partly resolved; 2 is open. Findings 1 and 2 should be closed before any org turns battles on.

This was a static review. I ran no tests or `EXPLAIN`; test results and query plans quoted below come from `impl-log.md`. Paths are under `/home/user/simap/`.

## Status of the earlier findings

| # | Earlier | Status | Left to do |
|---|---|---|---|
| 1. Room read scans battle history | 🟡 | **Partly resolved** | Index (Ming) |
| 2. No rate limit on open and cancel | 🟡 | **Open** | Ming's decision |
| 3. One locked match stalls all writes | 🟡 | **Resolved** | Small remainder, see N1 |
| 4. Leaving member can still play | 💭 | Open, unchanged | Decide and record |
| 5. Match ids answer differently to non-fighters | 💭 | Open, unchanged | Optional |
| 6. Open replay ignores a changed body | 💭 | No change needed (D168) | SIM-265 shows the stake from the answer |
| 7. Failing match retried and logged each time | 💭 | **Partly resolved** | Throttle |
| 8. Probe relies on planner inference | 💭 | **Resolved** | None |
| 9. Settings and room read without a lock | 💭 | Accepted, unchanged | None |

### 🟡 1. Room read: partly resolved
`src/server/pet-battle/read.ts:64-81`
- **Fixed:** the live match is read first with the exact predicate of the partial index. The impl log's `EXPLAIN` shows that index in use.
- **Correct:** both reads run in one repeatable-read snapshot, so a match cannot fall between them. Live still wins over finished, and org scope, room visibility and the hidden open challenge are unchanged.
- **Still open:** the second query (`:76-78`) has no matching index and runs whenever nothing is live. That is the normal state of an arena, and also the state after every cancel. The split therefore does not reduce the abuse case in finding 2.
- **Fix:** add an index such as `(org_id, room_id, ended_at) where status = 'finished'` (migration, High path).

### 🟡 2. Rate limit on open and cancel: open
`src/server/pet-battle/challenge.ts:166-257`
- Unchanged, as you said. One member near the arena can still loop open and cancel. Each cycle adds a permanent row and two room signals, and each signal triggers the unindexed read above for every viewer.
- **Fix:** a per-member limit on new challenges, checked after the replay lookup, answering 429 with `Retry-After`.
- The rate limit stops the abuse; the index handles normal growth. If only one can be done first, do the rate limit.

### 3. Locked match stalls writes: resolved
`src/server/pet-battle/settle.ts:61-101` and the routes
- Moves, give-up, cancel, settings and all reads now skip locked matches. Only open and accept wait, and only on matches that can block them.
- Every settlement transaction has a 1 s `lock_timeout`.
- **Cookie safety holds.** Moves, give-up and cancel still lock their own match and handle overdue state there. If a match stays unsettled, open and accept recheck everything under their locks, so they can only refuse.
- `settle.db.test.ts:174-234` covers the match A / match B scenario, the own overdue match, and which matches are waited on.

### 💭 7. Failure log: partly resolved
`src/server/pet-battle/settle.ts:73-75`, `tx.ts:43-52`
- The log now names the match. It still holds no move, stake or name.
- There is no throttle, so a match that can never settle still logs on every battle request in the org.
- **Fix (can be a follow-up):** log at most once per match per minute.

### 8. Due probe: resolved
`src/server/pet-battle/settle.ts:32` states `b.status in ('open', 'running')`. The impl log shows the partial index used with and without it.

## New observations from the changes

### 💭 N1. "Skip" does not cover the member locks
`src/server/pet-battle/settle.ts:69-71, 98-100`; `store.ts:158-163`
- `skip locked` applies to the match row only. When a due match ends, `finishMatch` still waits up to 1 s for the member rows, and the sweep handles due matches one after another.
- **Scenario:** the member sync holds all members while three unrelated matches are due to end. A move in a fourth match can wait about 3 s of its 8 s window. Before, a single wait could take 5 s.
- The impact is small: the sync transaction should be short, and the number of matches is bounded by the number of arenas. The new tests hold the match row only, so they do not cover this case.
- **Fix (optional):** cap the whole sweep at about 1 s, or take the member locks with `nowait` when not waiting.

### 💭 N2. The actions' own transactions have no lock timeout
`src/server/pet-battle/play.ts:42-45`, `challenge.ts:175-181, 293-299`
- Open, accept, moves and give-up can still wait up to the 5 s `statement_timeout` on their own member or match row. This was already so in attempt 1, and gifts lock the sender's row the same way.
- It no longer spreads to unrelated matches, except through the shared pool of 5 connections.
- **Fix (optional):** a shorter `lock_timeout` here too, with `55P03` answered as 503.

### 💭 N3. Lock timeouts share the failure event
`src/server/pet-battle/settle.ts:73-75`
- Ordinary contention now logs `pet_battle_settle_failed` with code `55P03`, which could trigger false alarms.
- **Fix (optional):** exclude `55P03` from alerts, or give it its own event name.

## Checked in the changed code, no finding
- **Org scope (R6):** the new sweep query limits `pet_battles`, `members` and the named challenge to the token's org. Another org's match id matches nothing.
- **Injection:** `matchId`, `roomId` and `sub` are bound parameters. The lock timeout is a constant.
- **Who controls the wait:** ids are validated before the sweep and `sub` comes from the token. A caller naming someone else's match gains only a bounded wait.
- **Double payout:** the match lock, the `status = 'running'` check and the ledger key are unchanged.
- **Secrets, R7, D127:** no change to the view or signals, no late 401/403, and no use of `members.tier`.
- **Comment:** `gates.ts:5` now cites OQ-346.

## Recommendation
Attempt 2 can pass the security review. Record these as conditions for turning battles on in any org:
1. Rate limit on open and cancel (finding 2).
2. Index for recent finished matches (finding 1).

Findings 4, 5 and 7 and N1 to N3 can be follow-ups.
