## Attempt 1

## Security review: SIM-185 (lounge member MP3 upload), branch ticket/SIM-185

I found no blockers on the points you asked about. R6, R7, the body-size cap, the MP3-only check, the licence check, the member quota with its advisory-lock re-check, Drive orphan handling and the log content all hold up. There are two should-fix abuse items (memory per request and how long a slot is held) and a few notes.

This was read-only, using Read, Grep and Glob only. I did not run the checks or `git diff`, so the green checks in impl-log are the implementer's claim and I have not confirmed them.

### Verified OK (🟢)
- **R7, auth codes only from the wrapper:** `src/app/api/rooms/[id]/music/queue/upload/route.ts:28-74` uses `withAuth({ tier: "user" })`, and every refusal after it is 400, 404, 409, 422, 502 or 503. I grepped `src/server/music` for 401/403 and `forbidden`/`unauthenticated` and found none, so neither `readMusic` (route.ts:61-62) nor the library or lounge services can produce one. The super-admin gets 422 `not_allowed` (`src/server/music/lounge.ts:186-204`).
- **Refusals happen before any write:** the order is room id 404, query 400, preflight (reads only, `lounge.ts:308-332`), licence (route.ts:40), title/artist (route.ts:42), then the body (route.ts:44), audio checks, then the `library_full` and `member_quota` pre-checks (`library.ts:131-132`), and only after that the Drive upload (`library.ts:138`). The body is not read until the preflight, licence and field checks pass.
- **Body cap:** `src/server/request/read-bytes.ts:19-22` refuses a declared `Content-Length` over 15 MB without reading it, and lines 31-35 cap a streamed body as it arrives. `src/proxy.ts:22-26` excludes `/api/`, so Next's proxy body buffering/truncation does not apply. `MUSIC_LIMITS.fileBytes` is 15 MB (`src/lib/music/types.ts:20`).
- **MP3 only:** the content-type allowlist is `audio/mpeg`, `audio/mp3` and `application/octet-stream` (`src/lib/validate/music.ts:32-36`). The sniffed format must be mp3 (route.ts:49), so MP4 bytes under octet-stream are rejected. Drive gets the file as `music-<uuid>.mp3` with `audio/mpeg`. Playback is served with `nosniff` and `Content-Disposition: inline` (`src/app/api/music/tracks/[id]/audio/route.ts:14,41-43`).
- **Licence:** only `licence=confirmed` passes (`validate/music.ts:55-61`). `licence_confirmed_by` and `uploaded_by` are set to the sub with `now()`, and the upload is audited with `licenceConfirmed: true` (`library.ts:160-181`).
- **Member quota and R6:**
  - The sum filters `org_id = $1 and uploaded_by = $2 and source = 'lounge' and deleted_at is null` (`src/server/music/tracks.ts:50-58`).
  - `orgQuery` refuses any SQL without `org_id = $1` and binds the token's org (`src/server/http/org-scope.ts:21-24`).
  - The re-check runs under `pg_advisory_xact_lock('simap.music:'||org)` in the same transaction as the insert, with `library_full` first and then `member_quota` (`library.ts:153-156`).
  - Admin uploads never run the member sum (`library.ts:227`).
  - Reservations are keyed by org and room.
- **Drive orphans:**
  - A refusal inside the transaction discards the file (`library.ts:189-191`).
  - A throw before the insert discards it (`library.ts:185`).
  - A throw after the insert checks whether the row exists: absent means discard, present or unknown means keep the file and log (`library.ts:198-217`).
  - The logs carry `trackId` only. `lounge_upload_not_queued` carries no ids (`lounge.ts:379`), and the wrapper logs only event codes. I found no log line with a member and track pair, and no title or file id.
- **Reservation release:** the route's `finally` releases it (route.ts:69-71), and `appendUploadedTrack` releases it first thing (`lounge.ts:353`). Release is idempotent (`lounge-store.ts:42-48`). A failed preflight creates no reservation.

### Findings

1. 🟡 **Memory per member: one member can have up to 10 parallel 15 MB uploads.**
   - **Where:** `src/lib/music/lounge.ts:43-47` (`queueLimit` counts reservations against the per-member limit of 10); `src/server/music/lounge.ts:324-326`; `src/server/request/read-bytes.ts:26-45`.
   - **Risk:** each open reservation is one request buffering up to 15 MB. `readBytes` keeps the chunks and then copies them into a second array, so peak is about 30 MB per request before the Drive upload adds more. One User checked in to a lounge can run about 10 at once (about 300 MB). Five Users can hold all 50 room slots (up to about 1.5 GB). Before this ticket only Admins could reach this upload path; now every member can.
   - **Fix:** allow one open upload reservation per member. In `reserveLoungeUpload`, refuse with 409 `queue_limit` when `lounge.reserved(org, roomId).includes(ck.member.id)` (or add a dedicated code if Ming wants one). Add a test to `lounge.unit.test.ts`. Optionally add a process-wide cap on concurrent member uploads.

