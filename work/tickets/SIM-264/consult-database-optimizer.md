## SIM-264 database consult

**No migration or new index is needed.** Also leave `src/server/identity/**` and `src/server/http/**` alone, since both are High paths (`.github/risk-tiers.yml:18-19`).

### Findings
- `src/server/identity/sync.ts:124` locks all org members `for update` with no order. It can deadlock with any transaction that touches two members, including implicit FK `KEY SHARE` locks from ledger inserts.
- Spends lock the member `for no key update` (`gifts.ts:68`, `points/music-charge.ts:37-43`). `KEY SHARE` is compatible with it (`gifts.ts:17-20`).
- `withTx` (`server/db/tx.ts:10-27`) has no retry. `statement_timeout` is 5 s and the pool has 5 connections (`server/db/pool.ts:15-18`).
- The migration has a live-match partial index by room (`:81`), per-fighter started indexes (`:84-87`) and the fighters primary key (`:118`). These cover every query below.
- Updating `opponent_id` or `accept_request_id` changes unique-key columns (`:61`), so it takes a full row update lock.
- `insertLedgerRow` uses untargeted `on conflict do nothing` (`ledger.ts:52`).

### Recommendations

**1. Lock order** (AC2, AC3)

| Path | Order |
|---|---|
| open | own member `no key update`, then insert match |
| accept | both members `where id = any($2) order by id for no key update`, then match `for update`, then ledger |
| move, give up | match `for update`, then (if finishing) both members `order by id for key share`, then ledger |
| cancel, expire | match only |
| settle | match `for update`, then members `key share` by id, then ledger |

- For accept, read `challenger_id` unlocked first (it never changes), then lock and recheck `status='open'` and expiry.
- Settlement must never take `no key update` or `update` on members. With `key share` only, it cannot cycle with accept, gifts or other spends.
- Read balances, the cap and fighter rows in statements after the member locks.
- Never hold two match locks in one transaction.

**2. Deadlock and retry** (ticket Risk)
- Add a helper local to pet battle that re-runs the whole `withTx` on `40P01`, at most 3 attempts. All writes and `pg_notify` roll back, so this is safe.
- Do not add `order by id` to `sync.ts` here (High path). Retry covers our side. If Postgres picks the sync as victim, that sync fails once; record ordering it as a follow-up.
- Map `23505` outside the transaction, as `lottery/buy.ts:111-121` does:
  - `pet_battles_org_room_live_key`: `arena_busy`
  - `pet_battle_fighters_pkey`: `already_in_battle`
  - `..._open_request_key` / `..._accept_request_key`: replay

**3. Settle transaction** (AC3)
1. Lock the match. If it is not `running`, return.
2. Read `clock_timestamp()` after the lock, never before and never `now()`.
3. Read the rounds, run `advance`, upsert the `changed` rounds.
4. If there is a result, lock the members, then write ledger rows with `ref` = match id and actor `system`. Amounts come from the locked row: `2 × stake` payout, or two refunds. Throw if `inserted` is false (as `gifts.ts:161`).
5. Update to `finished` with `outcome`, `winner_id` and `ended_at = result.endedAt`, `where status='running'`, then notify.

- The lock plus status check is what gives a single payout; the ledger key does not.
- A move uses the same transaction. A `pickMove` refusal must return normally so overdue rounds commit (`lib/pet-battle/match.ts:6-8`).
- A re-sent move or give-up on a finished match is answered from the stored rows without calling `pickMove` or `giveUp`.

**4. Lazy settlement** (AC5)
- Run it **before** the action transaction, one transaction per match, so a refusal or action retry does not undo it.
- Gate with one unlocked read so idle requests open no transaction (as `lottery/settle.ts:355-370`). Due means either:
  - `status='open'` and `opened_at <= clock_timestamp() - interval '2 minutes'`
  - `status='running'` with an unresolved round whose deadline has passed (`exists` on the rounds primary key)
- For open and accept, always settle the rows that could block: the room's live row and the live rows of the caller and challenger (through `pet_battle_fighters`).
- Sweep other org rows, oldest first, with a limit of about 5 running matches and 20 expiries. Catch errors per match so one bad row does not block the rest.
- Expiry, avoiding the `LIMIT` hazard:
```sql
with due as materialized (
  select id from pet_battles
  where org_id = $1 and status = 'open' and opened_at <= clock_timestamp() - interval '2 minutes'
  order by opened_at limit 20 for update skip locked)
update pet_battles b set status = 'expired', ended_at = b.opened_at + interval '2 minutes'
from due where b.org_id = $1 and b.id = due.id and b.status = 'open'
returning b.room_id
```
- **Balance read** (`app/api/points/me/route.ts:17`): settle only the caller's own match, found by `members.sub` then the fighters primary key, using `skip locked`. Do it regardless of points or battles being off (AC6).
  - I suggest awaiting it inside a catch, so the returned balance includes the payout. The lottery call there is detached, so this is a deliberate difference.

**5. Daily cap** (AC1)
```sql
select coalesce(sum(stake), 0)::int from pet_battles
where org_id = $1 and (challenger_id = $2 or opponent_id = $2)
  and started_at >= (date_trunc('day', $3::timestamptz at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh')
  and not (status = 'finished' and outcome in ('draw', 'void'))
```
- Refuse if `used + stake > cap`. Check both members at accept, under their locks, with `$3` equal to the `started_at` you write.

**6. Idempotency** (AC7)
- **Open:** after the member lock and before any gate, look up `(challenger_id, open_request_id)` and return that row whatever its status.
- **Accept:** look up `(opponent_id, accept_request_id)` first. The same id used on another match is a refusal (`not_allowed`).
- Insert round 1 (`firstRound`) in the accept transaction.
- **Cancel:** repeating it on an already cancelled row returns success.

### Risks
- **Challenger recheck and tier:** `checkKioskReach` (`lottery/near.ts:24-33`) needs a `sub` and a tier. Do not pass the challenger's `members.tier` (D127, R6). Check the room is enabled first, then pass the lowest tier.
- **Move leak through logs:** a Postgres check-violation `detail` can contain the whole round row. Log the SQLSTATE only, as `lottery/settle.ts:378-387` does (AC4).
- **Refusals that write:** a failed challenger recheck cancels the challenge and returns 409 (GAM-09), and lazy settlement may write before any refusal. Return normally so both commit. Neither is a 401/403, so R7 holds, but AC1's "before any write" should be read as "before the action's own writes".
- **Pool:** never take a second pool connection inside a transaction.
- **Signal:** add `battle` to `ROOM_SIGNAL_KINDS` (`src/lib/realtime/signal.ts:4`).
- **DB tests:** add a forced deadlock or retry case against a `for update` over members, parallel settle against give-up, and a balance read with points off.

### Open questions
- If `max_stake` or the cap drops below an open challenge's stake, what should accept do? My suggestion is to treat it as the challenger no longer qualifying (cancel, `challenge_gone`). The spec does not say for the max stake.
