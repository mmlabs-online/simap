# SIM-214 consult: database-optimizer

SIM-214 consult: database optimizer (read-only). It builds on consult-architecture.md and flags where the spec contradicts it. Spec docs/spec-v1.md wins.

## 0. Conflicts and traps for the planner (read first)

1. **"One open draw per org" cannot be a partial unique index on status.**
   - GAM-02 (spec:3156-3159): sales close 5 min before the draw time, and at that moment the next draw opens. Draw N is therefore still `status='open'` (awaiting its draw time) while draw N+1 sells.
   - The status set is only open|settled (no `closed`).
   - A `unique (org_id) where status='open'` index (ticket scope, architect consult) would make the engine fail every sales-close.
   - Recommendation: do not create it. Enforce uniqueness with `unique (org_id, draw_no)` and `unique (org_id, draw_at)`, and enforce "at most 2 unsettled" in the engine under the `simap.lottery:<org>` advisory lock.
   - Ask Ming or the architect to confirm. Fallback if they insist on the index: the next draw row would only be inserted at settlement, which breaks "purchase after close goes to the next draw".

2. **Names differ between the architect consult and the spec.**
   - Ledger source `lottery_prize` (spec:2625, 3168, ticket), not `lottery_win`.
   - Kiosk sprite key `kiosk.lottery` (spec:765, ticket), not `lottery_kiosk`. The builtin_key regex `^[a-z0-9]+(\.[a-z0-9]+)*$` (20261125200000_map_items.sql:29-30) accepts it.
   - `lottery_refund` is dropped (spec change log:4583). The sources are exactly `lottery_ticket` (−) and `lottery_prize` (+).

3. **One ledger row per ticket.** Spec §4 row (spec:174) and GAM-03 (spec:3210-3211) say one `lottery_ticket` ledger row per ticket with ref = ticket id. The consult said one row per request. Use per ticket. Idempotency of a replayed request then comes from the tickets table (see §1 `request_id`).

4. **Spec §4 puts the carried jackpot in `lottery_settings`** (spec:172, `carried_jackpot`), and the ticket status (active/won/lost) in `lottery_tickets` (spec:174). The ticket scope list omits both. Follow the spec (§1 includes them). The carry is also derivable from the last settled draw's remainder, so say which is the source of truth.

5. **Adding the seed row breaks an existing unit test unless TS is touched.**
   - `src/server/map-items/sql-sync.test.ts:91-94` requires the latest `map_items_seed` rows to equal `LIBRARY_ITEMS` (order, name, group, size).
   - `LIBRARY_ITEMS` is derived from the sprite registry plus `FIXTURE_GROUPS` (`src/lib/map-items/library.ts:26-70`). So `kiosk.lottery` needs a registry entry (placeholder sprite, group `games`, 1x1) and `games` in `FIXTURE_GROUPS`.
   - Also update: `src/lib/map-items/library.test.ts:27-38,106` (84→85, fixture count 60→61) and the `later` set in sql-sync.test.ts:98, plus a new backfill test like :117-121 (`backfillRows` of the new migration equals the `kiosk.lottery` row).
   - Alternative with less scope (R4): exempt `kiosk.lottery` in sql-sync.test as "seeded ahead of the registry (SIM-217)". The planner decides.
   - Either way the old image and the new image without the registry entry both drop the row (`libraryItem` returns null).

6. **A placed kiosk is silently dropped by the previous image.**
   - The old image drops the unknown-key fixture on read, and its next layout save deletes it (`save.ts:211` delete-and-reinsert).
   - So the old image can never create a second kiosk, which is fine for R2. The Admin's placement may be lost on rollback, and that is acceptable.
   - Note it in the migration header and README.

## 1. Table DDL

All three tables follow the existing conventions: `uuid default gen_random_uuid()`, a `(org_id, id)` pk, composite org FKs, named constraints, and `set local lock_timeout = '5s';` as the first statement. Do not use `select *` on the draws table, because it holds `number` and `salt`.

