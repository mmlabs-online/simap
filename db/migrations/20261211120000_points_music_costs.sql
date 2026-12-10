-- SIM-194 (PTS-12; D182, D183; OQ-199, OQ-204): music cost ledger sources and the three music prices.
-- Expand-only: the source check accepts a superset (four music sources appended; `checkin` kept, SIM-191); the sign
-- check is unchanged for every existing source (music_upload/queue/skip negative, music_refund positive); the
-- before-insert function also refuses a reversal of any music row (OQ-204); three price columns with constant
-- defaults (1, 1, 2; 0 = free; no table rewrite). The previous image never writes a music source, never reads the
-- price columns, and its settings update names its columns, so it leaves them untouched.
-- Rollback: none (forward-only). If withdrawn, a later migration drops the three columns and the range check. The
-- source and sign checks must stay wide while music rows exist (the append-only trigger blocks deleting them), so any
-- later migration that widens `points_ledger_source_check` must keep `checkin` and the four music sources.
set local lock_timeout = '5s';

alter table points_ledger drop constraint points_ledger_source_check;
alter table points_ledger add constraint points_ledger_source_check check (source in ('checkin', 'checkin_early',
  'device_return_on_time', 'profile_complete', 'mission', 'kudos', 'grant', 'reversal', 'purchase',
  'music_upload', 'music_queue', 'music_skip', 'music_refund'));

alter table points_ledger drop constraint points_ledger_sign_check;
alter table points_ledger add constraint points_ledger_sign_check check (
  (source in ('purchase', 'reversal', 'music_upload', 'music_queue', 'music_skip') and amount < 0)
  or (source not in ('purchase', 'reversal', 'music_upload', 'music_queue', 'music_skip') and amount > 0));

-- Same body as 20261209120000_points_ledger.sql:52-69; only the refused source list and the message change.
create or replace function points_ledger_before_insert() returns trigger language plpgsql as $$
declare r points_ledger%rowtype;
begin
  if new.source = 'reversal' and new.reverses is not null then
    select * into r from points_ledger where org_id = new.org_id and id = new.reverses;
    if not found then
      raise exception 'reversed row not found' using errcode = '23503', constraint = 'points_ledger_reverses_fkey';
    end if;
    if r.member_id <> new.member_id
       or r.source in ('purchase', 'reversal', 'music_upload', 'music_queue', 'music_skip', 'music_refund')
       or new.amount <> -r.amount then
      raise exception 'a reversal reverses one whole earned row of the same member'
        using errcode = '23514', constraint = 'points_ledger_reversal_rule';
    end if;
    new.earn_month := r.earn_month;
  else   -- a reversal without `reverses` falls through; points_ledger_reversal_check refuses it
    new.earn_month := date_trunc('month', new.created_at at time zone 'Asia/Ho_Chi_Minh')::date;
  end if;
  return new;
end $$;

alter table points_settings add column music_upload_price integer not null default 1;
alter table points_settings add column music_queue_price integer not null default 1;
alter table points_settings add column music_skip_price integer not null default 2;
alter table points_settings add constraint points_settings_music_prices_check check (
  music_upload_price between 0 and 1000 and music_queue_price between 0 and 1000
  and music_skip_price between 0 and 1000);
