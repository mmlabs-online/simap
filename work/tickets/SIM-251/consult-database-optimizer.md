# Consult — database-optimizer (SIM-251)

## Findings
- Ledger: `points_ledger(id, org_id, member_id, amount int, source, ref, reason, actor, reverses, earn_month date, created_at timestamptz)`. It is append-only. The sign check makes spends and reversals negative and all other sources positive. `music_refund` is positive, so it is not a spend.
- `earn_month` is set by the BEFORE INSERT trigger. A normal row gets `date_trunc('month', created_at at time zone 'Asia/Ho_Chi_Minh')`. A reversal copies the reversed row's `earn_month`. That only fixes the month. There is no stored week, so the week needs a join through `reverses`.
- `NOT_EARNED_SQL` (src/server/points/balance.ts) comes from `NOT_EARNED_SOURCES` in src/lib/points/sources.ts: `SPEND_SOURCES` (purchase, music_upload, music_queue, music_skip, ...) plus `music_refund` and `lottery_prize`. I only saw the first four spend sources. I did not read the rest of the list or whether the lottery ticket source is a spend, so check `SPEND_SOURCES` in full. `readMemberBalance` already has the all-rows pattern: `sum(amount)` over `org_id = $1 and member_id = $2`.
- `RANKING_SQL` (src/server/points/ranking.ts) is a CTE that sums earned for `earn_month = $2` and excludes `NOT_EARNED_SQL`. It joins `members` (active, not leaving, `tier is distinct from 'admin'`). The balance board should use the same member filter.
- Indexes:
  - `points_ledger_org_member_created_idx (org_id, member_id, created_at desc, id desc)`.
  - `points_ledger_org_month_member_idx (org_id, earn_month, member_id) include (amount) where source <> 'purchase'`.
  - `points_ledger_org_actor_month_idx`, which is partial and not useful here.
  - `points_ledger_org_reverses_key` unique on `(org_id, reverses) where reverses is not null`, plus the unique `(org_id, id)` and `(org_id, member_id, source, ref)`.
- EXPLAIN tests: src/server/points/ranking.db.test.ts, around lines 322-360. They drop competing indexes and assert that `RANKING_SQL` uses `points_ledger_org_month_member_idx`. Any new query needs the same kind of test only if the ticket wants a plan guarantee.

## Recommendations
No migration. Org-sized ledgers are small, and `org_id` is the leading column of every index, so every query below stays org-scoped and index-bounded. Use `$1 = org_id` via `orgQuery`, as the other readers do.

(1) Richest board, current balance per member. It needs a whole-org scan, which is fine because the ledger is bounded by org size. Do not use `points_ledger_org_month_member_idx`, because it excludes purchases.
```sql
select m.id, m.display_name, m.pixel_look_v2,
       greatest(least(sum(l.amount), 2147483647), -2147483648)::int as balance
  from points_ledger l
  join members m on m.org_id = $1 and m.id = l.member_id
 where l.org_id = $1
   and m.status = 'active' and m.left_org_at is null and m.removal_requested_at is null
   and m.tier is distinct from 'admin'
 group by m.id, m.display_name, m.pixel_look_v2
having sum(l.amount) > 0   -- decide in the spec whether zero or negative balances are listed
```
The planner will use the `org_id` prefix of the member index or the unique constraint indexes. Clamp as `readMemberBalance` does.

