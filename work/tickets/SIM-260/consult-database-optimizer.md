# SIM-260 consult: database (pet battle schema)

Read-only. I ran no database, tests or EXPLAIN, so the DDL below is a proposal that has not been executed. Paths are relative to `/home/user/simap/`.

## Findings

1. **Latest bodies to copy**
   - `points_ledger_before_insert()` and both ledger checks: `db/migrations/20261221100000_cookie_gifts.sql:59-95`.
   - `map_items_seed`: `db/migrations/20261217200100_map_items_xmas.sql:20-116`.
   - SIM-255 is still `PLANNING` with no plan (`work/backlog.md:492`) and will replace the seed again (`work/tickets/SIM-255/ticket.md:34-35`). Rebase on it.
2. **"At most one of each per member and match" already holds** if `ref` = match id, through `unique (org_id, member_id, source, ref)` (`db/migrations/20261209120000_points_ledger.sql:26`).
3. **`SPEND_SOURCES` does not need splitting.** It feeds `NOT_EARNED`, `NEGATIVE` and `SPEND_SQL` (`src/lib/points/sources.ts:32-55`, `src/server/points/balance.ts:10`). Add the battle sources to the derived lists only.
4. **The boards then behave as GAM-12 asks** (`docs/spec-v1.md:3961-3964`). Richest sums everything, earners count only `kudos` and `gift_received`, and spenders use `SPEND_SQL` plus `music_refund` (`src/server/points/ranking.ts:30-57`).
5. **Two partial indexes on the match table cannot enforce one match per member.** They miss "challenger in one match, opponent in another".
6. **Spec:** `room` is a plain value, so a deleted room keeps the record (`docs/spec-v1.md:183`). This settles the architect's open question 8.
7. **The architect consult is superseded** on names (`battle_*`), one arena per room rather than per org (`docs/spec-v1.md:878-881`), and more than one match per org.

## Recommendations

### 1. Tables (R6, R2; AC "one open or running", "challenger = opponent")

```sql
set local lock_timeout = '5s';

create table battle_settings (
  org_id uuid not null,
  enabled boolean not null default false,
  max_stake integer not null default 20,
  daily_stake_cap integer not null default 50,
  updated_by uuid null,                       -- actor sub
  updated_at timestamptz not null default now(),
  constraint battle_settings_pkey primary key (org_id),
  constraint battle_settings_stake_check check (max_stake between 1 and 1000),
  constraint battle_settings_cap_check check (daily_stake_cap between 1 and 10000 and daily_stake_cap >= max_stake)
);

create table battle_matches (
  id uuid not null default gen_random_uuid(),           -- ledger ref
  org_id uuid not null,
  room_id uuid not null,                                -- no FK (spec §4)
  challenger_id uuid not null,
  opponent_id uuid null,
  challenger_pet_id uuid not null,                      -- rewritten at accept ("fixed at the start")
  opponent_pet_id uuid null,
  stake integer not null,
  open_request_id uuid not null,
  accept_request_id uuid null,
  status text not null default 'open',
  outcome text null,
  winner_id uuid null,
  due_at timestamptz null,                              -- challenge expiry, or current round deadline
  opened_at timestamptz not null default now(),
  started_at timestamptz null,
  ended_at timestamptz null,
  constraint battle_matches_pkey primary key (org_id, id),
  constraint battle_matches_challenger_fkey foreign key (org_id, challenger_id) references members (org_id, id),
  constraint battle_matches_opponent_fkey foreign key (org_id, opponent_id) references members (org_id, id),
  constraint battle_matches_challenger_pet_fkey foreign key (org_id, challenger_pet_id) references wardrobe_items (org_id, id),
  constraint battle_matches_opponent_pet_fkey foreign key (org_id, opponent_pet_id) references wardrobe_items (org_id, id),
  constraint battle_matches_open_request_key unique (org_id, challenger_id, open_request_id),
  constraint battle_matches_accept_request_key unique (org_id, opponent_id, accept_request_id),
  constraint battle_matches_not_self_check check (challenger_id <> opponent_id),
  constraint battle_matches_stake_check check (stake between 1 and 1000),
  constraint battle_matches_status_check check (status in ('open','cancelled','expired','running','finished')),
  constraint battle_matches_state_check check (
    (status in ('open','cancelled','expired')
      and opponent_id is null and opponent_pet_id is null and accept_request_id is null and started_at is null)
    or (status in ('running','finished')
      and opponent_id is not null and opponent_pet_id is not null and accept_request_id is not null and started_at is not null)),
  constraint battle_matches_times_check check (
    (status in ('open','running')) = (due_at is not null)
    and (status in ('open','running')) = (ended_at is null)),
  constraint battle_matches_outcome_check check (
    case when status = 'finished'
      then outcome is not null and outcome in ('win','forfeit','draw','void')
           and (winner_id is not null) = (outcome in ('win','forfeit'))
      else outcome is null and winner_id is null end),
  constraint battle_matches_winner_check check (winner_id is null or winner_id = challenger_id or winner_id = opponent_id)
);

create unique index battle_matches_org_room_active_key
  on battle_matches (org_id, room_id) where status in ('open','running');
create index battle_matches_org_due_idx
  on battle_matches (org_id, due_at) where status in ('open','running');
create index battle_matches_org_challenger_started_idx
  on battle_matches (org_id, challenger_id, started_at) where started_at is not null;
create index battle_matches_org_opponent_started_idx
  on battle_matches (org_id, opponent_id, started_at) where started_at is not null;

create table battle_rounds (
  org_id uuid not null,
  match_id uuid not null,
  round_no smallint not null,
  deadline_at timestamptz not null,
  challenger_move text null,
  opponent_move text null,
  challenger_damage smallint null,
  opponent_damage smallint null,
  resolved_at timestamptz null,
  constraint battle_rounds_pkey primary key (org_id, match_id, round_no),
  constraint battle_rounds_match_fkey foreign key (org_id, match_id) references battle_matches (org_id, id),
  constraint battle_rounds_no_check check (round_no between 1 and 10),
  constraint battle_rounds_challenger_move_check check (challenger_move in ('attack','guard','special')),
  constraint battle_rounds_opponent_move_check check (opponent_move in ('attack','guard','special')),
  constraint battle_rounds_damage_check check (challenger_damage between 0 and 2 and opponent_damage between 0 and 2),
  constraint battle_rounds_resolved_check check (
    (resolved_at is null) = (challenger_damage is null) and (resolved_at is null) = (opponent_damage is null))
);
```

