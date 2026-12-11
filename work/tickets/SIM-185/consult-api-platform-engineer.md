**SIM-185 consult (read-only). Files read: ticket, spec PRE-13/PRE-15, `lounge.ts`, `library.ts`, the queue route, the Admin upload route, `validateUploadQuery`.**

## Findings
1. **SIM-182 and SIM-183 are not in this tree.**
   - `MUSIC_LIMITS.fileBytes` in `src/lib/music/types.ts:16` is still 10 MB. The spec says 15 MB.
   - `music_tracks` has no `deleted_at` or `deleted_by`. The `deleted_at` hits in `src` are all chat and push code.
   - `libraryBytesUsed` (`tracks.ts`) and `listTracks` do not exclude deleted rows yet.
   - The plan must assume both tickets are merged first. The `member_quota` and `library_full` queries must use `deleted_at is null`.
2. **The add checks are inline in `addToLounge`** (`lounge.ts:187-251`). They run inside one transaction, in this order: room 404, `not_a_lounge`, no member row (`not_allowed`), `not_checked_in`, `not_checked_in_here`, track 404, `track_hidden`. The queue limits (`already_queued`, `queue_limit`, `queue_full`) run afterwards on in-memory state through `planAdd`.
3. **The spec order does not match the order the code checks things.**
   - The spec wants the add refusals, then `licence_not_confirmed`, then `audio_*`, then `library_full`, then `member_quota`.
   - `queue_limit` and `queue_full` come from memory state and need the room task (`deps.queue.run(keyOf(...))`).
   - The audio checks need the body bytes.
   - So the route cannot read the body first. It needs a pre-check phase before `readBytes`.
4. **The Admin route (`api/music/tracks/route.ts`) does the checks in a different order.** `validateUploadQuery` returns `licence_not_confirmed` only after title and artist are valid. A bad title returns `invalid_option` before the licence error. `readBytes` then `inspectAudio` run before `getPool`.
5. **`uploadTrack`** does the pre-check, the Drive upload, then a transaction. The transaction takes an advisory lock `simap.music:<org>`, re-checks the limit, inserts the row and writes the audit. If the transaction fails, it discards the Drive file when the insert never ran. If the insert ran, it logs an orphan and keeps the file, because the commit outcome is unknown.
6. **`music_tracks.uploaded_by` and `licence_confirmed_by` store the actor `sub`.** The queue item stores `memberId`. The member id is looked up from `members` by `sub`.
7. **The queue is in memory**, in `LoungeStore`, keyed by org and room, and guarded by a per-room task queue. The ticket needs "one request" to cover the Drive write, the DB insert and the queue append. A memory append after the commit cannot be rolled back by the DB.

## Recommendations
- **Order (AC refusals).** Do it in two phases.
  - **Phase 1: `preflightLounge`.**
    - Run it inside the room task in `lounge.ts`.
    - It is a read-only extraction of the shared add checks from `addToLounge`, minus the track lookup.
    - It returns `{member, roomId}` or a refusal.
    - It also runs the queue-limit check: `planAdd` on a dummy item, or a `canAdd(state, memberId)` helper in `src/lib/music/lounge`.
    - `addToLounge` calls the same `checkInChecks(c, scope, sub, access, tier, roomId, today)` helper, so nothing is copied.
  - **Phase 2.**
    - After the preflight comes the licence check. Split `validateUploadQuery` into a title/artist validator and a licence validator, or add an option to run the licence check first.
    - Then `readBytes` with the 15 MB cap, `inspectAudio`, MP3 only (MP4 gives `audio_invalid`), and `audio_too_long`.
    - Then `library_full` and `member_quota`.
  - **Where the route's preflight runs.**
    - Run the preflight before `readBytes`, so a refused member does not stream 15 MB.
    - Add a cheap `Content-Length` precheck, but do not rely on it.
- **Title validation timing.** Spec "title and artist rules": put title/artist validation after the licence check and before the audio checks, or document the chosen order. A 400 or 422 `invalid_option` may arrive before the licence error. Pick one order in the plan and test it.
- **New service function `uploadToLounge(db, drive, scope, sub, access, tier, roomId, track)`.**
  - It runs inside `deps.queue.run(keyOf(org, roomId))` for the whole operation, so the check-in checks, the queue limits and the append are serialised with other adds and removes in that room.
  - Drive upload sequence:
    1. Start with a cheap quota pre-check.
    2. Upload to Drive. The room task is held across the Drive upload, up to the 120 s timeout. Do this for correctness, but see the first risk below.
    3. Run one transaction. It takes the advisory lock, re-runs the checks (member row, active check-in in this room, room still a lounge), re-checks `library_full` and `member_quota`, inserts the track with `uploaded_by` and `licence_confirmed_by` set to the member's sub, and writes the audit row.
    4. After the commit, do the memory append with `planAdd` and a signal.
  - If the transaction throws or refuses before the insert, discard the Drive file. This is the same pattern as `uploadTrack`.
  - If the queue append refuses after the insert (a race on `queue_full` or `queue_limit`), the track is already committed. Re-checking inside the room task right before the append, with the task held across the whole operation, avoids this.
  - The ticket text "none writes to Drive or the DB" for `queue_full` and `queue_limit` is met by running the preflight inside the same room task. Nothing else can touch the queue in between.
