-- SIM-183 (PRE-13 Delete, D177, OQ-179, OQ-182, OQ-183; Ming 2026-12-10 Q8): soft-delete tombstone and upload source
-- on music_tracks. Expand-only: two nullable columns without a default and one not-null column with a constant default
-- (all metadata-only on PG 11+, no rewrite), two check constraints that every existing row satisfies (null/null,
-- 'admin'), and one partial index. No drop, rename, type change, or update or delete of existing rows, so the previous
-- image keeps working: every music query lists its columns, so it never sees deleted_at / deleted_by / source, and its
-- inserts (admin uploads, the only kind it has) get source 'admin' from the default.
-- The index is a plain CREATE INDEX (the migrator runs each file in a transaction, so CONCURRENTLY is not possible);
-- music_tracks is small and lock_timeout bounds the wait.
-- The never-deleted guard (music_tracks_never_deleted_trg) is unchanged: a tombstone is an UPDATE, rows are never removed.
-- Rollback: forward-only (R2). To withdraw the feature a later migration drops the index, the constraints and the
-- columns. Once tracks have been tombstoned (SIM-184), do not roll the image back past SIM-184: the older image would
-- list deleted tracks whose Drive files are gone.

set local lock_timeout = '5s';

-- Tombstone: deleted_by is the deleting member's sub claim, without a foreign key (like uploaded_by and
--    licence_confirmed_by). Both are set together, by the delete API (SIM-184); the delete is never undone (app rule).
-- Source: who added the track. 'admin' = Admin library upload (PRE-13, every existing row); 'lounge' = member upload
--    in a Music Lounge (SIM-185), the only tracks that count toward the 100 MB member quota (OQ-179).
alter table music_tracks
  add column deleted_at timestamptz null,
  add column deleted_by uuid null,
  add column source text not null default 'admin';

alter table music_tracks
  add constraint music_tracks_deleted_check check ((deleted_at is null) = (deleted_by is null)),
  add constraint music_tracks_source_check check (source in ('admin', 'lounge'));

-- Live bytes per member (member quota: org_id = $1 and uploaded_by = $2 and source = 'lounge' and deleted_at is null,
--    SIM-185) and per org (library limit: org_id = $1 and deleted_at is null, OQ-153 / SIM-184); both are index-only
--    scans. Queries must repeat `deleted_at is null` to use it. Hidden tracks stay in it: their files are kept and
--    still count.
create index music_tracks_org_member_live_idx on music_tracks (org_id, uploaded_by, source) include (size_bytes)
  where deleted_at is null;
