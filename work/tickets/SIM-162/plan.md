Status: READY

# Plan — SIM-162: Music audio GET: streaming Drive path with ETag

Gate: **none**. No file in this plan matches a High path in `.claude/loop.config.md` (checked: `src/server/http/**`
and `src/server/drive/config.ts` (`**/config.*`) are only imported, never edited). Branch `ticket/SIM-162` from
`origin/main`; nothing here depends on SIM-155 (PR #365) files.

## Scope summary
- `docs/spec-v1.md:1719-1722` PRE-13 *Storage and serving*: "(as device type and map item images, D61, SIM-036.5):
  Google Drive, server-chosen file name, org-scoped, served behind the bearer with ETag and `private, no-cache`;
  another org's track is 404 (SYS-01). The client fetches the file with the bearer and plays it from a local object
  URL: never a token in a URL, never a public Drive link."
- SIM-154 `plan.md` `## Split proposal`, slice 2: "`openFile(id, { expectedBytes })` [...] retries only before the
  first byte; `accept-encoding: identity`; upstream `content-length` must equal `size_bytes`; a counting
  `TransformStream` errors on overflow or short body; idle timeout per chunk; cancel propagates", "`getTrackAudio`:
  `trackById`, hidden → 404 for non-Admins, `etagMatches` → 304 with no Drive call", route headers `ETag: "<hex>"`,
  `Cache-Control: private, no-cache`, `Vary: Authorization`, `X-Content-Type-Options: nosniff`,
  `Content-Disposition: inline`, `Content-Security-Policy: sandbox`, `Content-Type` from format, `Content-Length` =
  `size_bytes`.
- SIM-154 `plan.md` assumption 3: "Hidden audio (OQ3): decided in slice 2; proposed default there: Admin can fetch
  (preview), others get 404." (Ticket scope line 3 adopts it.)
- SIM-154 `security-review.md` finding 2: "SIM-162 must keep `X-Content-Type-Options: nosniff`,
  `Content-Security-Policy: sandbox`, `Content-Disposition: inline` and a server-set `Content-Type`."
- CLAUDE.md R6 (query scoped by token `org`; roles from `org_roles` only, never `members.tier`), R7 (401/403 only from
  the wrapper), R3 (no URL, token or file id in logs).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Audio GET returns the file with an ETag for the token's org only; another org's track is 404; no token or file id in a URL or log. | `library.test.ts › getTrackAudio: unknown id or another org's id → 404 not_found, no openFile call`; `› getTrackAudio: shown track → stream with etag "\"<hex>\"", openFile called with driveFileId and expectedBytes = sizeBytes`; `music-routes.test.ts › audio GET 200: body bytes, headers`; `client.test.ts › openFile: log entries hold only event/op/code/status/reason` (no URL, no id, no token in any `log` call); route path is `/api/music/tracks/<track uuid>/audio` (track id, not the Drive id). `grep -n "driveFileId\|console" src/app/api/music/tracks/\[id\]/audio/route.ts` is empty. |
| 2 | `If-None-Match` with the current ETag returns 304 without any Drive call. | `library.test.ts › getTrackAudio: If-None-Match equal (also W/ and list form) → not_modified, drive getter never called`; `music-routes.test.ts › audio GET 304 carries ETag, Cache-Control, Vary, nosniff and no body` |
| 3 | Streams from Drive without buffering the whole file; a client disconnect cancels the upstream request. | `client.test.ts › openFile: upstream chunks are pulled only on downstream reads (no read-ahead)`; `› openFile: cancel on the returned stream cancels the upstream body and aborts the fetch signal`; `› openFile: aborting the caller signal mid-stream aborts the upstream fetch`; `music-routes.test.ts › audio GET passes req.signal to the service`. Manual check in `pnpm dev` (impl-log): start a fetch, abort it, see the upstream abort (log line `{event:"drive",op:"stream",code:"drive_unavailable"}` or a debug counter). |
| 4 | Hidden track is 404 for Manager or User, 200 for Admin. | `library.test.ts › getTrackAudio: hidden track → 404 for isAdmin false (also with a matching If-None-Match, no 304), stream for isAdmin true`; `music-routes.test.ts › audio GET passes isAdmin = (ctx.tier === "admin") for admin, manager and user` |
| 5 | Drive failures map to 502/503, never 401/403 (R7); image path tests unchanged and green. | `library.test.ts › getTrackAudio: drive off → 503 unavailable; drive_unavailable/rate_limited → 503; drive_not_found/forbidden/auth/bad_response → 502 drive_error`; `client.test.ts › openFile: 403 → drive_forbidden, 401 refreshed once then drive_auth` (codes, never thrown as HTTP 401/403); `grep -n "apiError(40[13]" src/app/api/music src/server/music` empty; `git diff origin/main -- src/server/drive/client.test.ts` shows only additions (no existing test edited); `src/app/api/routes-guarded.test.ts` (existing, unchanged) covers the new route; `pnpm test` green. |

## Ming verification after merge
- In a deployed environment with a real Drive: play/fetch a ~10 MB track as Admin and as User through the proxy, check
  the response streams (time to first byte well under full download) and that the proxy does not buffer or strip
  `Content-Length`. Not reproducible locally without Ming's Drive credentials if the dev env has none.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/drive/client.ts` | (a) Extract the status → outcome mapping from `request()` (lines 291-320) into a pure local `classify(status, reason, retry)` used by `request()` with identical behaviour. (b) Add a bounded `readSmall(res, 4096)` helper for error bodies. (c) New method `openFile(id, { expectedBytes, signal?, headerTimeoutMs?, idleTimeoutMs? })` returning `{ body: ReadableStream<Uint8Array> }`. `getFile`, `readCapped`, `once`, `createFile` unchanged. | Streaming Drive path (ticket scope 1) | No |
| `src/server/drive/client.test.ts` | Add an `openFile` describe block only; existing tests untouched. | R5; AC 3, 5 | No |
| `src/server/drive/drive.ts` | `OrgDrive.openFile`, `createOrgDrive` `Pick` adds `"openFile"`, pass-through; extend the doc comment ("`getFile`, `openFile` and `deleteFile` are NOT org-checked"). | OrgDrive is the only server-side Drive surface | No |
| `src/server/drive/drive.test.ts` | Add: `openFile` passes id and options through unchanged. | R5 | No |
| `src/server/music/library.ts` | New `getTrackAudio(db, drive, scope, id, { isAdmin, ifNoneMatch, signal })` and `AUDIO_IDLE_TIMEOUT_MS` / `AUDIO_HEADER_TIMEOUT_MS` constants. | Org-scoped lookup, hidden rule, 304, Drive error mapping (scope 2, 3) | No |
| `src/server/music/library.test.ts` | Add `getTrackAudio` tests. | R5; AC 1, 2, 4, 5 | No |
| `src/app/api/music/tracks/[id]/audio/route.ts` (new) | `GET` only, `withAuth` tier `user`, headers. | API (scope 2) | No |
| `src/app/api/music/music-routes.test.ts` | Add `getTrackAudio` to the mocked `svc`; add audio route tests. | R5; AC 1-4 | No |

Not touched: `src/server/drive/image-flow.ts` (only `etagMatches`, `mapDriveFailure` imported), `src/lib/api/error.ts`
(`not_found`, `drive_error`, `unavailable` exist), `src/server/music/tracks.ts` (`trackById` reused as is), any
migration (`music_tracks_etag_check` already enforces `^[0-9a-f]{64}$`, `db/migrations/20261208170000_music.sql:41`,
so the quoted ETag cannot contain a quote).

Estimated diff: about 230 product lines (client ~140, drive ~10, library ~35, route ~45) and ~300 test lines.

## Data model / migration
None.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/music/tracks/[id]/audio` | Bearer; optional `If-None-Match`. `Range` is ignored. | 200 audio body (streamed). Headers: `Content-Type` `audio/mpeg` (mp3) or `audio/mp4` (mp4) from the stored `format`; `Content-Length` = `size_bytes`; `ETag: "<sha256 hex>"`; `Cache-Control: private, no-cache`; `Vary: Authorization`; `X-Content-Type-Options: nosniff`; `Content-Disposition: inline`; `Content-Security-Policy: sandbox`; `Accept-Ranges: none`. 304 (no body) with `ETag`, `Cache-Control`, `Vary`, `X-Content-Type-Options`. | 404 `not_found` (non-UUID, unknown, other org, hidden for non-Admin); 503 `unavailable` (no DB pool, Drive off/misconfigured, Drive 429/5xx/timeouts/network); 502 `drive_error` (other Drive failures). 401/403 only from the wrapper. | wrapper tier `user`; Admin (from `ctx.tier`, i.e. `org_roles` / D86) additionally sees hidden tracks |

Order of checks: wrapper → `isCanonicalUuid(id)` else 404 → `getPool()` else 503 → `trackById` (org-scoped) → missing
or (`hidden` and not Admin) → 404 → `etagMatches(If-None-Match, "\"<hex>\"")` → 304 (no Drive call) → `openFile`
(errors → 502/503 JSON, before any body byte) → 200 stream. A Drive failure after the first byte errors the stream; the
client sees a truncated body (detectable via `Content-Length`); status cannot change at that point.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/server/drive/client.test.ts › openFile: GET <apiBase>/files/<id>?alt=media with bearer, accept-encoding identity, redirect follow, cache no-store` | request shape |
| `› openFile: upstream chunks are pulled only on downstream reads (no read-ahead)` — fake `fetch` returns `new Response(ReadableStream)` with a counting `pull`; after open and before the first read the counter is ≤ 1; after N reads ≤ N + 1 | AC 3 no buffering |
| `› openFile: streams the exact bytes when the total equals expectedBytes` | happy path |
| `› openFile: cancel on the returned stream cancels the upstream body and aborts the fetch signal` | AC 3 cancel |
| `› openFile: aborting the caller signal mid-stream aborts the upstream fetch and errors the stream` | AC 3 disconnect |
| `› openFile: caller signal already aborted → rejects drive_unavailable with no fetch` | cancel before open |
| `› openFile: more bytes than expectedBytes → stream errors drive_too_large and upstream is cancelled` | cap |
| `› openFile: upstream ends short → stream errors drive_bad_response` | truncation |
| `› openFile: missing or different content-length → drive_bad_response, body cancelled, no retry` | length check |
| `› openFile: null body → drive_bad_response` | robustness |
| `› openFile: idle timeout (vi.useFakeTimers, stalled pull) aborts upstream and errors drive_unavailable` | idle timeout |
| `› openFile: header timeout aborts the attempt and retries; after 3 attempts drive_unavailable` | header timeout |
| `› openFile: 503 then 200 → retried once and streams; 429 ×3 → drive_rate_limited` | retry before first byte |
| `› openFile: no retry after headers: a mid-stream upstream error errors the stream and fetch is called once` | no retry after first byte |
| `› openFile: 401 refreshes the token and retries once; second 401 → drive_auth` | auth refresh |
| `› openFile: 404 → drive_not_found; 403 with rateLimitExceeded → drive_rate_limited; 403 other → drive_forbidden` | shared classify |
| `› openFile: an error body larger than 4 KiB is not read past the bound (body cancelled)` | bounded error read |
| `› openFile: invalid id → drive_invalid_id; expectedBytes not a positive safe integer → drive_bad_response; above DRIVE_LARGE_MAX_BYTES → drive_too_large; no fetch in each case` | input guards |
| `› openFile: log entries hold only event/op/code/status/reason (no URL, id or token)` | R3, AC 1 |
| `src/server/drive/drive.test.ts › openFile passes the id and options to the client unchanged` | OrgDrive |
| `src/server/music/library.test.ts › getTrackAudio: unknown id or another org's id → 404 not_found, drive getter never called` | AC 1, R6 |
| `› getTrackAudio: shown track → {kind:"stream", body, etag:"\"<hex>\"", format, sizeBytes}; openFile(driveFileId, {expectedBytes: sizeBytes, signal, headerTimeoutMs: 15000, idleTimeoutMs: 15000})` | AC 1 |
| `› getTrackAudio: If-None-Match equal (plain, W/ prefix, comma list, *) → not_modified, drive getter never called` | AC 2 |
| `› getTrackAudio: If-None-Match different → stream` | AC 2 |
| `› getTrackAudio: hidden track → 404 for isAdmin false, even with a matching If-None-Match; stream for isAdmin true` | AC 4 |
| `› getTrackAudio: drive off (getter null / DriveConfigError) → 503 unavailable; drive_unavailable, drive_rate_limited → 503; drive_not_found, drive_forbidden, drive_auth, drive_bad_response → 502 drive_error` | AC 5, R7 |
| `src/app/api/music/music-routes.test.ts › audio GET non-UUID id → 404 before getPool and the service` | order |
| `› audio GET getPool null → 503 unavailable` | order |
| `› audio GET passes scope, id, isAdmin (true only for tier admin; manager and user false), If-None-Match and req.signal` | AC 3, 4, R6 |
| `› audio GET 200: streamed body bytes; Content-Type audio/mpeg for mp3 and audio/mp4 for mp4; Content-Length = sizeBytes; ETag; Cache-Control private, no-cache; Vary Authorization; nosniff; Content-Disposition inline; CSP sandbox; Accept-Ranges none` | AC 1, security finding 2 |
| `› audio GET 304 carries ETag, Cache-Control, Vary, nosniff and no body` | AC 2 |
| `› audio GET service refusals pass through (404, 502, 503) as JSON errors` | AC 5 |

Existing tests that must pass unchanged: all of `client.test.ts` (image `getFile`, `createFile`, `request` retry
behaviour, which also proves the `classify` extraction kept behaviour), `image-flow.test.ts`, `drive.test.ts`,
`routes-guarded.test.ts`.

## Approach
1. **`client.ts` refactor (behaviour-neutral).** Move the post-`401` branch of `request()` into
   `classify(status, reason, retry): { retry: true; code } | { retry: false; code }` (rate = 429 or 403 with a
   `RATE_REASONS` reason; server = ≥ 500; retry when rate, or server and `retry`; else 404 → not_found, 403 →
   forbidden, server → unavailable, else bad_response). `request()` keeps its 401 refresh-once branch and its `note`
   calls in the same order. Run the existing client tests before going further.
2. **`readSmall(res, max = 4096)`**: reads at most `max` bytes of an error body as text, cancels the rest, never throws
   (returns `""` on error). Used only by `openFile` to compute `reasonOf`.
3. **`openFile`** (in the returned object, after `getFile`), `op = "open"` for the opening phase, `"stream"` after:
   - Guards before any fetch: `fileUrl(id)` (throws `drive_invalid_id`); `Number.isSafeInteger(expectedBytes) &&
     expectedBytes > 0` else `drive_bad_response`; `> DRIVE_LARGE_MAX_BYTES` → `drive_too_large`; `signal?.aborted` →
     `drive_unavailable`.
   - Attempt loop (max `MAX_ATTEMPTS`, `authRetried` like `request`): `getToken()`; a fresh `AbortController` per
     attempt linked to the caller `signal` (one `abort` listener, removed when the attempt fails or the stream
     settles); header timer `headerTimeoutMs ?? t.media`, cleared as soon as `doFetch` resolves. Do **not** use
     `once()` (its timer spans the body). Fetch init: `GET`, headers `{ authorization, "accept-encoding": "identity" }`,
     `cache: "no-store"`, `redirect: "follow"`, `signal`.
   - Fetch rejects (network or header timeout): `note("open", undefined, "drive_unavailable")`; if the caller signal is
     aborted or last attempt → throw `drive_unavailable`; else back off like `request` and retry.
   - Non-ok: `reason = reasonOf(await readSmall(res))`; 401 → refresh once as in `request`; else `classify(status,
     reason, true)`; retry with `backoff(res, attempt)` or throw `DriveError(code, status)`; `note` each.
   - Ok: `content-length` must match `^\d+$` and equal `expectedBytes`, and `res.body` must be non-null, else cancel
     body, `note("open", 200, "drive_bad_response")`, throw (no retry).
   - Return `{ body: new ReadableStream<Uint8Array>({ pull, cancel }, { highWaterMark: 0 }) }` over
     `res.body.getReader()`: `pull` arms the idle timer (`idleTimeoutMs ?? t.media`, expiry → `ctl.abort()`), awaits
     one `reader.read()`, clears the timer; on `done` closes if `total === expectedBytes`, else errors
     `drive_bad_response`; on a chunk adds to `total`, errors `drive_too_large` and aborts upstream if `total >
     expectedBytes`, else enqueues; a rejected read errors `drive_unavailable` (idle timeout, caller abort, network).
     Every error path calls `note("stream", undefined, code)`, aborts `ctl`, clears timers and removes the signal
     listener. `cancel(reason)` clears timers, aborts `ctl` and `await reader.cancel(reason).catch(() => {})`.
     `highWaterMark: 0` guarantees nothing is read ahead of the consumer. Never retried after headers.
4. **`drive.ts`**: add `openFile(id, opts): Promise<{ body: ReadableStream<Uint8Array> }>` to `OrgDrive`, `"openFile"`
   to the `Pick`, `openFile: (id, opts) => client.openFile(id, opts)`.
5. **`library.ts` `getTrackAudio`** returning `LibraryResult<{ kind: "not_modified"; etag } | { kind: "stream"; body;
   etag; format; sizeBytes }>`: `trackById(db, scope, id)` → null or (`hidden && !isAdmin`) → `NOT_FOUND`; `etag =
   \`"${t.etag}"\``; `etagMatches(ifNoneMatch, etag)` → not_modified (the hidden check precedes it, so a non-Admin never
   learns a hidden track's ETag); else `try { useDrive(drive).openFile(t.driveFileId, { expectedBytes: t.sizeBytes,
   signal, headerTimeoutMs: AUDIO_HEADER_TIMEOUT_MS, idleTimeoutMs: AUDIO_IDLE_TIMEOUT_MS }) } catch (err) { return
   musicDriveFailure(err, "audio") }`. No audit row (consult risk 5). `etagMatches` imported from
   `@/server/drive/image-flow`.
6. **Route** `src/app/api/music/tracks/[id]/audio/route.ts`: `dynamic = "force-dynamic"`; `GET = withAuth<{ id }>(…,
   { tier: "user" })`; order as in `## API contract`; `isAdmin: ctx.tier === "admin"` (same as the list route,
   `src/app/api/music/tracks/route.ts:20`); `AUDIO_HEADERS = { "Cache-Control": "private, no-cache",
   "X-Content-Type-Options": "nosniff", Vary: "Authorization" }`; 304 → `new Response(null, { status: 304, headers:
   { ...AUDIO_HEADERS, ETag } })`; 200 → `new Response(r.value.body, …)` with the full header set; `Content-Type`
   from a local `{ mp3: "audio/mpeg", mp4: "audio/mp4" }` map, never from Drive. No logging in the route.
