## Attempt 1

## Security review: SIM-184 (music track delete API)

**Verdict: no blockers.** I found nothing that needs a fix before merge. All six focus areas hold up in the code: org scoping (R6), auth codes only from the wrapper (R7), who may delete, tombstone filters on every read, no way to un-delete, and the Drive failure log. This was read-only: I had no shell, so I did not run any checks myself. The green-check claims come from `impl-log.md`.

### Findings

**R6 org scoping — 🟢 no issue**
- Every query in `deleteTrack` goes through `orgQuery(scope)` with `org_id = $1` (`src/server/music/library.ts:310-339`): the lock select, the tombstone UPDATE, the entry DELETE, `renumberPlaylists` and `writeAudit`.
- An id from another org gives no row, so the result is 404 (`library.ts:322`).
- The Drive `deleteFile` is not org-checked itself (`src/server/drive/drive.ts:9-10`). That is safe here because the file id comes only from the org-scoped locked row (`library.ts:357`).
- Admin status comes from `ctx.tier` (which covers the D86 grant through the wrapper). Ownership is `uploaded_by === ctx.sub` (`src/app/api/music/tracks/[id]/route.ts:42`). `members.tier` is never read.

**R7 auth codes — 🟢 no issue**
- The `DELETE` handler in `route.ts:32-49` does no work between `withAuth` and the service except the UUID check (404) and the pool lookup (503).
- The owner refusal is the service's 422 `not_allowed`, never a 403. Every refusal (`library.ts:322-325`) returns before the first write.
- Deactivated uploaders are stopped by `memberGate` in the wrapper (`src/server/http/with-auth.ts:94`) before any side effect.
- The Drive delete runs after the commit and can never change the status.
- A repeat delete returns 200 with no write, no audit and no Drive call (`library.ts:325`, `360`).

**Who may delete — 🟢 no issue**
- The rule in `src/lib/music/track-delete.ts:12-14` matches the plan's Q1 default:
  - Admin or uploader: delete a live track, or a harmless repeat on a deleted one.
  - Anyone else: 422 on a live track, 404 on a deleted one.
- The owner comparison is an exact string match.
- Two small information leaks are already accepted by the spec and the plan's Assumptions, so they are not new findings:
  - A member can tell that a hidden track exists, because it gives 422 instead of 404.
  - A demoted ex-Admin can still delete the tracks they uploaded themselves.

**Tombstone filters on every read — 🟢 no issue**
- I searched every `music_tracks` query in the non-test `src/` code. Every live-row read has `deleted_at is null`:
  - `library.ts:71`, `:217`, `:381`
  - `src/server/music/tracks.ts:43`, `:60`
  - `src/server/music/lounge.ts:82`, `:204`
  - `src/server/music/playback.ts:65`
- The only reads without it are the insert (`library.ts:143`) and the delete's own lock select (`library.ts:314`), which should see tombstones.
- `getTrackAudio` goes through the filtered `trackById` before the ETag check (`library.ts:410`), so a deleted track gets no 304 and no Drive call.
- The playlist add (`lockTrackForPlaylistAdd`) and the lounge add both keep the filter inside the same `for share` locking query. A concurrent delete's commit is therefore re-checked.

**No way to un-delete — 🟢 no issue (app rule only; follow-up already logged)**
- No statement in `src/` sets `deleted_at` back to null. The only write to it is guarded by `deleted_at is null` (`library.ts:330-331`).
- The rename and hide/show UPDATEs (`library.ts:197`, `:250`) have no tombstone filter themselves. They only run after `lockRow` (live rows only, `for update`) in the same transaction, and the delete takes the same row lock, so they cannot touch a tombstoned row.
- 💭 This is enforced by the app only. The impl-log already lists a DB trigger refusing a reset as a follow-up; I agree with it.

**Drive delete logging — 🟢 no issue**
- `removeTrackFile` (`library.ts:283-289`) logs exactly `{ event: "music_drive_delete_failed", driveFileId }`. It contains no title, member or track id.
- The Drive client adds no logging of its own (`src/server/drive/client.ts` has no `console.*`).
- `useDrive` is called inside the `try`, so "Drive turned off" is also logged and never thrown.
- A Drive 404 counts as success (`client.ts:639`).
- The audit meta holds the title and size but no uploader name, as the spec requires.
- `syncJukeboxes` and `syncLounges` never throw (`playback.ts:225`, `lounge.ts:326`), so the Drive delete always runs once the transaction has committed.

**💭 Note: a file can be left in Drive with no log line** (`library.ts:308-363`)
- If the COMMIT outcome is unknown (the transaction throws after the UPDATE), or the process dies between commit and `removeTrackFile`, the Drive file stays and nothing is logged.
- A later delete is a `repeat` and never calls Drive, so the file is never cleaned up.
- The upload path logs `music_drive_orphan` in the same situation (`library.ts:168`).
- This costs storage and leaves an audio file in the org's own folder. It exposes nothing across orgs. The spec says failed removals are not retried in v1, so I am not asking for a change in this ticket.

**💭 Note: test gap for the D86 grant**
- The route tests (`src/app/api/music/music-routes.test.ts:417-477`) do not cover a super-admin (D86) token on DELETE.
- That path goes through the wrapper's super-admin write handling (`with-auth.ts:101`) before the handler. A test showing it reaches the service with `isAdmin: true` would document the plan's "Admin (incl. D86 grant)" claim.

### Follow-ups (out of scope)
1. DB trigger that refuses `deleted_at` going from non-null back to null, as a migration ticket (already in the impl-log).
2. A later clean-up pass for Drive files of deleted tracks whose delete was never confirmed (the unknown-commit and crash case above).
3. SIM-185 must use `deleted_at is null` in the per-member quota sum and own the "delete frees member quota" test (already in the impl-log).
