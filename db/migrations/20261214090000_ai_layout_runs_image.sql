-- SIM-119.6d (LAY-08 phase 2, D200, OQ-238): an AI layout run records the plan image it sent: the sha256 and the pixel
-- size, never the bytes. Step 1 of 2 (the second file validates the check, as in 20261211150000/150100).
-- Expand-only: three nullable columns with no default (a metadata-only change, no table rewrite) and one new check. The
-- previous image names its insert columns and leaves the new ones null, which passes the check; its selects name
-- columns. Nothing is dropped, renamed, retyped, updated or deleted. The prompt check and the index are untouched.
-- The check is all-or-none. The explicit "is not null" terms matter: without them a row with only image_width set makes
-- the second term NULL, and a CHECK treats NULL as passing.
-- Locking: ACCESS EXCLUSIVE for the ALTER, held briefly; NOT VALID means no scan under it, and new rows are checked at
-- once. lock_timeout bounds the wait.
-- Rollback: forward-only (R2). Roll the app back by deploying the previous image, which ignores the columns. To
-- withdraw the feature a later migration may drop the check and the three columns.
set local lock_timeout = '5s';

alter table ai_layout_runs
  add column image_sha256 bytea null,
  add column image_width integer null,
  add column image_height integer null,
  add constraint ai_layout_runs_image_check check (
    (image_sha256 is null and image_width is null and image_height is null)
    or (image_sha256 is not null and image_width is not null and image_height is not null
        and octet_length(image_sha256) = 32
        and image_width between 1 and 2048 and image_height between 1 and 2048)
  ) not valid;
