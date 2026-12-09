Status: READY

(Batch 2026-12-09-1: the two questions under "Blocking questions" are for Ming's batch approval round. Each has a
default, and this plan assumes the default. If Ming picks another answer, only column defaults, check bounds and the
`POINTS_DEFAULTS` constant change.)

# Plan — SIM-145: Points ledger and settings schema

## Scope summary
- `docs/spec-v1.md` §6 PTS-01 (lines 2036-2046): "A new append-only table holds every point movement (§4 PointsLedger).
  The DB refuses `amount = 0`, an unknown source, a `reversal` without `reverses`, and a second row with the same
  (org, member, source, ref) for every source. Updates and deletes are refused (no API path; a DB rule or trigger as
  the plan chooses)." / "Balances are computed on read: spend balance (all rows), earned this month and earned all time
  (all rows except `purchase`), inside the token's org only. A reversal counts in the month of the row it reverses
  (OQ-149)." / "Unit tests cover the balance and month sums, the reversal month rule and the idempotency key per
  source."
- PTS-02 (lines 2049-2052), storage part only: "an on/off switch (default **off**; no row = off), each auto rule
  (PTS-04) with its own on/off and points, the early check-in cutoff time (UTC+7, default 09:00), kudos points
  (default 5), kudos weekly budget (default 3), kudos pair limit (OQ-137), and the Manager limits (OQ-136). Points
  values are whole numbers 1–1000".
- §4 PointsSettings (line 161): "No row = feature off. Not used for authorization." §4 PointsLedger (line 162):
  "Append-only: never updated or deleted; no balance column anywhere."
- OQ-136 (line 2711): "Manager per-grant cap 50 points and monthly budget 300 points per Manager ...; Admin per-grant
  cap 500, no monthly budget". OQ-137 (line 2715): "at most 2 kudos per UTC+7 calendar month ... Admin-configurable
  (1–10)". OQ-146 (line 2746): "cutoff 09:00 UTC+7 (Admin sets it in 15-min steps)". OQ-149 (line 2756): "only an Admin
  reverses, one whole row at a time, with a reason; ... purchases are never reversed; a reversal counts in the ranking
  month of the row it reverses."
- D168: "the (org, member, source, ref) unique key now applies to every source ... Amends spec PTS-01." D161: "Every
  ledger row records its org ... every read and write is scoped by the token's `org` claim". D160: "Append-only ledger
  (amount, reason, source, ref, actor, org, member), no balance column, reversals are negative rows."
- CLAUDE.md R2 (forward-only, expand then contract), R6 (org_id on every org table; points data never read across
  orgs).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | `pnpm migrate` creates `points_ledger` and `points_settings` with `org_id` on both, forward-only and expand-safe (R2, R6). | `pnpm schema:check` on local Postgres is green: "1 later run applies points_ledger", section 2 (R6 catalogue) and section 33 (tables, named constraints, indexes, triggers exist). Read the migration: new tables, functions and triggers only, no change to an existing object, `set local lock_timeout = '5s';` is the first statement. |
| 2 | The DB refuses `amount = 0`, an unknown source, a `reversal` without `reverses`, a duplicate (org, member, source, ref), and any UPDATE or DELETE on the ledger (DB test). | `pnpm test:db` › `points.db.test.ts › points ledger constraints (db)` (each case checks the SQLSTATE and the constraint name), and the matching schema:check section 33 cases. |
| 3 | A missing `points_settings` row reads as points off with the spec defaults (cutoff 09:00 UTC+7, kudos budget 3, Manager limits per OQ-136). | `points.db.test.ts › points settings (db) › no row -> off + POINTS_DEFAULTS`, plus the drift test that `insert (org_id) returning *` equals `POINTS_DEFAULTS`, and `src/lib/points/settings.test.ts › POINTS_DEFAULTS equal the spec values`. |
| 4 | Balance helpers return spend balance (all rows), earned this month and earned all time (all rows except `purchase`), scoped to the token's org; a reversal counts in the month of the row it reverses (OQ-149). | `points.db.test.ts › member balance (db)` cases: sums with grant, auto, purchase and reversal rows; the month filter; a November row reversed in December lowers November only; another org's scope gives zeros. |
| 5 | Unit and DB tests cover the sums, the reversal month rule and the idempotency key. | `pnpm test` (lib month and settings tests) and `pnpm test:db` (balance sums, reversal month copy, `on conflict (org_id, member_id, source, ref) do nothing` inserts nothing for each of the 8 sources). |