```sql
create table lottery_settings (
  org_id uuid not null,
  enabled boolean not null default false,
  draw_interval_hours integer not null default 4,
  ticket_price integer not null default 10,
  starting_jackpot integer not null default 1000,
  ticket_cap integer not null default 10,
  show_winner_names boolean not null default true,
  carried_jackpot integer not null default 0,        -- spec:172; see conflict 4
  updated_by uuid null,                              -- actor sub, no FK (D86 super-admin has no member row; org_settings precedent)
  updated_at timestamptz not null default now(),
  constraint lottery_settings_pkey primary key (org_id),
  constraint lottery_settings_interval_check check (draw_interval_hours in (1,2,3,4,6,8,12,24)),
  constraint lottery_settings_price_check check (ticket_price between 1 and 1000),
  constraint lottery_settings_jackpot_check check (starting_jackpot between 0 and 100000),
  constraint lottery_settings_cap_check check (ticket_cap between 1 and 100),
  constraint lottery_settings_carried_check check (carried_jackpot between 0 and 99999999)
);

create table lottery_draws (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null,
  draw_no integer not null,
  opened_at timestamptz not null,
  sales_close_at timestamptz not null,
  draw_at timestamptz not null,
  ticket_price integer not null,                     -- copied when the draw opens (OQ-268)
  ticket_cap integer not null,
  seed_added integer not null default 0,
  carry_in integer not null default 0,
  commitment bytea not null,                         -- SHA-256 digest
  number smallint not null,                          -- secret until draw_at (set at opening)
  salt bytea not null,
  status text not null default 'open',
  jackpot integer null,                              -- final value, written at settlement
  winning_ticket_count integer null,
  prize_per_ticket integer null,
  remainder_out integer null,
  settled_at timestamptz null,
  constraint lottery_draws_pkey primary key (org_id, id),
  constraint lottery_draws_org_draw_no_key unique (org_id, draw_no),
  constraint lottery_draws_org_draw_at_key unique (org_id, draw_at),
  constraint lottery_draws_draw_no_check check (draw_no >= 1),
  constraint lottery_draws_times_check check (opened_at <= sales_close_at and sales_close_at <= draw_at),
  constraint lottery_draws_price_check check (ticket_price between 1 and 1000),
  constraint lottery_draws_cap_check check (ticket_cap between 1 and 100),
  constraint lottery_draws_seed_check check (seed_added between 0 and 100000),
  constraint lottery_draws_carry_check check (carry_in between 0 and 99999999
    and carry_in + seed_added <= 99999999),
  constraint lottery_draws_number_check check (number between 0 and 999),
  constraint lottery_draws_commitment_check check (octet_length(commitment) = 32),
  constraint lottery_draws_salt_check check (octet_length(salt) between 16 and 64),
  constraint lottery_draws_status_check check (status in ('open','settled')),
  constraint lottery_draws_result_check check (
    (status = 'open' and jackpot is null and winning_ticket_count is null and prize_per_ticket is null
       and remainder_out is null and settled_at is null)
    or (status = 'settled' and jackpot between 0 and 99999999 and winning_ticket_count >= 0
       and prize_per_ticket >= 0 and remainder_out between 0 and 99999999 and settled_at is not null
       and prize_per_ticket::bigint * winning_ticket_count + remainder_out <= jackpot))
);
-- cheap "is a draw due" read for the lazy settle (partial, org first)
create index lottery_draws_org_open_idx on lottery_draws (org_id, draw_at) where status = 'open';
```

- History reads (last 10 by draw no) use the `(org_id, draw_no)` unique key backwards, so no extra index.
- The `status='open'` check wording uses explicit `is null` and `is not null` terms, so NULL cannot slip through (ai_layout_runs_image_check precedent).