- **Quota SQL.**
  - `member_quota`: `select coalesce(sum(size_bytes),0) from music_tracks where org_id=$1 and uploaded_by=$2 and deleted_at is null`. Hidden rows count.
  - Use `uploaded_by = sub`. Admin uploads under the same sub also count toward the member's own quota. Confirm this, or restrict the sum to member uploads.
  - Add the constants `MUSIC_LIMITS.memberBytes = 100 * 1024 * 1024` in `src/lib/music/types.ts`.
  - Extend `libraryBytesUsed` with a `deleted_at is null` filter, in SIM-183 if possible.
- **Idempotency.** Optional. A cheap option is an `Idempotency-Key` header kept in memory per org, member and room for about 5 minutes. It would return the first response on replay. If it is skipped, record it in the plan as a conscious choice, as the spec allows. A retry after a lost response creates a second track, bounded by `member_quota`, `queue_limit` and `already_queued` (a different track id, so not blocked).
- **Route.**
  - Add `src/app/api/rooms/[id]/music/queue/upload/route.ts` as a `POST`, with `withAuth({tier:"user"})`.
  - Every refusal is a domain 409 or 422 after the wrapper. Auth codes come only from the wrapper (R7).
  - Return 201 with `MusicStateDto` plus the new track, or 200 with the state. Use `Cache-Control: no-store`.
  - Reuse `readBytes` and `inspectAudio`. Add a `Content-Type` allowlist for MP3 only.
  - Add `uploadFileExt`: the file name is `music-<id>.mp3`.
- **Audit.** Reuse the `music.upload` action, with `meta.source = "lounge"`, `roomId`, `licenceConfirmed: true` and `sizeBytes`. The actor sub is stored in `writeAudit`. Do not write any queue audit row, and log no member-and-track pairs (spec "Queue storage"). The existing orphan log uses `trackId` only, which is fine.
- **Tests.** Cover each refusal code with an assertion that Drive and the DB were never called (mock `getDrive`, `getPool` and the store). Add a DB-failure test that checks `deleteFile` is called. Also test hidden-counts-deleted-not for the quota, and a super-admin 422 `not_allowed`. Add a DB test for the advisory-lock race: two concurrent member uploads at the quota edge.

## Risks
- **Holding the room task across a Drive upload (up to 120 s).** This blocks that room's music reads, plays and adds, so one slow upload stalls the lounge. The lock-order comment in `lounge.ts` says only the add itself may delay reads. Alternative: do the preflight in a task, release it, upload and insert, then re-enter the task for the append and handle a late `queue_full` or `queue_limit` by leaving the track in the library and returning 409. That conflicts with the AC "none writes", so it needs Ming's call. My recommendation is the alternative, with the track kept in the library, because it avoids stalling the lounge. Flag it for the plan.
- **Abuse.** Each member can use 100 MB and the org 1 GB, so about 10 members can fill the library and block Admin uploads (`library_full`). Consider logging only. A Drive quota or per-day rate limit is out of scope.
- **Lock order.** The advisory lock `simap.music:<org>` is taken in the transaction, while the room task is held outside. A hide holds the track row then the jukebox advisory lock. Document that the upload takes the room task, then the music advisory lock, then the member row for share, and that it never takes a jukebox lock.
- **Orphans.** A crash between Drive upload and commit leaves a Drive file. This is the same as the Admin path (`music_drive_orphan` log).
- **Body-size cap.** `readBytes` caps while streaming. Make sure the cap is 15 MB and that a client that lies about `Content-Length` is still capped.

## Open questions
1. Should the queue append failure after insert (race) leave the track in the library and return 409, or is the room task held across the whole request?
2. Does `member_quota` count the member's Admin-route uploads (same `uploaded_by` sub)? I assumed yes.
3. Idempotency key: yes or no? I suggest no for v1 and a note in the plan.
4. Response shape: `MusicStateDto` (like add) or `{ track, state }`? The UI ticket SIM-187 needs to know the new track's id and uploader.
5. Order of title/artist validation versus `licence_not_confirmed`: spec lists licence first. Should an invalid title still be a 400/422 `invalid_option` before the licence check?
6. SIM-182/183: confirm merged before this ticket starts, since `fileBytes` is 10 MB and there is no tombstone column in this tree.