## Ming verification after merge
None. The migration is applied by the normal release `migrate` container; nothing reads the tables until SIM-146.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261209120000_points_ledger.sql` (new) | Both tables, both trigger functions, three triggers, indexes (DDL below). The timestamp must sort after the newest file on `main` at implement time (today `20261208170000_music.sql`). Keep `points_ledger` in the name, because the schema:check "later run" check matches on it. | AC1, AC2, AC4 (month column) | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `src/lib/points/sources.ts` (new) | `POINTS_SOURCES` const tuple (8 values, same order as the SQL check), `type PointsSource`, `EARNING_SOURCES` (all except `purchase`). | AC2/AC4 shared vocabulary for SIM-146/147 | No |
| `src/lib/points/settings.ts` (new) | `type PointsSettings` (camelCase), `POINTS_DEFAULTS`, `POINTS_SETTINGS_COLUMNS` (key → snake column), bound constants (`POINTS_VALUE_MIN/MAX` 1/1000, `KUDOS_PAIR_LIMIT_MIN/MAX` 1/10, `CUTOFF_STEP_MINUTES` 15, `KUDOS_WEEKLY_BUDGET_MAX` 50, `MANAGER_MONTHLY_BUDGET_MAX` 100000), `pointsSettingsFromRow(row | undefined)`. No validator (that is SIM-146). | AC3 | No |
| `src/lib/points/month.ts` (new) | `earnMonthUtc7(now: Date): string` → `YYYY-MM-01`, built on `workDateUtc7` (`src/lib/presence/work-date.ts:4-8`); throws on an invalid Date like `workDateUtc7` does. | AC4 | No |
| `src/lib/points/sources.test.ts`, `settings.test.ts`, `month.test.ts` (new) | Unit tests (listed below). | AC5, R5 | No |
| `src/server/points/settings.ts` (new) | `import "server-only"`; `readPointsSettings(db, scope): Promise<PointsSettings>`, one `orgQuery` that selects the `POINTS_SETTINGS_COLUMNS` columns `where org_id = $1`, mapped with `pointsSettingsFromRow`. | AC3 | No |
| `src/server/points/balance.ts` (new) | `import "server-only"`; `readMemberBalance(db, scope, memberId, now = new Date()): Promise<{ spend: number; earnedThisMonth: number; earnedAllTime: number }>`, one `orgQuery` (SQL below). | AC4 | No |
| `src/server/points/points.db.test.ts` (new) | DB tests (listed below). | AC2–AC5, R5 | No |
| `scripts/schema-check.mjs` | Step 1: "later run applies points_ledger" check after the music check (lines 252-255). New section `// 33 points ledger and settings (SIM-145)` after section 32 (ends line 3251), before `// extras` (line 3253). | AC1, AC2 | No |
| `db/migrations/README.md` | One bullet "Points ledger and settings (SIM-145, ...)" at the end of the Schema list, with a rollback note. | R2 house rule | No |
| `docs/spec-v1.md` | §4 PointsLedger row (line 162) only: the key applies to every source (D168), ref = the browser request id for human-started writes, add `earn month`. Doc correction, no behaviour change. | Spec/decision drift (CLAUDE.md "flag the conflict") | No |

