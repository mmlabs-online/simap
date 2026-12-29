## SIM-293 database consult (read-only; from reading code, nothing was run)

**Verdict: no schema change and no new migration.** Existing constraints and indexes cover the design.

### Findings
- `withTx` uses a plain `begin` (`src/server/db/tx.ts:13`), and I found no isolation override on these write paths, so assume READ COMMITTED. Each statement takes a new snapshot. After a row or advisory lock wait, only a **later** statement is sure to see the holder's other commits.
- `now()` is frozen at `begin`, before any lock wait. Read the DB clock **after the locks** with `dbNow` (`pet-battle/store.ts:37`) and pass it as a parameter. This still meets the ticket's "database time" note.
- Two running plays per member cannot exist (`20261229110000_tug.sql:84`). "Two parallel results" therefore means the same play sent twice, and the weekly-paid index (`:86`) should be unreachable through the service.
- Spending paths lock the own member row `for no key update` (`gifts.ts:68`, `unlock.ts:64`, `music-charge.ts:41`, `lottery/buy.ts:147`, `xidach/rounds.ts:109`). Battle accept locks both members in id order (`challenge.ts:329-330`). The event hold takes all members in id order (`event-hold.ts:110`).

### Recommendations

**Wrapper.** Use `withBattleTx` (deadlock retry) and strip pg error detail as `xidach/tx.ts:13` does: a failing row holds `input` and `hold`. Consider a per-member gate like `asBattleWrite`; the client must then re-send on 429.

**Start** (AC 1, 2, 5, 7). Outside the tx, D86 accounts get 422 `not_allowed`.
1. Own member `for no key update`; missing or not active: `not_allowed`.
2. Look up `(org, member, request_id)`. A hit returns the stored setup, before any gate; a different room, tile or opponent is `not_allowed`.
3. Room visible (else 404). Then require `available && TUG_AVAILABLE`-style switch (inject `available` for tests) and `readTugEnabled`, then `readPointsSettings().enabled` and `!eventRankingOn`.
4. Machine: `layout_fixtures` by org, room, `tile_x`, `tile_y`, sprite key (extend `arena.ts:12`); disabled room or none: `no_machine`. Then `checkKioskReach`.
5. Own running play: if `match_ends_at > dbNow`, `already_playing`. Check this before busy, or your own play reads as `machine_busy`.
6. Ladder: opponents with `reward_paid` for this week. The first win always pays, so paid rows equal beaten ones.
7. `readMemberBalance().spend >= TUG_FEE`.
8. Machine advisory lock, key as in the migration header. Normalise the room id with `$n::uuid::text`, so letter case cannot give two keys.
9. **New statement:** busy if this tile has `status='running' and match_ends_at > clock_timestamp()`.
10. `now = dbNow`. Close own overdue play: `update ... set status='unfinished', ended_at=now where org_id, member_id, status='running' and match_ends_at <= now returning room_id`.
11. Insert with `started_at=now`, `week = date_trunc('week', now at time zone 'Asia/Ho_Chi_Minh')::date`, `match_ends_at = now+18 s`, `result_until = match_ends_at+120 s`.
12. Insert the ledger fee (throw if `inserted:false`), then `notifyRoom` for the new room and any closed play's room.

Map a 23505 on `request_key` by rerunning once, and on `member_live_key` to `already_playing`. Refusals in 1-9 precede all writes (R7).

**Lock order.** Member → machine advisory → own play row. A machine-lock holder already has its member row and waits for no other member, so I see no cycle with gifts, unlocks, lottery, music, battles, xì dách, the event hold or sync (`identity/sync.ts:124`). Do not take the event-hold advisory key; if it is ever added, it goes before the member lock.

**Settings changes.** Plain reads are enough, as in `lottery/buy.ts:154`. A switch committing between the read and the insert lets that one play through, and it finishes and pays. Adding `for share` on the two settings rows would close this; I would not.

