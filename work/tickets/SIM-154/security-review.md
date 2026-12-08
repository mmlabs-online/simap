# Security review — SIM-154

## Attempt 1

Slice 1, read-only. Verdict: no blockers (🔴: none). One 🟡, which follows the spec rather than being a code defect; the rest are 🟢 notes. Checks not run by this reviewer (relied on impl-log.md).

### Findings

🟡 1. **The 10-minute limit can be bypassed for MP4 by faking the duration** (`src/lib/music/audio.ts:155-189`, `mp4DurationMs` / `mvhdMs`).
- Risk: MP4 duration comes only from `moov/mvhd`, a value the uploader controls. An Admin (or a stolen Admin token) can upload a 10 MB low-bitrate AAC (HE-AAC ~24 kbps, ~55 min) with `mvhd.duration` = 60 s; it passes `audio_too_long` and a wrong `durationMs` is stored. SIM-157/160 compute "what is playing" from `durationMs`, so jukebox timing would be wrong too. MP3 is not affected (frame scan, Xing/VBRI ignored).
- Spec status: PRE-13 says "MP4: the `mvhd` box", so the code matches the spec (hence 🟡).
- Fix: in `trakIsAac`, also read `mdia/mdhd` (v0/v1 timescale and duration) and sum `stbl/stts` (sample_count × sample_delta, bounded by the box end); use the largest of mvhd, mdhd and stts; `audio_invalid` if mdhd is missing or its timescale is 0. Test "mvhd says 60 s, stts says 11 min → audio_too_long". Or keep the spec and make this a follow-up with a spec note.

🟢 2. **Stored bytes can be a polyglot** (`audio.ts:96-105`, MP4 top-level walk): an MP3 is accepted after 3 valid frames and the rest is ignored; an MP4 can carry anything in `free`/`mdat`/unknown boxes. Nothing needed here; SIM-162 must keep `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox`, `Content-Disposition: inline` and a server-set `Content-Type`.

🟢 3. **A NaN cap would switch off the size check** (`src/server/drive/client.ts:355`): `Math.min(f.maxBytes ?? DRIVE_MAX_BYTES, DRIVE_LARGE_MAX_BYTES)` is `NaN` for a NaN `maxBytes`. No caller can trigger it today. Hardening: accept only finite positive values, else `DRIVE_MAX_BYTES`.

🟢 4. **Memory per upload** (`route.ts:33` → `library.ts:103-112` → `client.ts:368-375`): about 3 × 10 MB per upload, no in-process concurrency cap. Acceptable (Admin-only; the plan rejected a gate).

🟢 5. **Title and artist travel in the query string** (`route.ts:31`): access logs may record titles. Not secrets; wardrobe does the same. Ming can check the access-log format during the proxy-limit check.

🟢 6. **`uploadedBy` (Identity sub UUID) is in the DTO sent to every member** (`src/server/music/tracks.ts:67-79`): agreed DTO from SIM-153, no email or name. Confirm it is intended.

🟢 7. **Existing behaviour** (`src/server/http/with-auth.ts:101-112`): a super-admin's refused POST/PATCH/PUT still leaves an access-audit row (D86 design). Out of scope.

### Checked and found correct
- **R6:** every query goes through `orgQuery` (`org_id = $1`): list, bytes-used sum, insert, `lockRow`, update, playlist-entry delete, renumbering, `lockTrackForPlaylistAdd`; the advisory-lock key comes from `scope.orgId`; tier from `ctx.tier`, never `members.tier`.
- **R7:** handlers never return 401/403; the Admin check is 422 `not_allowed` before the body, `getPool` and the service; UUID → 404 first in `[id]` routes; Drive failures map to 502 `drive_error` / 503 `unavailable` (`library.ts:39-44`).
- **Size caps before DB or Drive:** `readBytes` refuses a declared length over 10 MiB unread and caps per chunk otherwise; content-type allowlist; JSON bodies capped at 16 KiB; the 1 GB pre-check runs before Drive.
- **Untrusted binary parsing:** never throws (try/catch), no recursion, depth ≤ 8, ≤ 10 000 boxes, `largesize` bounds-checked with BigInt, bad sizes handled, ID3 size past the end refused, MP3 loop linear (≥ 48 bytes per frame), mvhd v0/v1 offsets correct, durations above `MAX_SAFE_INTEGER` refused, the 600 000 ms check runs before the `::int` cast.
- **1 GB race:** `pg_advisory_xact_lock` in the insert transaction with a re-read under READ COMMITTED; the Drive file is deleted when the re-check or insert fails; a failure after the insert logs an orphan by trackId only; no transaction held across the Drive upload.
- **Renumbering:** one-to-one join on the PK; the deferrable position key makes the single UPDATE valid.
- **Responses:** only `toTrackDto` / `MusicLibraryDto`; no Drive id, etag or licence fields.
- **Logs:** event, operation, error code and trackId only; server-chosen Drive names and MIME.
- **Secrets:** no new env variables; `src/lib/music/audio.ts` is pure.

### Follow-ups (out of scope)
- If Ming keeps the mvhd-only rule, add a spec note or ticket to cross-check MP4 durations (finding 1).
- SIM-162: the serving headers in finding 2 and `Content-Length` = `size_bytes`.
- Optional hardening of the `createFile` cap (finding 3).