The ticket's "Files" note names `src/server/points/*`. The new `src/lib/points/*` files are added because R1 and the
project pattern (`src/lib/season.ts` with `src/server/org-settings/`) put pure types, constants and time math in lib,
so SIM-146/148/149 (UI) can import them.

## Data model / migration
File `db/migrations/20261209120000_points_ledger.sql`. One transaction (the migrator); no `begin`/`commit`, no
`grant`, no `concurrently`.

Header comment (before the first statement): SIM-145, PTS-01/PTS-02, D160/D161/D162/D168, OQ-136/137/146/149.
Expand-only: new tables, functions and triggers; the previous image never reads them. `earn_month` is owned by the
BEFORE INSERT trigger (`Asia/Ho_Chi_Minh` = fixed UTC+7, D35; never write `'UTC+7'`, because POSIX reads it as UTC−7).
Append-only limits: the table owner (`simap`, which runs migrations) can disable the trigger, and
`session_replication_role = replica` skips it, as for `audit_log`. A future org purge must drop or disable the
trigger in its own migration. Rollback note (as in README).

```sql
set local lock_timeout = '5s';

create table points_ledger (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null,
  member_id uuid not null,
  amount integer not null,
  source text not null,
  ref text not null,
  reason text null,
  actor text not null,
  reverses uuid null,
  earn_month date not null,                 -- set by points_ledger_before_insert, never by the writer
  created_at timestamptz not null default now(),
  constraint points_ledger_pkey primary key (id),
  constraint points_ledger_org_id_key unique (org_id, id),
  constraint points_ledger_org_member_source_ref_key unique (org_id, member_id, source, ref),   -- D168, every source
  constraint points_ledger_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint points_ledger_reverses_fkey foreign key (org_id, reverses) references points_ledger (org_id, id),
  constraint points_ledger_amount_check check (amount <> 0),
  constraint points_ledger_source_check check (source in ('checkin_early', 'device_return_on_time',
    'profile_complete', 'mission', 'kudos', 'grant', 'reversal', 'purchase')),
  constraint points_ledger_reversal_check check ((source = 'reversal') = (reverses is not null)),
  constraint points_ledger_sign_check check ((source in ('purchase', 'reversal') and amount < 0)
    or (source not in ('purchase', 'reversal') and amount > 0)),
  constraint points_ledger_ref_check check (btrim(ref) = ref and char_length(ref) between 1 and 100),
  constraint points_ledger_reason_check check (
    (reason is null or (btrim(reason) = reason and char_length(reason) between 1 and 200))
    and (source not in ('grant', 'reversal') or reason is not null)),
  constraint points_ledger_actor_check check (actor = 'system'
    or actor ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  constraint points_ledger_earn_month_check check (extract(day from earn_month) = 1)
);

-- OQ-149: a row is reversed at most once (the D168 key alone allows two reversals with different request ids).
create unique index points_ledger_org_reverses_key on points_ledger (org_id, reverses) where reverses is not null;
-- Own history (keyset newest first) and per-member sums.
create index points_ledger_org_member_created_idx on points_ledger (org_id, member_id, created_at desc, id desc);
-- Monthly ranking and earned-this-month (P4).
create index points_ledger_org_month_member_idx on points_ledger (org_id, earn_month, member_id)
  include (amount) where source <> 'purchase';

create function points_ledger_before_insert() returns trigger language plpgsql as $$
declare r points_ledger%rowtype;
begin
  if new.source = 'reversal' then
    select * into r from points_ledger where org_id = new.org_id and id = new.reverses;
    if not found then
      raise exception 'reversed row not found' using errcode = '23503', constraint = 'points_ledger_reverses_fkey';
    end if;
    if r.member_id <> new.member_id or r.source in ('purchase', 'reversal') or new.amount <> -r.amount then
      raise exception 'a reversal reverses one whole non-purchase row of the same member'
        using errcode = '23514', constraint = 'points_ledger_reversal_rule';
    end if;
    new.earn_month := r.earn_month;
  else
    new.earn_month := date_trunc('month', new.created_at at time zone 'Asia/Ho_Chi_Minh')::date;
  end if;
  return new;
end $$;
create trigger points_ledger_before_insert_trg before insert on points_ledger
  for each row execute function points_ledger_before_insert();

create function points_ledger_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'points_ledger is append-only' using errcode = '55000', constraint = 'points_ledger_append_only';
end $$;
create trigger points_ledger_no_change_trg before update or delete on points_ledger
  for each row execute function points_ledger_append_only();
create trigger points_ledger_no_truncate_trg before truncate on points_ledger
  for each statement execute function points_ledger_append_only();

create table points_settings (
  org_id uuid not null,
  enabled boolean not null default false,
  checkin_early_on boolean not null default true,
  checkin_early_points integer not null default 5,
  device_return_on_time_on boolean not null default true,
  device_return_on_time_points integer not null default 5,
  profile_complete_on boolean not null default true,
  profile_complete_points integer not null default 5,
  checkin_cutoff_minutes integer not null default 540,   -- minutes after 00:00 UTC+7; 540 = 09:00
  kudos_points integer not null default 5,
  kudos_weekly_budget integer not null default 3,
  kudos_pair_limit integer not null default 2,
  manager_grant_cap integer not null default 50,
  manager_monthly_budget integer not null default 300,
  admin_grant_cap integer not null default 500,
  updated_by uuid null,
  updated_at timestamptz not null default now(),
  constraint points_settings_pkey primary key (org_id),
  constraint points_settings_points_check check (
    checkin_early_points between 1 and 1000 and device_return_on_time_points between 1 and 1000
    and profile_complete_points between 1 and 1000 and kudos_points between 1 and 1000
    and manager_grant_cap between 1 and 1000 and admin_grant_cap between 1 and 1000),
  constraint points_settings_cutoff_check check (
    checkin_cutoff_minutes between 0 and 1425 and checkin_cutoff_minutes % 15 = 0),
  constraint points_settings_kudos_check check (
    kudos_weekly_budget between 0 and 50 and kudos_pair_limit between 1 and 10),
  constraint points_settings_manager_budget_check check (manager_monthly_budget between 0 and 100000)
);
```