```sql
create table lottery_tickets (
  id uuid not null default gen_random_uuid(),        -- also the ledger row's ref
  org_id uuid not null,
  draw_id uuid not null,
  member_id uuid not null,
  number smallint not null,
  price_paid integer not null,
  request_id uuid not null,                          -- D168 browser request id
  ledger_id uuid not null,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  constraint lottery_tickets_pkey primary key (org_id, id),
  constraint lottery_tickets_draw_fkey foreign key (org_id, draw_id) references lottery_draws (org_id, id),
  constraint lottery_tickets_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint lottery_tickets_ledger_fkey foreign key (org_id, ledger_id) references points_ledger (org_id, id),
  constraint lottery_tickets_org_draw_member_number_key unique (org_id, draw_id, member_id, number),
  constraint lottery_tickets_org_member_request_number_key unique (org_id, member_id, request_id, number),
  constraint lottery_tickets_org_ledger_key unique (org_id, ledger_id),
  constraint lottery_tickets_number_check check (number between 0 and 999),
  constraint lottery_tickets_price_check check (price_paid between 1 and 1000),
  constraint lottery_tickets_status_check check (status in ('active','won','lost'))
);
create index lottery_tickets_org_draw_number_idx on lottery_tickets (org_id, draw_id, number);   -- winner lookup
create index lottery_tickets_org_member_draw_idx on lottery_tickets (org_id, member_id, draw_id desc);   -- own history
```

Notes on the tickets table:
- The cap count and revenue sum use the `(org_id, draw_id, …)` prefix of the unique key.
- Insert order is ledger row first (ref = a pre-generated ticket id), then the ticket row.
- The unique `(org_id, member_id, request_id, number)` key makes a replayed request fail with 23505, so the engine can return the first result. Do not use `on conflict` on a different key.
- A ticket references a ledger row that is itself append-only, so there is no cascade anywhere.
- Recommended guard trigger, like `kudos_append_only`: refuse delete and truncate, and allow update only for `status` going active→won|lost (SQLSTATE 55000). Money-bearing, and the Ming-facing notes can say "same limits as points_ledger". If the planner wants less, skip it and say so.
- Any new unique key must start with org_id (schema-check section 2, line 413-420 enforces it). All of the above do.

## 2. Kiosk: partial unique index and seed

```sql
create unique index layout_fixtures_org_kiosk_lottery_key on layout_fixtures (org_id) where sprite_key = 'kiosk.lottery';
```

- Sprite_key non-null implies a placed tile (`layout_fixtures_tile_placement_check`, 20261122120000), so no extra "placed" predicate is needed.
- The runner forbids `create index concurrently` (db/migrations/README.md:8, one transaction per file). So build it plainly under `set local lock_timeout = '5s'`. It takes a SHARE lock on `layout_fixtures` for a few ms (the table is tiny), and layout saves in that window wait or fail the timeout.
- Duplicates are impossible beforehand: `layout_fixtures_map_item_fkey (org_id, sprite_key)` (20261125200000:149) needs a `map_items` row with that key, and none exists before this migration. The index build itself fails loudly otherwise, so no extra pre-check.
- Saves: delete-then-insert inside one save transaction keeps working for moves. Two Admins saving different rooms race, and the loser gets 23505 `layout_fixtures_org_kiosk_lottery_key`. The route must map it to 422 `kiosk_limit` (later ticket, `save.ts`).

**Seed redefinition** (copy `20261209140000_map_items_decor.sql`):
- `create or replace function map_items_seed(p_org uuid)` with the whole 84-row body from lines 12-103, plus `(p_org, 'kiosk.lottery', 'kiosk lottery', 'games', 1, 1)` inserted after the `door` row (line 26). Sort is group then key, so `games` goes between `door` and `label`. That is the order sql-sync.test expects.
- Name rule: `mapItemName` gives "kiosk lottery" (dots to spaces).
- Backfill: identical to lines 108-122 with a single `values` row, including the `device_type_key` clash → ` (built-in)` suffix and `on conflict (org_id, builtin_key) do nothing`. A second clash raises 23505 and aborts the deploy by design.
- Prod pre-check to put in the header: `select org_id, name from map_items where device_type_key(name) in ('kiosk lottery', 'kiosk lottery (built-in)')`.
- Do not redefine `seat_sets_seed` (README:123-127).

## 3. Ledger widening (full current lists)

Current source list, after 20261211120000 (13): `checkin, checkin_early, device_return_on_time, profile_complete, mission, kudos, grant, reversal, purchase, music_upload, music_queue, music_skip, music_refund`. This matches `src/lib/points/sources.ts:2-16`.

New list (15) = the same 13 plus `lottery_ticket, lottery_prize`.