- HP and consecutive misses can be derived from at most 10 round rows, so do not store them twice.
- `due_at` is the one addition beyond the spec's field list. It gives overdue reads a single index.

### 2. One match per member (AC; GAM-09 *One at a time*)

Use a slot table whose primary key does the enforcing, maintained by a trigger so that no service path can skip it.

```sql
create table battle_fighters (
  org_id uuid not null,
  member_id uuid not null,
  match_id uuid not null,
  constraint battle_fighters_pkey primary key (org_id, member_id),
  constraint battle_fighters_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint battle_fighters_match_fkey foreign key (org_id, match_id) references battle_matches (org_id, id)
);
create index battle_fighters_match_idx on battle_fighters (org_id, match_id);

create function battle_matches_sync_fighters() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    if old.status not in ('open','running')
       or new.org_id <> old.org_id or new.id <> old.id or new.challenger_id <> old.challenger_id
       or (old.opponent_id is not null and new.opponent_id is distinct from old.opponent_id) then
      raise exception 'battle_matches: ended rows and fighters never change'
        using errcode = '55000', constraint = 'battle_matches_fighters_fixed';
    end if;
  end if;
  if new.status not in ('open','running') then
    delete from battle_fighters where org_id = new.org_id and match_id = new.id;
  elsif tg_op = 'INSERT' then
    insert into battle_fighters (org_id, member_id, match_id)
    select new.org_id, m, new.id from unnest(array[new.challenger_id, new.opponent_id]) m where m is not null;
  elsif old.opponent_id is null and new.opponent_id is not null then
    insert into battle_fighters (org_id, member_id, match_id) values (new.org_id, new.opponent_id, new.id);
  end if;
  return null;
end $$;
create trigger battle_matches_sync_fighters_trg after insert or update on battle_matches
  for each row execute function battle_matches_sync_fighters();
```

- Do not add `on conflict do nothing`, since that would hide the violation.
- SIM-264 maps `battle_fighters_pkey` to `already_in_battle`, and `battle_matches_org_room_active_key` to `arena_busy`.
- A side effect is that "this member's live match" becomes one primary-key lookup, which serves the overdue check on a fighter's own balance read.
- Test all four crossings (challenger or opponent in one match, then challenger or opponent in another), including two parallel transactions.

### 3. Room deletion (GAM-08 *Changes and switching off*)

- No FK, no cascade, and no change to `src/server/rooms/rooms.ts:352-361`. Layout saves and fixtures never touch battle rows.
- A running match finishes. An open challenge in a deleted room holds the challenger's slot until it expires.
- SIM-264 must therefore settle overdue rows before opening or accepting, and check that the room and arena still exist at accept.

### 4. Ledger (AC "correct sign", "refuses a reversal"; PTS-03)

Put this last in the migration, as in the gift migration.

