-- SIM-152 (D172): presence status v2. Expand: the check accepts the old keys (the previous image still writes them)
-- and the new ones. The new image writes only busy, in_call, chill, need_help and reads an old key as no status.
-- Contract (follow-up): null the old keys, then re-add the check with the four new keys only.
alter table presence drop constraint presence_status_key_check;
alter table presence add constraint presence_status_key_check
  check (status_key is null or status_key in
    ('busy', 'in_call', 'chill', 'need_help', 'meeting', 'lunch', 'focus'));