```sql
alter table points_ledger drop constraint points_ledger_source_check;
alter table points_ledger add constraint points_ledger_source_check check (source in ('checkin','checkin_early',
  'device_return_on_time','profile_complete','mission','kudos','grant','reversal','purchase',
  'music_upload','music_queue','music_skip','music_refund','lottery_ticket','lottery_prize'));

alter table points_ledger drop constraint points_ledger_sign_check;
alter table points_ledger add constraint points_ledger_sign_check check (
  (source in ('purchase','reversal','music_upload','music_queue','music_skip','lottery_ticket') and amount < 0)
  or (source not in ('purchase','reversal','music_upload','music_queue','music_skip','lottery_ticket') and amount > 0));
```

- Copy the existing check names exactly, so tests that match `points_ledger_source_check` and `points_ledger_sign_check` keep working.
- Plain drop and add under `lock_timeout` follows SIM-191 and SIM-194. It takes ACCESS EXCLUSIVE and scans the ledger. It is acceptable at this size, and the two steps are in one transaction, so nothing is ever unchecked.
- If the planner prefers zero scan, use the chat_images NOT VALID plus validate pattern in a second file. It needs a rename dance because of the same-name constraints, and I do not think it is worth it.
- `create or replace function points_ledger_before_insert()`. The body is copied from 20261211120000:23-42. Only the refused list changes, to `('purchase','reversal','music_upload','music_queue','music_skip','music_refund','lottery_ticket','lottery_prize')`. Keep the message and the `points_ledger_reversal_rule` constraint name.
- The triggers `points_ledger_before_insert_trg`, `points_ledger_no_change_trg` and `points_ledger_no_truncate_trg` stay untouched because only the function body changes.
- Header comment: the later-widening rule from SIM-191 and SIM-194 (keep `checkin` and the four music sources) now also covers the two lottery sources.
- The partial indexes (`points_ledger_org_month_member_idx where source <> 'purchase'`, `points_ledger_org_actor_month_idx where source in ('grant','mission')`) need no change.
- TS in `src/lib/points/sources.ts` (not SQL, but list it for the plan): append to `POINTS_SOURCES`, add `lottery_ticket` to `SPEND_SOURCES`, and make `lottery_prize` part of `NOT_EARNED_SOURCES` (e.g. `[...SPEND_SOURCES, "music_refund", "lottery_prize"]`). `NEGATIVE_SOURCES` and `NOT_REVERSIBLE_SOURCES` then derive. Update `sources.test.ts`.

## 4. Notifications

Current `notifications_kind_check` list (18), as in 20261211090000_kudos.sql:53-61: `seat_request_approved, seat_request_rejected, seat_assigned, seat_released, device_transfer_waiting, device_return_confirmed, device_extension_approved, device_extension_rejected, work_seat_request, work_device_return, work_device_extension, device_import_assigned, chat_mention, points_granted, points_reversed, mission_claim_approved, mission_claim_rejected, kudos_received`.

- No later migration touches it. The kudos header warns that any later widening must include `kudos_received`.
- Drop and re-add with the 18 plus `lottery_result` (the spec says one notification per holder, win or no win, so not `lottery_won` as the consult said in L6).
- Entity type: reuse `points` (entity_id = draw id, payload `{draw, number, won, amount?}`, under 1,024 bytes). Then `notifications_entity_type_check` (`seat, seat_request, device, device_handoff, room, points`) stays unchanged. That matches the mission-claim precedent.
- The previous image shows an unknown kind as plain text.

## 5. Migration file naming and order

- The latest migration is `20261216100000_points_limits_weekly.sql`. Before it come `20261214090100_ai_layout_runs_image_validate.sql` and `20261214090000_ai_layout_runs_image.sql`.
- Name the new file `20261216110000_lottery_schema.sql` (the next timestamp after the latest).
- The `db/migrations` directory has no DDL conflicts with branches I can see, but re-check `main` before the PR for a newer timestamp.
- Recommendation: one file, because every part is expand-only and small, and SIM-171 and SIM-194 are the precedent of combining a table, a ledger widen and a notification widen. Statement order inside the file keeps the ACCESS EXCLUSIVE hold short:
  1. `set local lock_timeout = '5s';`
  2. The three `create table`s and their indexes.
  3. The kind check (notifications is tiny and 30-day bounded).
  4. `map_items_seed` plus the backfill.
  5. The kiosk partial unique index.
  6. The ledger source and sign checks and the function, last.
