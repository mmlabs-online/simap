## Attempt 1

## Security review: SIM-183 (music_tracks tombstone + source)

**Verdict: no blockers. Two 🟡 items are obligations for SIM-184/SIM-185, not defects in this diff.**

This diff only adds schema. It has no secrets, config, client code, LLM calls or authorization logic. simap uses its own `pg` role with app-side R6 scoping, not Supabase/RLS, so the RLS checks do not apply.

### Findings

🟢 db/migrations/20261210120000_music_track_tombstone.sql:20-27
- The migration only adds things: two nullable columns, `source` with a constant default, and two check constraints that every existing row satisfies.
- Nothing is dropped, renamed or updated, and `lock_timeout` is 5s.
- The delete guard (`music_tracks_never_deleted_trg`) is untouched, so tombstoned rows still cannot be hard-deleted. This keeps the audit trail. It is tested at scripts/schema-check.mjs:3371-3384 and in src/server/music/tracks.db.test.ts:164.

🟢 db/migrations/20261210120000_music_track_tombstone.sql:33-34
- The partial index starts with `org_id`, so the quota sums stay org-scoped (R6).
- `deleted_by` is a uuid `sub` with no FK, the same pattern as `uploaded_by`. No cross-org surface.

🟢 Old-image exposure check
- No music query in `src/server/music/*.ts` (non-test) uses `select *` or `row_to_json`, and `library.ts:52` has an explicit `COLS` list.
- So the new columns never reach an API response through the old image. No data leak from the expand step.

🟡 Fail-open default on `source` (db/migrations/20261210120000_music_track_tombstone.sql:23)
- Risk: the 100 MB member quota (OQ-179, SIM-185) counts only `source = 'lounge'`. Any member-upload insert that forgets to name `source` gets `'admin'` and is never counted. A member could then upload past their quota, up to the org's 1 GB limit.
- The default is needed now for expand-safety, so this migration is correct as written.
- Fix (SIM-185 plan):
  - The lounge insert must name `source = 'lounge'` explicitly.
  - A db test must check that a member upload row has `source = 'lounge'` and counts toward `member_quota`.
  - Once no image older than SIM-185 can run, a later migration should `alter column source drop default`, so a missing `source` fails with 23502 instead of quietly becoming `'admin'`.

🟡 Tombstones are not filtered anywhere yet (deferred to SIM-184; plan.md "Assumptions" records it)
- Current reads do not filter `deleted_at`:
  - `tracks.ts:43` (`libraryBytesUsed`) and `tracks.ts:60` (`trackById`)
  - `library.ts:67`, `:215`, `:248` and `:294`
  - `lounge.ts:82` and `:204`
  - `playback.ts:64`
- Today this is harmless because nothing writes a tombstone. When SIM-184 starts writing them, every one of these paths must treat a tombstoned track as 404 `not_found`, and playlist/jukebox add must refuse it. Otherwise deleted tracks stay listable and playable, and their bytes still count toward quota.
- The DB does not block un-deleting (`set deleted_at = null, deleted_by = null`) or later changes to `source`. Ming accepted keeping these as app-only rules, so SIM-184's review must check that no update path can clear the tombstone.
- The rollback hazard is documented in the migration header (lines 10-12): rolling the image back past SIM-184 would show deleted tracks again.

🟢 Tests (scripts/schema-check.mjs:3285-3395, src/server/music/tracks.db.test.ts:118-192, src/server/music/library.db.test.ts:101)
- The tests cover one-sided refusal in both directions, set/set accepted, `source` null and bad values (including case: `'Admin'`), the old-shape insert defaulting to `'admin'`, and delete of a tombstoned row refused.
- Mutating checks run in rolled-back `tx` calls, so the shared fixture is not changed.
- Minor, not a security issue: the `information_schema.columns` lookup at schema-check.mjs:3289-3290 has no `table_schema` filter. That is fine with one schema, and other checks in the file may do the same.

### Follow-ups (out of scope)
1. SIM-185:
   - Insert lounge uploads with an explicit `source = 'lounge'`, with a test that the row counts toward `member_quota`.
   - Add a later contract migration to drop the `source` default.
2. SIM-184:
   - Filter `deleted_at is null` in every read, write and add path listed above.
   - Add `and deleted_at is null` to `libraryBytesUsed`.
   - Test that a re-sent delete changes nothing.
   - Test that a tombstoned track cannot be added to a playlist.
3. Optional: a DB trigger to make the tombstone and `source` immutable, if the "never undone" app rule proves fragile.