**Result** (AC 3, 4, 6, 7)
1. Own member `for no key update`. Do not apply `notActive`, points or game gates.
2. Read the play `where org_id, id, member_id` (miss: 404, including another member's).
3. `won` or `lost`: return the stored answer. `unfinished`: `play_closed`.
4. `now = dbNow`; `now > result_until`: `play_closed`, no write.
5. `tugReplay` with `rules_version`, the opponent id mapped from `no`, `Number(seed)` (pg returns a string) and `hold ? 'hold' : 'tap'`. Check opponent and seed first. Invalid: 422.
6. `now - started_at < 3000 + endTick*50` ms: 422 `invalid_timeline`, no write; the play stays running.
7. One update:
```sql
update tug_plays p set status=$3, ended_at=$4, hold=$5, input=$6,
  reward_paid = ($3='won' and not exists (select 1 from tug_plays q
    where q.org_id=p.org_id and q.member_id=p.member_id and q.week=p.week
      and q.opponent=p.opponent and q.reward_paid))
where p.org_id=$1 and p.id=$2 and p.status='running'
returning reward, reward_paid, room_id
```
The subquery is safe because the member lock came in an earlier statement. `week` is the row's, so it is the start week.

8. Only if the returned `reward_paid` is true, insert `tug_reward` (`ref` = play id, actor `system`); throw if not inserted. Then `notifyRoom`.

**Backstop for the weekly index.** On 23505 `tug_plays_org_member_week_paid_key`, rerun the whole transaction once. The rerun sees the committed paid row and stores an unpaid win. Do not catch it inside the aborted transaction.

**Guard trigger** (`:96-118`). `running` → `won`, `lost` or `unfinished` passes, as the setup columns stay untouched. The state and result checks hold if step 10 and step 7 write as above (`unfinished` has null `hold` and `input`). `[]` and odd-length input pass. An ended row gives 0 rows under `status='running'`, so the trigger does not fire.

**Event hold.** No extra code. A reward committed after the hold stays with the member (GAM-22). The fee is serialised with the hold by the member lock.

**Indexes**

| Query | Index |
|---|---|
| Start re-send | `tug_plays_request_key` |
| Own running play | `..._member_live_key` |
| Busy tile, room machines | `..._room_running_idx` |
| Ladder, paid check | `..._week_paid_key` |
| Result | primary key |
| Win line | `..._room_won_idx` |
| Machine lookup | `layout_fixtures_org_room_idx` |
| Balance | ledger `(org_id, member_id, ...)` |

### DB tests (deterministic)
Seed plays by direct insert with past or future times, since the guard forbids changing them later. For races, hold a lock from a second client and poll `pg_stat_activity` until the expected **count** of waiters is reached (`waitForLockWait`, `src/test/db/fixtures.ts:134`, only checks for one or more).
- Busy, separate statement: client T takes the machine key and inserts B's running play; A's start waits; commit; A gets `machine_busy`, no charge.
- Two members on one machine: hold the machine key until both wait; one 201, one busy.
- One member on two machines with 50 cookies: hold the member row; one start, one ledger row.
- Start against a gift with 50 cookies: exactly one succeeds. Start against an event hold: balance never below 0.
- Same result twice in parallel: hold the member row; one reward row, identical answers.
- Second win in the week: unpaid. Sunday 23:59:59 UTC+7 start with a future `result_until`: pays in the old week.
- Late, too early, `unfinished` then result, re-sent start with the game off, other org 404, result with points off.
- After each money case: every paid play has exactly one reward row and no reward lacks a play.
- The weekly 23505 retry cannot be provoked in the real DB (live index); test it with a fake pool or leave it noted.

### Risks
- Reversals take no member lock (`reversals.ts:43-80`), so "never below 0" is guaranteed against spends and holds, not against an Admin reversal. This predates the ticket.
- A machine-lock wait is bounded by `statement_timeout` 5 s (`db/pool.ts:18`) and holds one of 5 connections.
- The machine frees 18 s after `started_at`, slightly before the browser's match ends.
- The client has the seed, so a script can compute a winning input (accepted, D257).

### Open questions
- Should a member who is removed or has left the org during a play still be paid? I assumed yes ("a running play finishes and pays"); the spec does not name this case.
