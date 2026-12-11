# Consult — api-platform-engineer — SIM-162

**Confirms and updates the SIM-154 recommendations against the current code.**

## Findings (current code)
- SIM-154 shipped `createFile` with `maxBytes` and `timeoutMs`. `maxBytes` is clamped by `DRIVE_LARGE_MAX_BYTES` (10 MB) in `src/server/drive/client.ts:355`. The upload timeout is 120 s (`library.ts:34`). `uploadOrgFile` passes both options through.
- `getFile` stays buffered: `request(..., media:true)` → `once` → `readCapped` at 256 KB. `once()` covers headers and body with one timer and clears it in `finally`. That is the wrong shape for streaming, so `openFile` needs its own fetch and must not reuse `once`.
- `trackById` (`src/server/music/tracks.ts:49`) is org-scoped and returns `driveFileId`, `etag` (sha256 hex), `format`, `sizeBytes` and `hidden`. The stored format is `mp3` or `mp4`. Upload sets the Drive mimeType to `audio/mpeg` or `audio/mp4`.
- The image GET route (`src/app/api/device-types/[id]/image/route.ts`) uses `IMAGE_HEADERS`. It also sets `Content-Disposition: inline`, `Content-Security-Policy: sandbox` and `Content-Length`. `etagMatches` is in `src/server/drive/image-flow.ts:54`. It ignores a `W/` prefix, which is acceptable here.
- `musicDriveFailure(err, op)` in `library.ts` already maps Drive failures to 502/503 and never to 401/403. Reuse it.
- The ETag is quoted, so use `"${etag}"`. Check that the stored hex has no quotes.

## Recommendations
1. **`openFile` on the client (new method, `getFile` and the image path unchanged).**
   - Signature: `openFile(id, {expectedBytes, signal?, headerTimeoutMs?, idleTimeoutMs?})` returning `{ body: ReadableStream<Uint8Array>, contentType }`.
   - Reuse `getToken`, `fileUrl` and the `accept-encoding: identity` header. Use `redirect: "follow"` and `cache: "no-store"`.
   - Open: loop with an `AbortController` per attempt and a header timer. Clear the timer once headers arrive. Retry only 429 and 5xx, and network errors before headers. Follow the existing 401 refresh-once logic, and share the status-to-code mapping with `request` through a small extracted helper.
   - On a non-ok status, cancel the body without reading it. Do not call `res.text()`, because a Drive error body is small but the read still needs a bound. Skip `reasonOf` unless you read a bounded amount.
   - Require `content-length` to be present and equal to `expectedBytes`, else `drive_bad_response`. Require `res.body` to be non-null.
   - Wrap the body in a `ReadableStream` with `pull`/`cancel`, or a `TransformStream`:
     - an idle timer reset on each chunk, which aborts the upstream controller on expiry;
     - a byte counter that errors and aborts if it exceeds `expectedBytes`, and also errors if the stream ends short.
   - Link the caller's `signal` to the upstream controller, and call `reader.cancel()` in the stream's `cancel`.
   - Log only `{event, op, code, status}` through `note`. Never log the URL.
2. **`OrgDrive` gets `openFile: (id, opts) => client.openFile(id, opts)`.** Extend the `Pick<DriveClient, ...>` in `createOrgDrive` and keep the "caller must look up the id org-scoped" doc comment.
3. **Route `src/app/api/music/tracks/[id]/audio/route.ts`**, with `withAuth` at tier `user`, `dynamic = "force-dynamic"`, and a UUID check that returns 404.
   - Order: pool → `trackById` → 404 if missing, or if `hidden` and the caller is not Admin → ETag compare.
   - Check how `ctx` exposes the role. R6 says roles come only from `org_roles`, so do not read `members.tier`.
   - If `etagMatches`, return 304 with the same headers and no Drive call. Run the `hidden` check before the 304 so a non-Admin never gets one for a hidden track.
   - Otherwise call `openFile` with `req.signal`, and map errors with `musicDriveFailure`. Do this before any body bytes, so the 502/503 is a clean JSON error.
   - 200 headers: `Cache-Control: private, no-cache`, `X-Content-Type-Options: nosniff`, `Content-Disposition: inline`, `Content-Security-Policy: sandbox`, `Vary: Authorization`, `ETag`, `Content-Type` from `format` (`audio/mpeg` or `audio/mp4`, never taken from Drive), and `Content-Length: sizeBytes`.
   - Send `Accept-Ranges: none` so the client doesn't attempt Range, which is out of scope per OQ-152. A Range header is ignored and the full 200 is returned.
4. **Tests (Vitest, no network).** Pass a fake `fetch` to `createDriveClient` that returns `new Response(ReadableStream)`.
   - Stream built from a controlled `pull`, with a counter proving upstream chunks are not all read before the first downstream read.
   - A cancel test: `reader.cancel()` on the downstream stream sets `cancelled` on the upstream source. Also test that an aborted `signal` propagates.
   - Overrun errors the stream, and a short stream errors it too.
   - Content-Length mismatch gives `drive_bad_response`.
   - Idle timeout: use `vi.useFakeTimers` with a stalled `pull`.
   - Retry before the first byte, and none after.
   - Route tests mock `trackById` and `getDrive`: 304 makes no `openFile` call, cross-org gives 404, hidden gives Admin 200 and others 404, and the headers are checked.

## Risks
- Next/undici `Response` stream cancel on client disconnect depends on the runtime. Check manually in `pnpm dev` that the upstream is aborted. Passing `req.signal` as well is a safety net.
- A mid-stream truncation shows up as a client-side error because of `Content-Length`. Intended.
- `Vary: Authorization` plus `private, no-cache` means each revalidation is a bearer-authenticated request. The browser's reuse of the 304 depends on the client sending `If-None-Match`, which `apiFetch` or `<audio>` may not do. SIM-158 has to fetch through `apiFetch` with the bearer, then use a blob URL. A bare `<audio src>` can't carry the bearer.
- A NaN `maxBytes` hole (security finding 3) is unfixed in `createFile`. Not needed here, but cheap to harden: `Number.isFinite(x) && x > 0`.
- A super-admin's access-audit row on GET is existing behavior. Do not add an audit row per audio GET.

## Open questions
- Does `ctx` expose roles as a set so the route can test Admin? If not, use the same helper the music list route uses for `includeHidden`.
- A per-process cap on concurrent audio streams (10 MB each, but streamed, so low memory)? Suggest none for now, as in the SIM-154 decision.
- Idle and header timeout values: suggest header 15 s (as `media`), idle 15 s.