- Optional split if the reviewer wants small diffs: (a) tables, notification kind, ledger; (b) kiosk seed plus index. Both orders are safe for the previous image. No `begin` or `commit` (the runner refuses them), and `do $$ … end $$;` if a block is used.

## 6. R2 and previous-image notes

- The old image never writes `lottery_ticket` or `lottery_prize`, never reads the three tables, and never writes `lottery_result`.
- The old image ignores the unknown `kiosk.lottery` row, and can never place it (see §0.6).
- Widened checks accept a superset, and the settings and `points_settings` columns are untouched.
- Rollback: forward-only. If withdrawn, a later migration drops the tables and the triggers, narrows the notification kind only after deleting `lottery_result` rows, and narrows the ledger checks only while no lottery rows remain. The ledger is append-only, so lottery rows block that. The checks must stay wide (state it in the header and in `db/migrations/README.md`).
- Take the pre-release backup (ticket technical note). The kiosk clash pre-check above goes in the header.
- README entry: add a bullet in the existing style, "SiLoteri schema (SIM-214, `20261216110000_lottery_schema.sql`; GAM-01..GAM-07, D210)". It lists the tables, the checks, the unique keys, the sources, the kind, the kiosk row, the partial index, and the rollback note.

## 7. `scripts/schema-check.mjs` sections to add

Last section number is 44 (line 5458, "room plan image"). Add section **45 lottery (SIM-214)** at the end, in the style of 33 and 38.

- The existing section 2 catalogue checks (lines 399-420) cover the new tables automatically: every table has org_id, every FK includes org_id on both sides, and every unique key leads with org_id. If the new `layout_fixtures` index or any unique key does not start with org_id, they will fail it.
- Section 45 checks:
  - The tables exist, and the constraint names are the ones listed above.
  - Settings: interval 5, 7, 0, 25 refused (23514 `lottery_settings_interval_check`) and each of 1, 2, 3, 4, 6, 8, 12, 24 accepted. Price 0 and 1001 refused, 1 and 1000 accepted. Starting jackpot −1 and 100001 refused, 0 and 100000 accepted. Cap 0 and 101 refused. `carried_jackpot` 100000000 refused. A defaults row reads `enabled=false`, interval 4, price 10, jackpot 1000, cap 10, `show_winner_names` true.
  - Draws: number −1 and 1000 refused. Status `cancelled` refused. An open draw with a result column set refused (`lottery_draws_result_check`). A settled draw without `settled_at` refused. `jackpot` 100000000 refused. A duplicate `(org, draw_no)` is 23505 `lottery_draws_org_draw_no_key`. Duplicate `draw_at` is 23505 `lottery_draws_org_draw_at_key`. Two open draws in one org are accepted (conflict 1, documented).
  - Tickets: number 1000 refused. Duplicate `(org, draw, member, number)` is 23505 `lottery_tickets_org_draw_member_number_key`. Duplicate `(org, member, request, number)` is 23505. A ticket pointing at a draw, member or ledger row of another org is 23503. The same number in two orgs is fine.
  - Ledger (extend the loop at lines 3683-3700): `lottery_ticket` negative accepted and positive refused; `lottery_prize` positive accepted and negative refused; reversal of either refused (`points_ledger_reversal_rule`). All 13 old sources still accepted with the right sign. A duplicate prize `(org, member, lottery_prize, ref)` is 23505.
  - Notifications: `lottery_result` with entity `points` accepted, all 18 old kinds accepted, an unknown kind refused (`notifications_kind_check`). Pattern: lines 4404-4429.
  - Kiosk: `select map_items_seed($1)` on a fresh org gives a `kiosk.lottery` row (name `kiosk lottery`, group `games`, 1x1, not hidden, custom columns null). A pre-existing org backfill works (seed old org before the migration in the staged-migration part), and a name clash gets the ` (built-in)` suffix.
  - Partial unique index: two `layout_fixtures` with `sprite_key='kiosk.lottery'` in two rooms of one org are refused (23505 `layout_fixtures_org_kiosk_lottery_key`). The same in another org is accepted. After deleting the first, a second is accepted. Other sprite keys and legacy rows (null `sprite_key`) are unaffected.