(2) Earned this week, Mon–Sun in Asia/Ho_Chi_Minh, with a reversal counted in the week of the row it reverses:
```sql
with b as (select date_trunc('week', now() at time zone 'Asia/Ho_Chi_Minh') as ws)  -- naive local Monday 00:00
select l.member_id, sum(l.amount) as earned
  from points_ledger l
  left join points_ledger o on o.org_id = l.org_id and o.id = l.reverses   -- the reversed row; null for non-reversals
  cross join b
 where l.org_id = $1
   and l.source not in (${NOT_EARNED_SQL})            -- keeps reversal rows, because 'reversal' is not in that list
   and l.earn_month >= date_trunc('month', b.ws)::date - interval '1 month'   -- redundant but index-friendly; see below
   and coalesce(o.created_at, l.created_at) at time zone 'Asia/Ho_Chi_Minh' >= b.ws
   and coalesce(o.created_at, l.created_at) at time zone 'Asia/Ho_Chi_Minh' <  b.ws + interval '7 days'
 group by l.member_id having sum(l.amount) > 0
```
- `date_trunc('week', ...)` is ISO Monday on a timestamp without time zone, so it needs no tz arithmetic. Always write `at time zone 'Asia/Ho_Chi_Minh'`, never `'UTC+7'`. In POSIX syntax `UTC+7` means UTC-7, which is a sign trap.
- A reversal row is joined to the reversed row's `created_at`, so it lands in the reversed row's week. This follows the OQ-149 rule, applied per week. The join uses `points_ledger_org_reverses_key` / `(org_id, id)`.
- Index-friendly bound: a week spans at most two months, so filter `l.earn_month in (month_of_ws, month_of_ws + 6 days)`. A reversal's `earn_month` equals the reversed row's, so this filter is correct for reversals too. That lets `points_ledger_org_month_member_idx` drive the scan, as in the ranking. Then the exact week filter is applied after the join. Prefer this two-month bound over my `- interval '1 month'` line above, which is looser than needed.
- Compute `ws` in TypeScript instead (a pure helper in `src/lib/points/`, next to `month.ts`, unit-tested) and pass `$2 = week start as timestamptz` and `$3 = $2 + 7 days`. That makes the week boundary testable with Vitest. Include a case at the Sunday 23:59 to Monday 00:00 boundary, and a reversal made in a later week.

(3) Net spend in the week = spends minus `music_refund`. This is shown as a positive number:
```sql
select l.member_id,
       -sum(l.amount) filter (where l.source in (${SPEND_SQL}))
       - sum(l.amount) filter (where l.source = 'music_refund') as net_spend
  from points_ledger l
 where l.org_id = $1 and l.created_at >= $2 and l.created_at < $3
   and l.source in (${SPEND_SQL}, 'music_refund')
 group by l.member_id
```
- Spends and refunds are not reversible (`NOT_REVERSIBLE_SOURCES`), so no reversal join is needed. A plain `created_at` range is correct.
- Better: `coalesce(sum(amount),0)` with `-` outside, which is the same thing: `-(sum(amount))` over the spend and refund sources, because spends are negative and refunds positive. Clamp to int. A refund of a spend from an earlier week can make a week's net negative, so decide whether to floor at 0 for display.
- Add `SPEND_SQL` as an exported constant beside `NOT_EARNED_SQL`, built from `SPEND_SOURCES`, with the same trusted-literal reasoning.
- Index: use `points_ledger_org_member_created_idx` with an `org_id` prefix and a heap filter on `created_at`. This is acceptable at org size. A partial index on `(org_id, created_at)` would be needed only for very large orgs, and it would be a High-path migration. I recommend not doing it.

Do the three in one `Promise.all` or three org-scoped queries through `orgQuery`. Join `members` only for display and the filter. Reuse `rankRows` / `topAndOwn` for the top-N and the own-rank row.

## Risks
- Week start by the DB clock vs. the app clock. If a test passes `now`, compute the week in app code, as `readRanking` does with its `now` parameter.
- The week query's reversal join and `coalesce(o.created_at, ...)` defeat the index on `created_at`. The `earn_month` pre-filter keeps it bounded. Without that filter the query is an org-wide scan.
- Kept in sync with `NOT_EARNED_SOURCES`: a new spend source must be added to `SPEND_SOURCES` or net spend will be wrong.
- Admin and inactive members: filter exactly like `RANKING_SQL` for board consistency, otherwise the same member shows in one board and not another. `members.tier` is display-only (R6, D127).
- Row counts for a plan test: EXPLAIN tests on the new queries are optional. If wanted, copy the `explainWithout` pattern. This is stable only with the competing indexes dropped.
- Privacy: PTS-10 says no member id, email or timestamp leaves the function. Keep that for all three boards.

## Open questions
- Are zero and negative balances shown on the richest board? Should the `having` stay `> 0`?
- Should the net spend be floored at 0 when refunds exceed spends in the week?
- Is `lottery_prize` excluded from the weekly earned, as the monthly ranking does through `NOT_EARNED_SOURCES`? I assumed yes. Also is the lottery ticket a spend source, and so part of net spend?
- Should the weekly board also hide Admins, as the monthly ranking does (D187)?
- Does the spec define the week as Monday 00:00 to Sunday 23:59:59 Asia/Ho_Chi_Minh, with "current week" fixed at request time?
