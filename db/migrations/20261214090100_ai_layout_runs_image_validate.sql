-- SIM-119.6d step 2 of 2 (see 20261214090000_ai_layout_runs_image.sql for why there are two files): validate the new
-- check. Every existing row has all three columns null, so the validation passes.
-- If this file fails (for example on lock_timeout), the schema stays usable by the previous image and by this one; a
-- re-run of the migrator applies it.
set local lock_timeout = '5s';

-- VALIDATE takes SHARE UPDATE EXCLUSIVE: run inserts continue during the scan.
alter table ai_layout_runs validate constraint ai_layout_runs_image_check;
