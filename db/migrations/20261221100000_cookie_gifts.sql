-- SIM-258 (PTS-16, NTF-01; D233, D168; R2): cookie gifts between members.
-- Expand-only: a new table with an append-only guard, a widened notification kind check, widened ledger source/sign
-- checks and a redefined points_ledger_before_insert() (one more refused source).
-- `id` is the browser request id (D168) and is also the `ref` of both ledger rows, so the key (org_id, id) is the
-- spec's "unique (org, request id)".
-- Previous image: never reads cookie_gifts, never writes gift_sent, gift_received or the new kind, so every check
-- accepts all it writes. Rolling the app back after gifts exist: its NOT_EARNED_SOURCES lacks gift_sent, so the
-- sender's earned figure would include the negative row; its boards ignore gift rows; its history labels them "Other".
-- Rolling back this release alone is clean.
-- Later-widening rule: any later points_ledger_source_check / points_ledger_sign_check widening keeps gift_sent and
-- gift_received; any later notifications_kind_check widening keeps kudos_received, lottery_result and gift_received.
-- Rollback: forward-only (R2). A later migration drops the triggers, the function and the table (backup first) and
-- narrows the kind check only after deleting gift_received notifications; the ledger checks stay wide while gift rows
-- exist (append-only ledger).

set local lock_timeout = '5s';

-- 1. Gifts. Append-only; the sender's balance is checked by the service under the per-member lock.
create table cookie_gifts (
  id uuid not null,                         -- the browser request id
  org_id uuid not null,
  from_member_id uuid not null,
  to_member_id uuid not null,
  amount integer not null,
  message text null,
  created_at timestamptz not null default now(),
  constraint cookie_gifts_pkey primary key (org_id, id),
  constraint cookie_gifts_from_member_fkey foreign key (org_id, from_member_id) references members (org_id, id),
  constraint cookie_gifts_to_member_fkey foreign key (org_id, to_member_id) references members (org_id, id),
  constraint cookie_gifts_not_self_check check (from_member_id <> to_member_id),
  constraint cookie_gifts_amount_check check (amount > 0),
  constraint cookie_gifts_message_check check (message is null or (btrim(message) = message and char_length(message) between 1 and 200))
);

-- 2. Append-only guard (same shape as kudos_append_only). A future org purge must drop or disable it.
create function cookie_gifts_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'cookie_gifts is append-only' using errcode = '55000', constraint = 'cookie_gifts_append_only';
end $$;
create trigger cookie_gifts_no_change_trg before update or delete on cookie_gifts
  for each row execute function cookie_gifts_append_only();
create trigger cookie_gifts_no_truncate_trg before truncate on cookie_gifts
  for each statement execute function cookie_gifts_append_only();

-- 3. Notification kind `gift_received` (entity type `points`, unchanged); the 19 previous kinds are kept.
alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check check (kind in (
  'seat_request_approved', 'seat_request_rejected', 'seat_assigned', 'seat_released',
  'device_transfer_waiting', 'device_return_confirmed', 'device_extension_approved', 'device_extension_rejected',
  'work_seat_request', 'work_device_return', 'work_device_extension',
  'device_import_assigned',
  'chat_mention',
  'points_granted', 'points_reversed',
  'mission_claim_approved', 'mission_claim_rejected',
  'kudos_received',
  'lottery_result',
  'gift_received'));

-- 4. Ledger, last (ACCESS EXCLUSIVE and a scan, held to commit). Sources: the 15 of SIM-214 plus gift_sent (-) and
--    gift_received (+). gift_sent is never reversed; gift_received stays reversible (an Admin reversal, PTS-03).
alter table points_ledger drop constraint points_ledger_source_check;
alter table points_ledger add constraint points_ledger_source_check check (source in ('checkin', 'checkin_early',
  'device_return_on_time', 'profile_complete', 'mission', 'kudos', 'grant', 'reversal', 'purchase',
  'music_upload', 'music_queue', 'music_skip', 'music_refund', 'lottery_ticket', 'lottery_prize',
  'gift_sent', 'gift_received'));

alter table points_ledger drop constraint points_ledger_sign_check;
alter table points_ledger add constraint points_ledger_sign_check check (
  (source in ('purchase', 'reversal', 'music_upload', 'music_queue', 'music_skip', 'lottery_ticket', 'gift_sent')
   and amount < 0)
  or (source not in ('purchase', 'reversal', 'music_upload', 'music_queue', 'music_skip', 'lottery_ticket', 'gift_sent')
      and amount > 0));

-- Same body as 20261216110000_lottery_schema.sql; only the refused source list gains 'gift_sent'.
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
                       'lottery_ticket', 'lottery_prize', 'gift_sent')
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