7. Run Checks (`pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`), then the manual
   `pnpm dev` check: as Admin and as User fetch a track (`curl -H "Authorization: Bearer …"` with the dev token, token
   never in the URL), repeat with `If-None-Match` → 304, abort a fetch mid-body and confirm the upstream abort. Record
   in impl-log. If the dev env has no Drive config, record that and leave it to Ming verification.

Rules: R1 (route → server/lib only; server files keep `import "server-only"`; `pnpm check:layers`), R3 (logs only
`{event, op, code, status, reason}`), R6 (`trackById` uses `orgQuery` with the token's org; Admin from `ctx.tier`,
which the wrapper derives from `org_roles` / D86, never `members.tier`), R7 (route returns only 404/502/503 domain
codes; 401/403 only from `withAuth`; Drive 401/403 become 502/503), R4 (no changes outside the table), R5.

## Specialist input used
`consult-api-platform-engineer.md`:
- Adopted: rec 1 (`openFile` with its own fetch, not `once`; retry only before headers; 401 refresh-once; shared status
  mapping helper; length equality; idle timer; byte counter; signal link; log fields), rec 2 (`OrgDrive.openFile`),
  rec 3 (route order, hidden check before 304, `musicDriveFailure`, full header set, `Accept-Ranges: none`), rec 4
  (test list), risk 5 (no audit per GET).
