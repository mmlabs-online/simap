# Xì dách: repairing a round that cannot settle

A dealt round that is not as it must be is never computed from: it pays nobody, its members cannot play another round
in that organization, and an event hold answers `xidach_running`. Only a bug or a manual SQL change can cause this.
The app logs, at most once a minute per round and error code:

```json
{"event":"xidach_settle_failed","code":"error","roundId":"<round id>"}
```

A `code` of `55P03` is a busy round (lock timeout), not a broken one. Any other code is a database error: fix its cause
first, the next request settles the round by itself.

## Rules

- You run these in your own `psql` session. Credentials are never written here, in a ticket or in a chat.
- Run the read-only queries first and keep their output with the incident note.
- Never select, copy or paste `deck`, `cards` or `banker_cards`: the round is live and they are secret (GAM-17).
- Never update `deck`, `cards`, bets or hold rows. The repair below ends the round as a tie for every player.
- The repair writes to production. Take a backup first, and do it only when you have decided to.

## 1. Read only

Set the round id, then open a read-only transaction:

```sql
\set round '00000000-0000-0000-0000-000000000000'
begin transaction read only;

-- The round. No card is read.
select org_id, status, bank, bet_total, deadline_at, dealt_at, ended_at,
       cardinality(deck) as deck_size, cardinality(banker_cards) as banker_count
  from xidach_rounds where id = :'round';

-- Its hands, and which check of the app fails.
select h.seat, h.member_id, h.bet, cardinality(h.cards) as card_count, h.ended, h.result is not null as has_result,
       h.cards <@ r.deck[1:(cardinality(r.banker_cards)
         + (select sum(cardinality(x.cards)) from xidach_hands x where x.round_id = r.id))::int] as in_deck_order,
       h.cards && r.banker_cards as shares_banker_card
  from xidach_hands h join xidach_rounds r on r.org_id = h.org_id and r.id = h.round_id
 where r.id = :'round' order by h.seat;

-- What was held and what was returned. A live round has holds only.
select l.member_id, l.source, l.amount, l.ref
  from points_ledger l join xidach_rounds r on r.org_id = l.org_id and r.id = :'round'
 where l.source in ('xidach_hold', 'xidach_return')
   and (l.ref = r.id::text
        or l.ref in (select h.id::text from xidach_hands h where h.round_id = r.id))
 order by l.created_at;

rollback;
```

Go on only when the status is `players` or `banker`, the rows are holds only, and there is one hold for the banker
(`ref` = round id, `bank`) and one for each hand (`ref` = hand id, 2 x `bet`). Otherwise stop and report what you see.
A `betting` round needs no repair: without a bet it is cancelled, with a bet it is dealt.

## 2. Repair: end the round, everybody gets their hold back

```sql
begin;
set local lock_timeout = '5s';
select status from xidach_rounds where id = :'round' and status in ('players', 'banker') for update;  -- one row

update xidach_hands set ended = true, result = 'tie', amount = 0
 where round_id = :'round' and result is null;

insert into points_ledger (org_id, member_id, amount, source, ref, actor)
select l.org_id, l.member_id, -l.amount, 'xidach_return', l.ref, 'system'
  from points_ledger l join xidach_rounds r on r.org_id = l.org_id and r.id = :'round'
 where r.status in ('players', 'banker') and l.source = 'xidach_hold'
   and (l.ref = r.id::text
        or l.ref in (select h.id::text from xidach_hands h where h.round_id = r.id));

update xidach_rounds set status = 'finished', deadline_at = null, ended_at = clock_timestamp()
 where id = :'round' and status in ('players', 'banker');

-- Must be: 0, and as many rows as twice the number of players plus 2.
select sum(l.amount) as net, count(*) as ledger_rows
  from points_ledger l join xidach_rounds r on r.org_id = l.org_id and r.id = :'round'
 where l.source in ('xidach_hold', 'xidach_return')
   and (l.ref = r.id::text
        or l.ref in (select h.id::text from xidach_hands h where h.round_id = r.id));
```

`commit;` only when the check gives those numbers, else `rollback;`. After the commit the round's members can play
again and the log line stops. Then find the cause before turning anything else on.
