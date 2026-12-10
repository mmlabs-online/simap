Consult report for SIM-183 (database)

## Findings
- `db/migrations/20261208170000_music.sql` creates `music_tracks` with `uploaded_by uuid not null` and `size_bytes bigint`. Its only secondary index is `music_tracks_org_uploaded_idx (org_id, uploaded_at desc, id)`, which doesn't serve a per-member sum.
- `music_tracks_never_deleted_trg` is a `before delete` row trigger. A tombstone is an `UPDATE`, so the guard needs no change. Rows are still never removed, which is acceptance criterion 3.
- `music_tracks_org_drive_file_key (org_id, drive_file_id)` stays valid for tombstones. Drive ids are not reused, and the tombstone keeps the file reference for the log of failed Drive removals.
- `jukebox_playlist_entries` has an FK to `music_tracks` with `on delete restrict`. Because the row survives, a tombstoned track can still have entries unless SIM-184 deletes them in the same transaction, as the spec says.
- Existing actor columns (`uploaded_by`, `licence_confirmed_by`) are sub claims with no FK, so `deleted_by` should follow that pattern.
- `scripts/schema-check.mjs` section "32 music (SIM-153)" has `newTrack(org, overrides)`, a `refused(...)` helper and the check "32 music_tracks delete refused (55000 ...)". The new checks fit there or in a new section 33.
- `db/migrations/README.md` has a Music entry (around line 227) that says "Tracks are never deleted". It needs an amendment.
- The latest migration is `20261210090000_missions.sql`.

## Recommendations
1. **Migration.** Add `db/migrations/20261210120000_music_track_tombstone.sql`. It should start with `set local lock_timeout = '5s';` and a header in the style of the music migration, covering expand-only, forward-only and a rollback note.
   - `alter table music_tracks add column deleted_at timestamptz null, add column deleted_by uuid null;`
   - Both columns have no default and no FK. Adding a nullable column with no default is metadata-only on PG 11+.
   - `alter table music_tracks add constraint music_tracks_deleted_check check ((deleted_at is null) = (deleted_by is null));` This meets the "both null or both set" criterion.
   - The constraint scan is trivial because every existing row is null/null. The table is small, so the plain add under `lock_timeout` is fine. `NOT VALID` plus `VALIDATE` isn't needed.
2. **Quota index.**
   - Use `create index music_tracks_org_member_live_idx on music_tracks (org_id, uploaded_by) include (size_bytes) where deleted_at is null;`
   - It covers SIM-185's per-member sum and also serves the org-wide used size. Both queries must repeat `deleted_at is null` so the planner can use the partial index. Hidden tracks still count, because the Drive file is kept.
   - `CREATE INDEX CONCURRENTLY` can't run inside the migrator's transaction, as the `set local` header shows. A plain create is acceptable at this table size, and the `lock_timeout` bounds the wait. Say so in the header.
   - Don't add an index on `deleted_by` or `deleted_at`, because nothing queries them.
3. **Guard.** Leave `music_tracks_guard_delete` and the trigger untouched. Only the README text changes: "never deleted; delete = tombstone (`deleted_at`/`deleted_by`), Drive file removed after commit".
4. **Tombstone immutability (optional).** The spec says "never undone". A small `before update` trigger could raise if `old.deleted_at is not null and new.deleted_at is distinct from old.deleted_at`. I'd leave this to SIM-184's app code, since a trigger widens this S ticket. Put it in the plan as a decision.
5. **Tests.**
   - `schema-check`:
     - Both columns exist, are nullable, and have types `timestamptz` and `uuid`.
     - The constraint refuses a one-sided `deleted_at` and a one-sided `deleted_by`, each with 23514 `music_tracks_deleted_check`.
     - It accepts null/null and set/set.
     - A hard delete is still refused (55000), including on a tombstoned row.
     - The partial index exists, with the expected predicate and `include`.
     - Insert with the old column list still works, which proves expand-safety.
     - Update the "1 later run applies ..." list if the smoke harness enumerates migration names.
   - `pnpm test:db`: add a constraint case in `src/server/music/tracks.db.test.ts`, which already uses a real DB.
6. **README and header.**
   - Add a SIM-183 entry. It should say that the previous image ignores the columns, and that a later migration drops the index, constraint and columns if the feature is withdrawn.
   - Mention that SIM-184 must delete playlist entries in the same transaction as the tombstone.

## Risks
- **Rollback after deletes exist.** Once SIM-184 is live, an image rollback makes tombstoned tracks reappear. The old image doesn't filter `deleted_at`, and their Drive files are gone, so it would list them and fail on audio GET. The migration alone is safe. Ship SIM-183 in an earlier release than the SIM-184 write path, as "expand then contract" intends, and note this in the SIM-184 plan.
- **Old-image quota.** During a mixed-version window, the old image counts deleted rows. This is harmless until SIM-184 exists.
- **Missing predicate.** If SIM-184 or SIM-185 leave out `deleted_at is null`, deleted tracks stay in the quota sum and the index goes unused. Tests there should cover "delete frees quota".
- **Tombstoned track added to a playlist.** Nothing at the DB level stops this, because the FK only needs the row to exist. The app must return 404 (SIM-184). A guard trigger is possible but not recommended now.
- **Lock.** The `ADD CONSTRAINT` and plain index take brief locks on a small table. The 5s `lock_timeout` makes a failure loud rather than a stall.
- **High path.** `db/migrations` needs Ming's plan approval (gate: plan-approval).

## Open questions
1. Should the "never undone" rule be enforced by a DB trigger (rec. 4), or left to the SIM-184 app code? My default is app code.
2. Is the partial `include` index acceptable, or should the plan use a plain `(org_id, uploaded_by)` as the ticket text says? My default is the partial/include version, which is a superset.
3. The spec says a deleted track is 404 everywhere, but the audit row keeps the track id and title. That is SIM-184's concern. This migration keeps title, artist, uploader and licence columns untouched, as the spec requires.

Relevant files:
- /home/user/simap/db/migrations/20261208170000_music.sql
- /home/user/simap/db/migrations/README.md
- /home/user/simap/scripts/schema-check.mjs
- /home/user/simap/src/server/music/tracks.db.test.ts
- /home/user/simap/docs/spec-v1.md, lines 1849-1857 (PRE-13 Delete) and 3061-3070 (OQ-182, OQ-183)
