# Security review — SIM-153

## Attempt 1

**Verdict: no blockers. PASS from the security side.** Only notes for later tickets.

Read: `db/migrations/20261208170000_music.sql`, `src/server/music/tracks.ts`, `src/lib/music/types.ts`, the `orgQuery` guard in `src/server/http/org-scope.ts` and the cross-org cases in `src/server/music/tracks.db.test.ts`. Read/Grep only; relies on the green results recorded in impl-log.md.

### Findings

🔴 Blockers: none.

🟡 Should-fix: none.

🟢 Correct (no change needed):
1. **Org scoping in the schema (R6).** Both new tables have `org_id not null`; `music_tracks_org_id_key unique (org_id, id)` gives a composite target; both playlist FKs include `org_id` (`(org_id, room_id) → rooms (org_id, id)`, `(org_id, track_id) → music_tracks (org_id, id)`, migration lines 71-74), so an entry cannot point at another org's room or track; schema-check section 32 tests both cross-org directions (23503). PK and position key start with `org_id`; `music_tracks_org_drive_file_key` is per org.
2. **Org scoping in queries (R6).** `libraryBytesUsed` (tracks.ts:43) and `trackById` (tracks.ts:60) go through `orgQuery` with `where org_id = $1` bound from `scope.orgId`; `trackById` returns null for a non-UUID before querying; `tracks.db.test.ts:52,91` cover "ignores other orgs" and "null for another org's track".
3. **Backfill (migration lines 175-185).** Name-clash lookup limited to the same org; insert keyed on `(org_id, builtin_key)`; `map_items_seed` is not `security definer`.
4. **Safe defaults.** `hidden` and `rooms.music_lounge` default false; CHECKs bound title/artist length, format, sizes, `drive_file_id` and `etag` patterns; the delete trigger stops quota dodging by deletion.
5. **Secrets (R3).** No credentials, tokens or env values; `src/lib/music/types.ts` has only constants and the DTO; no `server-only` import in lib.

### Notes for later tickets (SIM-154)
- 💭 Do not send `MusicTrackRecord` (tracks.ts:9-14: `driveFileId`, `etag`, `licenceConfirmedBy/At`) to the browser; add a `toTrackDto(record)` projection and check route responses use it.
- 💭 `drive_file_id` is unique only within an org: always resolve the Drive file through `trackById(scope, id)`, never accept a Drive id from the request.
- 💭 The delete guard (`music_tracks_never_deleted_trg`) blocks a future org purge or GDPR erasure; that ticket must disable it explicitly.
- 💭 The 1 GB limit can be raced by concurrent uploads; SIM-154 needs the per-org upload lock.

### Follow-ups (out of scope)
- SIM-154: DTO-only responses, org-scoped Drive lookup, per-org upload lock, delete playlist entries in the same transaction that hides a track.