- Adapted: rec 1 "cancel the body without reading it ... skip `reasonOf` unless you read a bounded amount" → read at
  most 4 KiB (`readSmall`) so a 403 `rateLimitExceeded` still maps to `drive_rate_limited` as in `request()`.
- Adapted: `openFile` returns `{ body }` only, not `contentType`: the route must take `Content-Type` from the stored
  format (security finding 2), so Drive's value has no use.
- Adapted: the hidden/304 logic sits in `library.ts` (`getTrackAudio`, as the SIM-154 split proposal says) instead of
  the route, so it is unit-tested with the real `trackById` mapping; the route only formats headers.
- Rejected here: NaN `maxBytes` hardening in `createFile` (consult risk 4, security finding 3): outside this ticket's
  scope (R4); proposed as a follow-up.

## Assumptions
1. **Admin check (consult OQ1):** `ctx.tier === "admin"`, exactly as `GET /api/music/tracks` does for
   `includeHidden`. `ctx.tier` comes from `withAuth` (`src/server/http/with-auth.ts:81-88`, `org_roles` or the D86
   grant), not from `members.tier`, so R6 holds.
2. **Concurrent streams (consult OQ2):** no per-process cap. Each stream holds one chunk at a time
   (`highWaterMark: 0`), so memory is small; a stuck upstream is bounded by the idle timeout. Easy to add later.
