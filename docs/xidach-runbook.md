# Xì dách: repairing a round that cannot settle

A dealt round that is not as it must be is never computed from: it pays nobody, its members cannot play another round
in that organization, and an event hold answers `xidach_running`. Only a bug or a manual SQL change can cause this.
The app logs, at most once a minute per round, error code and reason:

```json
{"event":"xidach_settle_failed","code":"error","reason":"repeated_card","roundId":"<round id>"}
```

- `code` `error`: the round failed a check of the app. `reason` names it: `deck`, `hand_size`, `repeated_card`,
  `not_deck_order`, `seats`, `bet_total`, `result`, `holds_mismatch`, `ledger_conflict`, `hand_write` or `round_write`.
- `code` `55P03`: the round was busy (lock timeout). It is not broken. If it goes on for the same round for more than
  2 minutes, a session is stuck: find it and end it on the database side.

  ```sql
  select pid, usename, state, xact_start, pg_blocking_pids(pid) as blocked_by
    from pg_stat_activity where datname = current_database() and state <> 'idle' order by xact_start;
  ```

- Any other code is a database error: fix its cause first, the next request settles the round by itself.

## Rules

- You run these in your own `psql` session. Credentials are never written here, in a ticket or in a chat.
- Run the read-only queries first and keep their output with the incident note.
- Never select, copy or paste `deck`, `cards` or `banker_cards`: the round is live and they are secret (GAM-17).
- Never update `deck`, `cards`, bets or hold rows. The repair below ends the round as a tie for every player.
- The repair writes to production. Take a backup first, and do it only when you have decided to.

## 1. Read only

Set the round id and look up its organization:

```sql
\set VERBOSITY terse
\set ON_ERROR_STOP on
\set round '00000000-0000-0000-0000-000000000000'
select org_id from xidach_rounds where id = :'round';
```

Set the organization id it shows, then read in a read-only transaction. No card is shown.

```sql
\set org '00000000-0000-0000-0000-000000000000'
begin transaction read only;

-- The round. `overdue`: its deadline passed more than 2 minutes ago.
select status, bank, bet_total, deadline_at, deadline_at < now() - interval '2 minutes' as overdue, dealt_at,
       ended_at, cardinality(deck) as deck_size, cardinality(banker_cards) as banker_count
  from xidach_rounds where org_id = :'org' and id = :'round';

-- Two of the checks over the whole table.
select (select count(*) <> count(distinct c.card)
          from (select unnest(r.banker_cards) as card
                union all
                select unnest(h.cards) from xidach_hands h where h.org_id = r.org_id and h.round_id = r.id) c
       ) as repeated_card,
       r.bet_total <> (select coalesce(sum(h.bet), 0) from xidach_hands h
                        where h.org_id = r.org_id and h.round_id = r.id) as wrong_bet_total
  from xidach_rounds r where r.org_id = :'org' and r.id = :'round';

-- Its hands.
select h.seat, h.member_id, h.bet, cardinality(h.cards) as card_count, h.ended, h.result is not null as has_result,
       h.cards <@ r.deck[1:(cardinality(r.banker_cards)
         + (select sum(cardinality(x.cards)) from xidach_hands x
             where x.org_id = r.org_id and x.round_id = r.id))::int] as in_deck_order,
       h.cards && r.banker_cards as shares_banker_card
  from xidach_hands h join xidach_rounds r on r.org_id = h.org_id and r.id = h.round_id
 where r.org_id = :'org' and r.id = :'round' order by h.seat;

-- What was held and what was returned. A live round has holds only.
select l.member_id, l.source, l.amount, l.ref
  from points_ledger l join xidach_rounds r on r.org_id = l.org_id
 where r.org_id = :'org' and r.id = :'round' and l.source in ('xidach_hold', 'xidach_return')
   and (l.ref = r.id::text
        or l.ref in (select h.id::text from xidach_hands h where h.org_id = r.org_id and h.round_id = r.id))
 order by l.created_at;

rollback;
```

## Go on only when all of this is true

A healthy running round also has status `players` or `banker`, holds only and one hold per member. Ending one as a tie
destroys its result for good.

1. `overdue` is `t`.
2. The log has a `xidach_settle_failed` line for this round, with a `code` other than `55P03`, **newer than
   `deadline_at`**. A round is only settled when a request reads it: without such a line, have a member of that
   organization open the room with the table, then look again. A healthy overdue round then ends by itself.
3. The status is `players` or `banker`, the ledger rows are holds only, and there is one hold for the banker (`ref` =
   round id, `bank`) and one for each hand (`ref` = hand id, 2 x `bet`).

Otherwise stop and report what you see. A `betting` round needs no repair while its deadline is ahead: without a bet it
is cancelled by the next read, with a bet it is dealt. If a `betting` round with a bet is still there after its
deadline, stop and report it; the repair below does not end it.

## 2. Repair: end the round, everybody gets their hold back

In the same `psql` session (`org` and `round` still set). Every statement repeats the condition, so it changes nothing
on a round that is not overdue.

```sql
\set VERBOSITY terse
\set ON_ERROR_STOP on
begin;
set local lock_timeout = '5s';

-- One row. No row: `rollback;` and stop.
select status from xidach_rounds
 where org_id = :'org' and id = :'round' and status in ('players', 'banker')
   and deadline_at < now() - interval '2 minutes'
   for update;

update xidach_hands set ended = true, result = 'tie', amount = 0
 where org_id = :'org' and round_id = :'round' and result is null
   and exists (select 1 from xidach_rounds r
                where r.org_id = :'org' and r.id = :'round' and r.status in ('players', 'banker')
                  and r.deadline_at < now() - interval '2 minutes');

insert into points_ledger (org_id, member_id, amount, source, ref, actor)
select l.org_id, l.member_id, -l.amount, 'xidach_return', l.ref, 'system'
  from points_ledger l join xidach_rounds r on r.org_id = l.org_id
 where r.org_id = :'org' and r.id = :'round' and r.status in ('players', 'banker')
   and r.deadline_at < now() - interval '2 minutes' and l.source = 'xidach_hold'
   and (l.ref = r.id::text
        or l.ref in (select h.id::text from xidach_hands h where h.org_id = r.org_id and h.round_id = r.id));

update xidach_rounds set status = 'finished', deadline_at = null, ended_at = clock_timestamp()
 where org_id = :'org' and id = :'round' and status in ('players', 'banker')
   and deadline_at < now() - interval '2 minutes';

-- Must be: 0, and as many rows as twice the number of players plus 2.
select sum(l.amount) as net, count(*) as ledger_rows
  from points_ledger l join xidach_rounds r on r.org_id = l.org_id
 where r.org_id = :'org' and r.id = :'round' and l.source in ('xidach_hold', 'xidach_return')
   and (l.ref = r.id::text
        or l.ref in (select h.id::text from xidach_hands h where h.org_id = r.org_id and h.round_id = r.id));
```

`commit;` only when the first query gave one row and the last gives those numbers, else `rollback;`. Do it at once: the
open transaction blocks the round. After the commit the round's members can play again and the log line stops. Then find
the cause before turning anything else on.
