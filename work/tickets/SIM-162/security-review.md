# Security review — SIM-162

## Attempt 1

Security review of SIM-162, attempt 1. I made no edits. I had no Bash, so I could not run `git diff` or the check commands. I reviewed the changed files as they are on disk.

**Verdict: PASS from a security standpoint.** There are no blockers. There are two should-fix items; both are about connection and resource lifetime, not data exposure.

### Findings

#### 🟡 1. A client that disconnects during a retry wait still gets a new Drive request
- **Where:** `src/server/drive/client.ts:525-532`, with the waits at `:547` and `:564`.
- **Risk:** The loop only checks `signal?.aborted` before the first attempt (`:523`) and inside the fetch-rejected branch (`:546`).
  - If the client disconnects during a wait after a 429/5xx (`sleep(backoff…)`, up to 10 s) or after the 401 token refresh, the next attempt still runs.
  - It adds an `abort` listener to a signal that is already aborted (`:530`). That listener never fires, so `ctl` is never aborted.
  - The fetch then goes to Drive with a dead caller and can succeed. `openFile` hands back a stream that nothing will read.
  - Because `highWaterMark: 0`, `pull` never runs, so the idle timer never starts. The Drive socket stays open until Drive or undici closes it, or the stream is garbage-collected.
  - It also wastes Drive quota, which matters because the Drive account is shared by all orgs.
- **Fix:**
  - At the top of each loop pass (before `getToken()`): `if (signal?.aborted) throw new DriveError("drive_unavailable");`
  - After `doFetch` resolves and before `handedOff = true`: `if (signal?.aborted) { await res.body?.cancel().catch(() => {}); throw new DriveError("drive_unavailable"); }`
  - Add a test: abort the caller signal during the backoff `sleep`, then assert that `fetch` is called only once.

#### 🟡 2. A client that stops reading holds the Drive connection open with no time limit
- **Where:** `src/server/drive/client.ts:590-602`.
- **Risk:** The idle timer only runs while `pull` is waiting on Drive. A member who opens many audio GETs and then stops reading (TCP backpressure) causes no `pull` calls. Each such request keeps:
  - one Drive/undici socket,
  - the shared Drive account's connection budget,
  - one Node stream.

  There is no total-duration limit (plan assumption 3) and no limit on concurrent streams (assumption 2). One org's user can therefore wear down shared Drive capacity for every org (`drive_rate_limited` → 503 for everyone). This is a deliberate trade-off in the plan, but the "bounded by the idle timeout" reasoning in assumption 2 does not cover this case.
- **Fix:** Either (a) or both:
  - (a) Add a time limit between downstream reads. Arm a timer when `pull` resolves and clear it at the start of the next `pull`. On expiry, abort `ctl` and cancel the reader. A generous value such as 60 s is fine, since the client is a fetch-to-blob, not a media element.
  - (b) A small per-process cap on concurrent `openFile` streams, which return 503 `unavailable` when full.

  If Ming keeps the plan as is, record this as an accepted risk and add a follow-up.

#### 🟢 Checked and fine
- **R6, org scoping:** `getTrackAudio` → `trackById` (`src/server/music/tracks.ts:49-64`) uses `orgQuery` with `org_id = $1 and id = $2`.
  - The Drive file id comes only from that org-scoped row. The URL path carries the track UUID, never the Drive id.
  - `OrgDrive.openFile` is documented as not org-checked (`src/server/drive/drive.ts:9-10`), and its only caller does the scoped lookup first.
  - Admin status comes from `ctx.tier === "admin"` (wrapper, `org_roles`/D86), never from `members.tier` (route `:27`).
- **Hidden track and 304:** `src/server/music/library.ts:314` returns 404 before the ETag/`If-None-Match` check (`:316`). A non-Admin therefore gets neither a 304 nor the ETag of a hidden track, including with `If-None-Match: *`.
  - With `private, no-cache` plus `Vary: Authorization`, the browser must revalidate every time. A track hidden after a user cached it then returns 404.
- **R7:** The route only returns 404, 503 and the service's 404/502/503 (`src/app/api/music/tracks/[id]/audio/route.ts:23,25,31`).
  - `musicDriveFailure` turns Drive 401/403 into 502 `drive_error` or 503 `unavailable`.
  - `useDrive` (which throws when Drive is off) is inside the `try` at `library.ts:317-330`.
  - After the 200, a failure errors the stream; the status cannot change.
- **Headers:**
  - On 200: `Content-Type` comes from a fixed map keyed on `format`, and the DB check (`db/migrations/20261208170000_music.sql:37`) allows only mp3/mp4, so the value is never undefined. Also `nosniff`, `Content-Disposition: inline`, `CSP: sandbox`, `Cache-Control: private, no-cache`, `Vary: Authorization` (`IMAGE_VARY`), `Accept-Ranges: none`, and `Content-Length` equal to `size_bytes`, which the client enforces.
  - On 304: ETag, Cache-Control, Vary and nosniff, with no body.
  - The ETag is a quoted 64-character hex value; the DB check rules out header injection.
- **Bounded reads:**
  - `readSmall` reads at most 4 KiB, cancels the rest and never throws (`client.ts:97-114`). The header timer stays armed while it reads.
  - The stream errors with `drive_too_large` on overflow (`:610`) and `drive_bad_response` on a short body (`:603-607`).
  - Before any fetch, `content-length` must be all digits and equal `expectedBytes`, and `expectedBytes` must be a safe integer no larger than `DRIVE_LARGE_MAX_BYTES`.
  - `highWaterMark: 0` means nothing is read ahead. `cancel()` and the caller's abort both cancel the reader and abort `ctl`.
  - Every exit path removes the abort listener: `detach` in `fail`, on `done`, in `cancel`, and in the `finally` when the stream was not handed off.
- **Logging and URLs (R3):** `note` logs only `{event, op, code, status?, reason?}` (`client.ts:157-162`), and `reason` is limited to the `REASONS` set or `"other"`.
  - The URL, file id and token are never logged.
  - The `DriveError` message is just the code (`client.ts:27`), so an error Next logs from a failed stream leaks nothing.
  - The route has no logging.
  - The bearer goes only in a header. `redirect: "follow"` is the same as the existing `getFile`, and fetch drops `authorization` when a redirect goes to another origin.

#### 💭 Notes
- `src/app/api/music/tracks/[id]/audio/route.ts:6` imports `IMAGE_VARY` from `@/server/map-items/image`. This passes R1 (api → server), but it ties music headers to the map-items module. A shared constant in `src/server/http` would be cleaner. Cosmetic.

### Follow-ups (out of scope)
- No rate limit on audio GETs. A member can re-download large files repeatedly by skipping `If-None-Match` and spend the shared Drive egress and quota. Consider rate limiting per member or per org together with finding 2(b).
- Already in the plan: harden `createFile` so `maxBytes` accepts only finite positive values (SIM-154 security finding 3).