3. **Timeouts (consult OQ3):** header 15 s and idle 15 s (`AUDIO_HEADER_TIMEOUT_MS`, `AUDIO_IDLE_TIMEOUT_MS` in
   `library.ts`), matching the existing `media` timeout. No total-duration timeout (a slow but live 10 MB download is
   allowed).
4. **Hidden audio:** Admin gets 200 (preview), Manager and User 404, per SIM-154 assumption 3 and ticket scope.
5. **Mid-stream failure** after the 200 headers errors the body stream; Next aborts the response and the client sees
   fewer bytes than `Content-Length`. Intended (ticket technical notes).
6. **Range** requests get a full 200 with `Accept-Ranges: none` (OQ-152 out of scope). SIM-158 fetches via `apiFetch`
   and plays from a blob URL (spec PRE-13), so no Range support is needed.
7. **Next compression:** `audio/*` is not compressed by Next's default `compress`, so `Content-Length` survives; the
   manual check confirms the header in `pnpm dev`. If it does not, record it in impl-log (no `next.config.*` change in
   this ticket; that is a High path).
8. **Hotspots:** `src/server/drive/client.ts`, `client.test.ts` and `src/app/api/music/music-routes.test.ts` were
   last changed by SIM-154 (merged). SIM-155 (PR #365, UI page) is not expected to touch these files; SIM-157 will
   later edit `library.ts`/`music-routes.test.ts`, so expect a rebase if it starts before this merges.
9. **Follow-up** (for the orchestrator to file): harden `createFile`'s `maxBytes` to accept only finite positive
   values (SIM-154 security finding 3).

## Blocking questions
None.

## Split proposal
None. About 230 product lines plus ~300 test lines; the product code is one cohesive path (client → OrgDrive →
service → route) that the reviewer can only verify end to end, and the ticket is sized M. No split.
