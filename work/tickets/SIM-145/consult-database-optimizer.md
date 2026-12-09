# SIM-145 consult: database-optimizer

(Saved by the orchestrator from the consultant's read-only report, 2026-12-09. Nothing was run against a database.)

## Findings
- **House style.** Each migration starts with `set local lock_timeout = '5s';` and a header comment (expand-only + rollback note), no begin/commit. Constraint names `<table>_<cols>_key|_fkey|_check|_idx`. org_id first in every key and FK; `unique (org_id, id)` is the FK target.
- **Append-only precedent is a trigger.** `audit_log_append_only` raises 55000 from a row trigger and a truncate trigger; `music_tracks_guard_delete` sets `constraint = '...'` on the error so services/tests can map it.
- **Test cleanup unaffected.** test:db creates one throwaway database (real migrator, `drop database ... with (force)`); tests isolate with `newOrg()` and never delete/truncate. schema-check rolls back with `tx(fn, false)`.
- **Tests:** ledger rows can never be cleaned up → fresh org per test; test update/delete by inserting a row in a transaction and then trying.
- **Spec drift.** §4 PointsLedger row says the key applies "except grant and reversal" and purchase ref is an "item id". D168/PTS-01 supersede: key applies to every source, ref is the browser request id. Update §4 in the same PR.
- **Rule point defaults** not in the spec (only kudos 5, budget 3, cutoff 09:00, Manager 50/300, Admin 500, pair limit 2). See OQ 1.

## 1. Migration `db/migrations/<ts>_points_ledger.sql` (after 20261208170000)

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
  earn_month date not null,                       -- set by the BEFORE INSERT trigger, never by the writer
  created_at timestamptz not null default now(),
  constraint points_ledger_pkey primary key (id),
  constraint points_ledger_org_id_key unique (org_id, id),
  constraint points_ledger_org_member_source_ref_key unique (org_id, member_id, source, ref),  -- D168, every source
  constraint points_ledger_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint points_ledger_reverses_fkey foreign key (org_id, reverses) references points_ledger (org_id, id),
  constraint points_ledger_amount_check check (amount <> 0),
  constraint points_ledger_source_check check (source in ('checkin_early','device_return_on_time','profile_complete',
    'mission','kudos','grant','reversal','purchase')),
  constraint points_ledger_reversal_check check ((source = 'reversal') = (reverses is not null)),
  constraint points_ledger_sign_check check ((source in ('purchase','reversal') and amount < 0)
    or (source not in ('purchase','reversal') and amount > 0)),
  constraint points_ledger_ref_check check (btrim(ref) = ref and char_length(ref) between 1 and 100),
  constraint points_ledger_reason_check check ((reason is null or (btrim(reason) = reason and char_length(reason) between 1 and 200))
    and (source not in ('grant','reversal') or reason is not null)),
  constraint points_ledger_actor_check check (actor = 'system'
    or actor ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  constraint points_ledger_earn_month_check check (extract(day from earn_month) = 1)
);
```

- Types: `amount integer` (`sum` is bigint → cast `::int`, else node-pg returns a string). `actor text` = `system` or a lowercase uuid sub; no FK (super-admin has no member row). `member_id` composite FK to members, NO ACTION (members are never deleted; also enforces that super-admin accounts never earn).
- Checks beyond the ticket: sign (purchase/reversal < 0, others > 0, per PTS-03); reversal XOR reverses; reason required for grant and reversal. NFC/code-point rules on reason stay in the app validator.
- **One reversal per row:** `create unique index points_ledger_org_reverses_key on points_ledger (org_id, reverses) where reverses is not null;` (the D168 key alone would allow two reversals with different request ids).
- Indexes: `points_ledger_org_member_created_idx (org_id, member_id, created_at desc, id desc)` (history keyset + per-member sums); `points_ledger_org_month_member_idx (org_id, earn_month, member_id) include (amount) where source <> 'purchase'` (ranking / earned this month). No separate all-time index.
- **Cached balance table: no.** A member has at most a few hundred rows; a cache adds a second write, lock-order rule and drift. Revisit only if a member exceeds ~10^5 rows or the ranking scan is measured slow.

## 2. earn_month and reversal: one BEFORE INSERT trigger

```sql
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
    new.earn_month := r.earn_month;   -- OQ-149: counts in the reversed row's month
  else
    new.earn_month := date_trunc('month', new.created_at at time zone 'Asia/Ho_Chi_Minh')::date;  -- D35 UTC+7 month
  end if;
  return new;
end
$$;
create trigger points_ledger_before_insert_trg before insert on points_ledger
  for each row execute function points_ledger_before_insert();
```

- The DB owns the month; the trigger overwrites any supplied `earn_month`. `created_at` holds its default inside a BEFORE trigger, so tests can pass an explicit `created_at` for month fixtures.
- Admin-only and the reason rule stay in the service. Reversed rows are immutable, so no lock is needed.
- The trigger runs before ON CONFLICT arbitration, so a repeated request id still does nothing; a second reversal with a new ref raises 23505 on `points_ledger_org_reverses_key` (service maps to 409).
- Earned never goes negative (a reversal cancels one earlier positive row in the same month); only spend can (OQ-149).

## 3. Append-only: trigger, not rule

```sql
create function points_ledger_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'points_ledger is append-only' using errcode = '55000', constraint = 'points_ledger_append_only';
end
$$;
create trigger points_ledger_no_change_trg before update or delete on points_ledger
  for each row execute function points_ledger_append_only();
create trigger points_ledger_no_truncate_trg before truncate on points_ledger
  for each statement execute function points_ledger_append_only();
```

- Loud, mappable error (55000 + constraint name) like `audit_log`/`music_tracks`. A rule `do instead nothing` silently succeeds, interacts oddly with `returning`/`on conflict`, and does not cover TRUNCATE.
- Header limits: the table owner (`simap`, which runs `pnpm migrate`) can disable the trigger; `session_replication_role = replica` skips it; `revoke update, delete` is a grant step for Ming (README forbids grants in migrations); a future org purge must drop/disable the trigger in its own migration.
- `seed:dev` must write ledger rows with `on conflict do nothing`.
- Lock note: member FK takes KEY SHARE on the member row. Write the ledger row last, after the domain row, and no new lock order appears. Spending (later ticket): lock member row FOR UPDATE, read balance, insert.

## 4. `points_settings` (one row per org, no row = off)

```sql
create table points_settings (
  org_id uuid not null,
  enabled boolean not null default false,
  checkin_early_on boolean not null default true,        -- default on/off and points: see OQ 1
  checkin_early_points integer not null default 5,
  device_return_on_time_on boolean not null default true,
  device_return_on_time_points integer not null default 5,
  profile_complete_on boolean not null default true,
  profile_complete_points integer not null default 5,
  checkin_cutoff_minutes integer not null default 540,   -- minutes after 00:00 UTC+7; 09:00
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
  constraint points_settings_cutoff_check check (checkin_cutoff_minutes between 0 and 1425 and checkin_cutoff_minutes % 15 = 0),
  constraint points_settings_kudos_check check (kudos_weekly_budget between 0 and 50 and kudos_pair_limit between 1 and 10),
  constraint points_settings_manager_budget_check check (manager_monthly_budget between 0 and 100000)
);
```

- Same shape as `org_settings`: org_id PK, no FK (orgs live in Identity), `updated_by` uuid without FK. Minutes as integer avoids `time` parsing.
- Column defaults equal a `POINTS_DEFAULTS` constant in code; a test asserts they match.
- `getPointsSettings` returns `{ enabled: false, ...defaults }` when no row.
- Bounds 1–1000 and 1–10 are from the spec/OQ-137; the weekly-budget and monthly-budget bounds are a proposal.

## 5. Read helpers (`src/server/points/*`, `import "server-only"`, via `orgQuery`, `org_id = $1` first)

```sql
select coalesce(sum(amount), 0)::int                                                          as spend_balance,
       coalesce(sum(amount) filter (where source <> 'purchase'), 0)::int                      as earned_all_time,
       coalesce(sum(amount) filter (where source <> 'purchase' and earn_month = $3::date), 0)::int as earned_month
from points_ledger
where org_id = $1 and member_id = $2
```

- `$3` = `monthStart` from a pure lib function `currentEarnMonth(now: Date): string` (fixed +7 offset; no DST in Vietnam), clock injected. `memberId` comes from the caller's verified member row, never the request body (R6).
- Ranking (P4; index built for it): `select member_id, sum(amount)::int as earned from points_ledger where org_id = $1 and earn_month = $2::date and source <> 'purchase' group by member_id having sum(amount) > 0 order by earned desc, member_id`.
- History (later): keyset `(created_at,id) < ($3,$4) order by created_at desc, id desc limit $5`.
- Idempotent insert: `insert ... on conflict (org_id, member_id, source, ref) do nothing returning id`; if no row, select the existing row by the key.

## 6. schema-check.mjs
1. Add `check("1 later run applies points_ledger", later.some((l) => l.includes("points_ledger")))` next to the music check (~line 252).
2. Section 2 (org_id not null, FKs include org_id, unique keys start with org_id) already covers both tables.
3. New section `33 points ledger and settings (SIM-145)` after section 32 (ends ~line 3251), before `// extras`, using `tx(..., false)`, `A.org`, `m1.id`, a member of `B.org`. Cases with `refused(..., code, constraint)`: amount 0; unknown source; reversal without reverses / non-reversal with reverses; wrong sign; blank ref; grant without reason; bad actor; duplicate key (incl. grant and reversal); same key in another org/member accepted; cross-org member 23503; reversing another org's row 23503; unknown reversed id 23503; reversal of another member's row / a purchase / a reversal / wrong amount → 23514 `points_ledger_reversal_rule`; second reversal → 23505 `points_ledger_org_reverses_key`; month edges (`2026-11-30T17:30:00Z` → 2026-12-01; `2026-12-31T16:59:59Z` stays December); reversal copies the month; supplied earn_month overwritten; update/delete/truncate → 55000 (mirror `x audit_log` checks ~lines 3272-3283); `points_settings` defaults on `insert (org_id)`, out-of-range values refused, second row 23505 `points_settings_pkey`.
4. `counts()` seed list needs no change.

## 7. Tests (R5)
- `src/server/points/points.db.test.ts`: sums (spend incl. purchase and reversal; earned excl. purchase; month filter; all-time); reversal month (November row reversed in December lowers November only); idempotency per source; org scoping (same member id via another org's scope → zeros); append-only 55000; no-row settings → off + defaults.
- Unit: `currentEarnMonth` at the 17:00 UTC boundary; `POINTS_DEFAULTS` equal to spec values.
- README bullet "Points ledger and settings (SIM-145, …)" with rollback note.

## Risks
- Append-only bypassable by the owner and `session_replication_role` (accepted, as for audit_log; revoke is Ming's step).
- Rows can never be removed → keep seeds idempotent and `NODE_ENV` guards.
- Sign check stricter than the ticket; a later negative source needs a loosening migration (expand-safe).
- `earn_month` owned by the trigger; only tests pass `created_at` explicitly.
- New auto rule later = `add column ... not null default` (metadata-only, expand-safe).
- No cascades.

## Open questions
1. Default on/off and points for the three auto rules (assumed on, 5 each).
2. Accept the sign check and "grant and reversal require a reason"?
3. `actor` text (`system` or uuid, per spec) vs `actor_sub uuid null`? Recommend text.
4. Bounds for `kudos_weekly_budget` (0–50) and `manager_monthly_budget` (0–100000)?
5. Update the §4 PointsLedger row in this PR.