Notes:
- `org_id` comes first in every key, FK and index (README R6 rule, schema:check section 2). `points_settings` has no
  FK on `org_id` and `updated_by` has none either, as in `org_settings` (`20261206150000_org_settings.sql`).
- No cascades. The member FK is NO ACTION (members are never deleted, and a super-admin account with no member row can
  never get a row, per spec line 2031). No cached balance table.
- A BEFORE trigger sees `created_at` with its default already filled, so tests can pass an explicit `created_at` for
  month fixtures. The trigger overwrites any `earn_month` the writer supplies.
- Downgrade: none (forward-only). Rollback = previous image, which ignores both tables. If the feature is withdrawn,
  a later migration drops the triggers, the functions and both tables. Take a backup first, because ledger rows
  cannot be deleted one by one.

## API contract
None (no route; SIM-146 adds the routes).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/points/month.test.ts › earnMonthUtc7: 2026-11-30T16:59:59.999Z -> 2026-11-01, 2026-11-30T17:00:00Z -> 2026-12-01` | AC4 UTC vs UTC+7 month edge |
| `month.test.ts › year rollover: 2026-12-31T17:00:00Z -> 2027-01-01; 2026-12-31T16:59:59Z -> 2026-12-01` | AC4 |
| `month.test.ts › invalid Date throws RangeError` | edge |
| `src/lib/points/settings.test.ts › POINTS_DEFAULTS equal the spec values` (enabled false, cutoff 540, kudos points 5, weekly budget 3, pair limit 2, Manager cap 50, Manager budget 300, Admin cap 500, three rules on with 5 points) | AC3 |
| `settings.test.ts › pointsSettingsFromRow(undefined) equals POINTS_DEFAULTS (a fresh copy, not the same object)` | AC3 |
| `settings.test.ts › pointsSettingsFromRow maps every snake column of a full row` | AC3 |
| `settings.test.ts › every default lies inside its bound constant` | AC3 drift |
| `src/lib/points/sources.test.ts › POINTS_SOURCES equals the list in points_ledger_source_check` (reads the migration file, like `season.test.ts:48`) and `EARNING_SOURCES` = all except `purchase` | AC2 drift |
| `src/server/points/points.db.test.ts › points ledger constraints (db) ›` amount 0 → 23514 `points_ledger_amount_check`; unknown source → 23514 `points_ledger_source_check`; reversal without reverses → 23514 `points_ledger_reversal_check`; duplicate (org, member, source, ref) → 23505 `points_ledger_org_member_source_ref_key`, checked for `grant` and `reversal` too; UPDATE → 55000 `points_ledger_append_only`; DELETE → 55000 `points_ledger_append_only` | AC2 |
| `points.db.test.ts › points ledger constraints (db) › a reversal of another member's row, a purchase, a reversal or a partial amount → 23514 points_ledger_reversal_rule; a second reversal of one row → 23505 points_ledger_org_reverses_key; another org's row → 23503` | AC2, OQ-149 |
| `points.db.test.ts › earn month (db) › created_at 2026-11-30T17:30:00Z gets 2026-12-01 and equals earnMonthUtc7(created_at); a supplied earn_month is overwritten` | AC4, ties the SQL zone to the lib function |
| `points.db.test.ts › earn month (db) › a December reversal of a November row stores 2026-11-01` | AC4, AC5 reversal month rule |
| `points.db.test.ts › idempotency key (db) › for each of the 8 sources a second insert ... on conflict (org_id, member_id, source, ref) do nothing returns no row; the same ref for another member or another org is accepted` | AC5 |
| `points.db.test.ts › member balance (db) › rows +5 checkin_early, +20 grant, −10 purchase, −5 reversal of the checkin row: spend 10, earned all time 20, earned this month per earn_month` | AC4, AC5 sums |
| `points.db.test.ts › member balance (db) › a November grant reversed in December: with now in November earned this month is 0; with now in December the reversal does not lower December` | AC4 OQ-149 |
| `points.db.test.ts › member balance (db) › no rows -> all zeros (numbers, not strings); org A member read with org B scope -> zeros` | AC4 R6, `::int` casts |
| `points.db.test.ts › points settings (db) › no row -> off + POINTS_DEFAULTS` | AC3 |
| `points.db.test.ts › points settings (db) › insert (org_id) returning *: pointsSettingsFromRow equals POINTS_DEFAULTS, and the returned columns minus org_id/updated_by/updated_at equal POINTS_SETTINGS_COLUMNS values` | AC3 drift guard |
| `points.db.test.ts › points settings (db) › a stored row is read back (enabled true, cutoff 480)` | AC3 |
| `scripts/schema-check.mjs` step 1 `1 later run applies points_ledger`; section 33 (see Approach step 5) | AC1, AC2 |

DB test rules: a fresh `newOrg()` plus `addMember` per test (rows can never be cleaned up). Fixture rows are inserted
with raw SQL. UPDATE and DELETE are tried on a committed fixture row. TRUNCATE is tested only in schema:check (inside
a rolled-back transaction), because the test database is shared by the run.

## Approach
1. Lib (`src/lib/points/`, R1 lib → lib only): `sources.ts`, `settings.ts`, `month.ts` and their unit tests. To stay
   in style, `earnMonthUtc7(now)` = `workDateUtc7(now).slice(0, 8) + "01"`.
2. Migration (R2, R6) exactly as in Data model. Never edit an applied migration.
3. Server (`src/server/points/`, each file starts with `import "server-only"`, imports `@/server/http/org-scope` and
   `@/lib/points/*` only). Use a local `type Db = { query(text, values): Promise<{ rows: any[] }> }` as in
   `src/server/org-settings/org-settings.ts:7`. `memberId` is a parameter; the caller (SIM-146) passes the verified
   member's id, never a body value (R6). Balance SQL:
   ```sql
   select coalesce(sum(amount), 0)::int as spend,
          coalesce(sum(amount) filter (where source <> 'purchase'), 0)::int as earned_all_time,
          coalesce(sum(amount) filter (where source <> 'purchase' and earn_month = $3::date), 0)::int as earned_month
   from points_ledger where org_id = $1 and member_id = $2
   ```
   with `$3 = earnMonthUtc7(now)`. No writes: no `insertLedgerRow` and no `grantAuto`. SIM-146 and SIM-147 add them.
4. DB tests in `src/server/points/points.db.test.ts` (pattern: `org-settings.db.test.ts:1-15`).
5. `scripts/schema-check.mjs`: step-1 check, then section 33 with `tx(fn, false)` (line 327) and `refused` (line 339).
   Each refusal case inserts its fixture rows (`A.org`, `m1`) inside its own rolled-back transaction. Cases:
   - The two tables, the named constraints, the three indexes and the four triggers exist.
   - Every refusal: amount 0; unknown source; reversal without `reverses` and a non-reversal with `reverses`; wrong
     sign; blank or padded ref; grant without reason; a bad actor; a duplicate key; a cross-org member → 23503; an
     unknown reversed id or another org's row → 23503; the four `points_ledger_reversal_rule` cases; a second
     reversal → `points_ledger_org_reverses_key`.
   - Accepted: the same key for another member or in org B.
   - Month edges `2026-11-30T17:30:00Z` → 2026-12-01 and `2026-12-31T16:59:59Z` → 2026-12-01; a reversal copies its
     row's month; a supplied `earn_month` is overwritten.
   - Update, delete and truncate → 55000 `points_ledger_append_only` (mirror lines 3272-3283).
   - `points_settings`: `insert (org_id)` defaults; out-of-range points 0 and 1001, cutoff 545 and 1440, pair limit
     11, weekly budget 51, budget 100001 refused with their constraint names; a second row for the org → 23505
     `points_settings_pkey`.
   - `counts()` and the seed are unchanged.
6. README bullet: tables, keys, trigger-owned `earn_month`, the append-only limits, no cascades, expand-only,
   rollback note.
7. Spec §4 line 162: replace the ref list with "work date, handoff id or `profile` for auto rules; the browser request
   id (UUID) for human-started writes (D168)", add "earn month (first day of the UTC+7 month the row counts in; a
   reversal copies it from the row it reverses, OQ-149)", and replace the key sentence with "Unique (org, member,
   source, ref) for every source (D168), so each event pays once and a re-sent request writes nothing new."
8. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. Locally: `pnpm migrate`,
   `pnpm schema:check`, `pnpm test:db` on `compose.dev.yml` Postgres.

Rules:
- R1: lib is pure; only server files import server code.
- R2: new forward-only file.
- R3: no config.
- R6: `org_id` on both tables and in every key, and every query goes through `orgQuery`.
- R7: no HTTP codes here.
- R5: tests above.

## Specialist input used
- database-optimizer: adopted
  - The DDL as the base: named constraints, sign check, reason required for grant/reversal, actor `system`-or-uuid
    check, the partial one-reversal-per-row index, history and month indexes, no cache table, no cascades.
  - The single BEFORE INSERT trigger for `earn_month` and the reversal rule (whole row, same member, not a purchase
    or reversal).
  - The trigger (not a rule) for append-only, 55000 with a constraint name.
  - Settings columns and bounds; the balance SQL with `::int`; the schema-check section 33 case list; the README
    bullet; the spec §4 fix.
- software-architect: adopted
  - `src/lib/points/` split (sources, settings with `fromRow`, month on `workDateUtc7`; no SQL time-zone math in app
    code).
  - Helpers take `(db, scope: OrgScope, ...)` through `orgQuery`, `now` injected; balance as one query; drift guard
    `insert (org_id) returning *`; sums tested as DB tests, no test-only reducer.
- software-architect: rejected
  - `insertLedgerRow` in this ticket. Reason: the orchestrator's reconciliation and the ticket scope ("read
    helpers"). AC5 idempotency is tested as the DB unique key with raw `on conflict do nothing`.
  - The composite FK `(org_id, member_id, reverses)`. The trigger already refuses another member's row with a clearer
    error (`points_ledger_reversal_rule`), and the plain `(org_id, reverses)` FK keeps the reference inside the org.
  - Checking `NEW.earn_month` against the target. Replaced by copying it in the trigger.
  - Rule points 5/10/10. 5 for all three, per the orchestrator default (Blocking question 1).
- Deferred to SIM-146: the partial index `(org_id, actor, earn_month) where source in ('grant', 'mission')`. Reason:
  its query is not fixed yet. Whether a reversal refunds a Manager's budget (architect OQ3) is SIM-146's question,
  and that changes the predicate. Adding the index later is expand-safe and cheap, because the table is small at
  first. SIM-146's plan should add it with its query.

## Assumptions
- Spec drift: §4 PointsLedger (line 162) says the key applies "for every source except `grant` and `reversal`" and that
  a purchase ref is an "item id", and it has no earn month. PTS-01 and D168 supersede it. This ticket corrects the §4
  row as a doc fix (flagged per CLAUDE.md "the spec wins; flag the conflict", and here the decision amends the spec).
- Checks stricter than the AC, accepted by the orchestrator's reconciliation:
  - The sign rule: `purchase` and `reversal` are negative, the rest positive, per PTS-03 "Grants are whole positive
    numbers".
  - `reverses` only on a reversal.
  - A reason is required for grant and reversal (PTS-03).
  - `actor` is `system` or a lowercase uuid (§4 "Identity `sub`, or `system`").
  A later negative source would need a migration that loosens the check (expand-safe).
- The cap bounds 1–1000 for `manager_grant_cap` and `admin_grant_cap` follow PTS-02 "Points values are whole numbers
  1–1000". The cutoff bound 0–1425 in 15-minute steps is 00:00–23:45 (OQ-146).
- The members FK takes KEY SHARE on the member row. Nothing writes the ledger in this ticket. SIM-146/147 must write the
  ledger row last in their transactions (database-optimizer lock note); their plans own that.
- `src/server/music/library.db.test.ts:182` deletes members of an org that will never have ledger rows, so it is
  unaffected.
- Hotspots: no other open ticket is `IN_PROGRESS`, `REVIEW` or `DONE`. SIM-146 to SIM-149 (same batch, `PLANNING`)
  build on `src/lib/points/` and `src/server/points/`. They may also touch `scripts/schema-check.mjs`,
  `db/migrations/README.md` and `docs/spec-v1.md`. They run after this ticket merges, so expect rebases there.
- The migration timestamp is a placeholder. Use any later `YYYYMMDDHHMMSS` if a newer file lands on `main` first.

## Blocking questions
(For Ming's batch approval round. The plan uses the defaults.)
1. When an org first turns points on, are the three auto rules (early check-in, device returned on time, profile
   complete) on or off, and how many points does each pay? The spec gives no default. **Default: all three on, 5
   points each.**
2. Bounds for the kudos weekly budget and the Manager monthly budget (the spec bounds only points values 1–1000 and the
   pair limit 1–10). **Default: kudos weekly budget 0–50, Manager monthly budget 0–100000 (0 = that Manager cannot
   grant).**

## Split proposal
None. The estimate is about 650 changed lines, of which about 400 are tests and the schema-check section, and about
250 are product code and docs. The migration, its constraint checks and its tests have to ship together (R2, R5), so
a split would leave the migration without its checks.
