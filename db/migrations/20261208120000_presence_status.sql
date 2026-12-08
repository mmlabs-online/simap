-- SIM-089: presence status (spec PRE-10, D156). Expand-only: one nullable column on `presence`, nothing else touched.
-- null = no status. The status ends with the presence: the server clears it on check-out, on a same-day reopen and on a
-- D82 system end; a row of an earlier work date counts as ended on read (PRE-05), so no job is needed.
-- Named `status_key` because the read queries join `members`, which has its own `status`. Display only (D78): never
-- read by exports, search, the dashboard or reports, and setting it writes no audit row.
-- The previous image never reads or writes the column (it ignores it), so a rollback is safe.
alter table presence add column status_key text null;
alter table presence add constraint presence_status_key_check
  check (status_key is null or status_key in ('busy', 'meeting', 'lunch', 'focus'));