- Update section 11 counts: 84 → 85 (lines 1115-1129) and the key lists at 1164 and 1200-1210.
- Update the stage-by-stage checks (1 / lines 279-306) only if they name migration counts. I did not find hard-coded migration counts in `scripts` or `db`.
- Run `pnpm migrate:smoke` and `pnpm schema:check`.

## 8. DB tests to write (`pnpm test:db`, vitest `*.db.test.ts`)

New file `src/server/lottery/schema.db.test.ts`, using the existing helpers (`run`, `pool`, `o.orgId`):
- Constraints and ranges per §7. Include the boundary tests in the acceptance criteria (price 1-1000, starting jackpot 0-100,000, cap 1-100, jackpot ≤ 99,999,999, intervals).
- **R6 / org isolation:**
  - A ticket for a draw, member or ledger row of another org → 23503.
  - Scoped selects `where org_id = $1` return nothing for the other org's draws, tickets and settings.
  - The same `(draw_no)`, `(draw_at)`, `(number)` in two orgs is allowed.
- Two placed kiosks in one org → refused. Another org can place its own. Delete-then-insert in one transaction works (the move case). Two concurrent transactions on two clients: exactly one commits and the other gets 23505.
- Ledger widening:
  - Every one of the 13 old sources keeps its sign rule and is accepted.
  - The new sources follow the §3 rules.
  - A reversal of a `grant` or `checkin` row still works and keeps `earn_month`. A reversal of `music_*`, `purchase` and `lottery_*` rows is refused (23514 `points_ledger_reversal_rule`).
  - The balance sum (`src/server/points/balance.ts`) includes lottery rows. The earned totals and ranking exclude both: extend `src/server/points/ranking.db.test.ts`, `points.db.test.ts` and `reversals.db.test.ts` (the music examples at reversals.db.test.ts:145-157 are the template).
- Notifications: the new kind accepted, an old kind accepted, a bogus kind refused.
- Unit tests (no DB): `sql-sync.test.ts` (new backfill and the latest-seed equality, the `later` set), `library.test.ts` (counts), `sources.test.ts` (new lists).

## 9. Risks and open questions

- Conflict 1 above (one-open-draw index) is a spec and ticket contradiction. Decide before the plan is approved.
- The registry or TS entry for `kiosk.lottery` (conflict 5) is outside the stated scope (R4). Choose between adding a placeholder entry or the sql-sync exemption.
- `carried_jackpot` in settings versus derived from the last draw: pick one source of truth (conflict 4). The settings column is the spec's, so keep it, but write it in one transaction with the draw settlement.
- The draws table stores the secret `number` and `salt` in plain columns from opening (commit-reveal). That is the spec design (GAM-02), and a DB operator can read it. Never `select *`, never log them (R3). The commitment format `SHA-256(<org id>:<draw no.>:<number as 3 digits>:<salt hex>)` is computed in Node, so the DB only checks the 32-byte length.
- `lottery_tickets` has no member FK cascade and members are never deleted, so a deactivated winner is still payable (OQ-274).
- Unrelated to the DDL but worth noting: `updated_by` null for super-admin grants; settings saves are audited at the API (OQ-279), not by a trigger.

Files (all absolute, under `/home/user/wt-SIM-214/`):
- `db/migrations/20261216100000_points_limits_weekly.sql` (the latest migration)
- `db/migrations/20261211120000_points_music_costs.sql` (ledger widen template)
- `db/migrations/20261209120000_points_ledger.sql`
- `db/migrations/20261209140000_map_items_decor.sql` (seed and backfill template)
- `db/migrations/20261211090000_kudos.sql` (notification list and table template)
- `db/migrations/README.md`
- `scripts/schema-check.mjs`
- `src/server/map-items/sql-sync.test.ts`
- `src/lib/map-items/library.ts`
- `src/lib/points/sources.ts`
- `docs/spec-v1.md` (lines 172-174, 765-772, 3129-3270, 4477-4575)