2. 🟡 **A slow body holds a queue slot with no read timeout.**
   - **Where:** `src/server/request/read-bytes.ts:28-37`; reservation taken at route.ts:36, before the body read at route.ts:44.
   - **Risk:** a client that trickles the body keeps its reservation until Node's default `requestTimeout` (300 s, and the repo does not set it anywhere). While it is held, the slot counts toward `queue_full` for everyone's adds. A few members can block the lounge queue for about 5 minutes per attempt, and repeat it. This is the slot-hold side of finding 1.
   - **Fix:** give the body read an overall deadline and an idle timeout, like `AUDIO_HEADER_TIMEOUT_MS`/`AUDIO_IDLE_TIMEOUT_MS` (`library.ts:44-45`), for example an optional `{ idleMs, totalMs }` on `readBytes` that cancels the reader and returns `read`, which maps to `audio_invalid`. Finding 1's one-reservation rule also limits the damage.

3. 🟡 (follow-up, outside the plan's scope) **No upload rate limit, and a member can delete their own upload to free quota.**
   - **Where:** `src/server/music/lounge-upload.db.test.ts:241-251` shows that a member deleting their own track frees quota.
   - **Risk:** a member can upload 15 MB, delete it and repeat without limit. That means unlimited Drive writes and deletes, and unlimited audit rows on the org's Drive and DB. The plan's Assumptions say "the quota and the 1 GB limit bound it", but that is not true once a member can delete their own uploads.
   - **Fix:** add a per-member upload rate limit (for example N uploads per hour per org and member) in a follow-up ticket, and record it with Ming. Spec §10 territory, as the plan says.

4. 💭 **MP3 inspection is lenient, so members can store arbitrary bytes and bypass the duration limit.** This predates SIM-154, but members can now exploit it.
   - **Where:** `src/lib/music/audio.ts:83-110`.
   - **Risk:** inspection needs only 3 contiguous valid frames after an optional ID3 tag. Bytes after the frame scan stops, and the ID3 body, are never checked.
     - A member can put up to 15 MB of non-audio data on the org Drive.
     - A member can bypass `audio_too_long`: 3 frames, one junk byte, then up to about 60 minutes of 32 kbps audio. Decoders resync after the junk and play the long part, but the check sees about 80 ms.
     - Playback is served with `nosniff`, so this is not an XSS risk.
   - **Fix:** require the frame scan to cover most of the payload (for example `pos >= b.length - 128` after an optional ID3v1 tag, or at least 90% of the bytes after the ID3 tag), otherwise `audio_invalid`. Do this as a follow-up on the shared inspector, with tests.

5. 💭 **A 404 or 500 can come after the track is already stored, and a retry can make a duplicate.**
   - **Where:** route.ts:59-62 (`readMusic` can return 404 when the room became invisible after the commit); `src/server/music/lounge-upload.ts:32-41` (if `appendUploadedTrack` throws, the client gets a 500 with the track committed).
   - **Risk:** this is not an R7 breach, because no 401/403 is involved and `apiFetch` does not re-send. But the client sees a failure for a track that exists, and a manual retry creates a second track. Quota and `queue_limit` bound the damage. No idempotency key was a deliberate choice (Q5).
   - **Fix:** if `readMusic` refuses, answer 201 with `state: null`. Wrap the append in try/catch and log `{ event: "lounge_upload_not_queued" }` with no ids. The track is already stored at that point.

6. 💭 **The `member_quota` check comes only after the body is read.**
   - **Where:** route.ts:44 is before `library.ts:131`.
   - **Risk:** a member already at 100 MB still sends 15 MB before getting 409. This follows the spec's order (audio checks, then `library_full`, then `member_quota`), so it is not a defect.
   - **Fix:** optionally, before reading the body, refuse when `memberBytesUsed >= memberBytes` (already full). That needs Ming to agree, since it changes the spec's order.

### Follow-ups (out of scope)
- A per-member upload rate limit (finding 3).
- A stricter MP3 inspection in `src/lib/music/audio.ts` (finding 4).
- A body-read timeout in `readBytes` for every raw-upload route (finding 2). It affects the Admin, image and CSV routes too.
- Already in impl-log: `application/octet-stream` is accepted. That is acceptable, because the byte sniffing is what decides.
