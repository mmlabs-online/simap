-- SIM-145 (PTS-01, PTS-02; D160, D161, D162, D168; OQ-136, OQ-137, OQ-146, OQ-149): points ledger and settings.
-- Expand-only: new tables, functions and triggers; the previous image never reads them.
-- `earn_month` is owned by the BEFORE INSERT trigger (`Asia/Ho_Chi_Minh` = fixed UTC+7, D35; never write 'UTC+7',
-- because POSIX reads it as UTC-7). A reversal copies the month of the row it reverses (OQ-149).
-- Append-only limits: the table owner (`simap`, which runs migrations) can disable the trigger, and
-- `session_replication_role = replica` skips it, as for `audit_log`. A future org purge must drop or disable the
-- trigger in its own migration.
-- Rollback: none (forward-only). The previous image ignores both tables. If the feature is withdrawn, a later
-- migration drops the triggers, the functions and both tables (take a backup first: rows cannot be deleted one by one).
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
  if new.source = 'reversal' and new.reverses is not null then
    select * into r from points_ledger where org_id = new.org_id and id = new.reverses;
    if not found then
      raise exception 'reversed row not found' using errcode = '23503', constraint = 'points_ledger_reverses_fkey';
    end if;
    if r.member_id <> new.member_id or r.source in ('purchase', 'reversal') or new.amount <> -r.amount then
      raise exception 'a reversal reverses one whole non-purchase row of the same member'
        using errcode = '23514', constraint = 'points_ledger_reversal_rule';
    end if;
    new.earn_month := r.earn_month;
  else   -- a reversal without `reverses` falls through; points_ledger_reversal_check refuses it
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
