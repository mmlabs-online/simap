-- SIM-269 (PTS-02 Event hold, D242): an Admin sets every member's cookies to 0 for an event and returns them after it.
-- Two ledger sources, both with ref = hold id: event_hold (-) and event_return (+). Neither is earned, a spend or ever
-- reversed. points_ledger_org_member_source_ref_key allows one of each per member and hold. No table, column or
-- backfill. Expand-only: the previous image never writes the sources. Forward-only.
set local lock_timeout = '5s';

alter table points_ledger drop constraint points_ledger_source_check;
alter table points_ledger add constraint points_ledger_source_check check (source in ('checkin', 'checkin_early',
  'device_return_on_time', 'profile_complete', 'mission', 'kudos', 'grant', 'reversal', 'purchase',
  'music_upload', 'music_queue', 'music_skip', 'music_refund', 'lottery_ticket', 'lottery_prize',
  'gift_sent', 'gift_received', 'battle_stake', 'battle_payout', 'battle_refund', 'event_hold', 'event_return'));

alter table points_ledger drop constraint points_ledger_sign_check;
alter table points_ledger add constraint points_ledger_sign_check check (
  (source in ('purchase', 'reversal', 'music_upload', 'music_queue', 'music_skip', 'lottery_ticket', 'gift_sent', 'battle_stake', 'event_hold')
   and amount < 0)
  or (source not in ('purchase', 'reversal', 'music_upload', 'music_queue', 'music_skip', 'lottery_ticket', 'gift_sent', 'battle_stake', 'event_hold')
      and amount > 0));

-- Same body as 20261223120000_pet_battles.sql; only the refused source list gains the two event hold sources.
create or replace function points_ledger_before_insert() returns trigger language plpgsql as $$
declare r points_ledger%rowtype;
begin
  if new.source = 'reversal' and new.reverses is not null then
    select * into r from points_ledger where org_id = new.org_id and id = new.reverses;
    if not found then
      raise exception 'reversed row not found' using errcode = '23503', constraint = 'points_ledger_reverses_fkey';
    end if;
    if r.member_id <> new.member_id
       or r.source in ('purchase', 'reversal', 'music_upload', 'music_queue', 'music_skip', 'music_refund',
                       'lottery_ticket', 'lottery_prize', 'gift_sent',
                       'battle_stake', 'battle_payout', 'battle_refund',
                       'event_hold', 'event_return')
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