- Replace `points_ledger_source_check` with the 17 current sources plus `'battle_stake', 'battle_payout', 'battle_refund'`.
- Replace `points_ledger_sign_check`, adding `battle_stake` to **both** negative lists. Payout and refund then fall into the positive branch.
- Replace the trigger function with the gift body, adding all three to `r.source in (...)`.
- Add one backstop so a member cannot get both a payout and a refund for the same match:
  ```sql
  create unique index points_ledger_battle_result_key on points_ledger (org_id, member_id, ref)
    where source in ('battle_payout', 'battle_refund');
  ```
- Keep the text shapes that `src/lib/points/sources.test.ts:31-50` parses.

Changes in `src/lib/points/sources.ts`:

| List | Change |
|---|---|
| `POINTS_SOURCES` | Append the three, in the same order as the check |
| `SPEND_SOURCES` | No change |
| `NOT_EARNED_SOURCES` | Add all three |
| `NEGATIVE_SOURCES` | Add `battle_stake` |

- `NOT_REVERSIBLE_SOURCES` follows automatically, and `balance.ts` and `ranking.ts` need no edit.
- Add the three history labels near `src/ui/copy/points.ts:164`. The "vs Lan" join belongs to SIM-264 or later.

### 5. Seeding (AC "every org")

- **New orgs:** replace `map_items_seed` from the latest body, adding `(p_org, 'arena.pet', 'arena pet', 'games', 3, 2)` just before `kiosk.lottery`.
- **Existing orgs:** use the backfill at `20261217200100_map_items_xmas.sql:121-134`: from `map_item_catalogs`, with the ` (built-in)` suffix on a name clash and `on conflict (org_id, builtin_key) do nothing`.
- **Pre-check:** put the name-clash query for `'arena pet'` and `'arena pet (built-in)'` in the migration header. Two clashing rows in one org abort the deploy.
- **Registry** (`src/lib/sprites/keys.json`, like `:3224-3231`): group `games`, `dir` null, layer `furniture`, tiles `[3, 2]`, `blocks` true.
- **Fixed size:** add the key to `FIXED_SIZE_FIXTURES` (`src/lib/map-items/library.ts:19`).
- **AI generator:** exclude it next to the kiosk (`src/lib/layout-ai/brief.ts:28`), because LAY-07 says it never places one.
- **Counts to update:** `src/lib/map-items/library.test.ts:41-52,149` (89 and 65, plus whatever SIM-255 adds) and `scripts/schema-check.mjs:1620-1677`. Expect the editor golden snapshot to change too.

### 6. Daily cap and overdue reads (GAM-09, GAM-10 *No scheduler*)

Daily cap, with `$3` and `$4` as the UTC+7 day bounds, run under the member lock:

```sql
select coalesce(sum(stake), 0) from (
  select stake, status, outcome from battle_matches
   where org_id = $1 and challenger_id = $2 and started_at >= $3 and started_at < $4
  union all
  select stake, status, outcome from battle_matches
   where org_id = $1 and opponent_id = $2 and started_at >= $3 and started_at < $4) x
 where status = 'running' or outcome in ('win','forfeit');
```

Overdue, org-wide:

```sql
select id from battle_matches
 where org_id = $1 and status in ('open','running') and due_at <= now();
```

- For a fighter's own balance read, join `battle_fighters` to the match on `(org_id, member_id)`.
- No index on `battle_rounds` beyond its primary key is needed.

## Risks

1. **Arena placeable before its limit exists.** The item appears in the palette with this release, but the `arena_limit` refusal is SIM-263. Admins could place two in one room, and a later unique index would then fail on that data.
2. **Old image.** It drops a placed arena on read and deletes it at the next save of that room, as with the kiosk (`db/migrations/20261216110000_lottery_schema.sql:6-9`). It also labels battle rows "Other" and counts payouts as earned. Releasing this before SIM-264 covers the second point.
3. **Ledger lock.** The check swap takes `ACCESS EXCLUSIVE` and scans the table until commit, and the new index also builds non-concurrently. This is acceptable at current size with `lock_timeout`.
4. **Zero-sum is not a DB constraint.** "A finished match's rows sum to 0" and "the ledger row belongs to a fighter" rest on SIM-264's single transaction and its DB tests.
5. **Seed overwrite.** Running in parallel with SIM-255 would silently drop one side's items from new orgs. `schema:check` should assert the full count for a new org.
6. **Manual test.** Run the previous build against the migrated database, including a layout save and a points page.

## Open questions

1. **Should the one-arena-per-room index ship here?** The ticket puts the refusal in SIM-263. Default: ship it here, with its 422 `arena_limit` mapping beside `src/server/layout/pg-error.ts:3-9`. That is a small, explicit scope addition for plan approval (R4).
   ```sql
   create unique index layout_fixtures_org_room_arena_pet_key
     on layout_fixtures (org_id, room_id) where sprite_key = 'arena.pet';
   ```
2. **Should ended matches and resolved rounds be fully immutable, as lottery draws are?** Default: only the fixed-fighter guard above. A stricter guard can come with SIM-264.
