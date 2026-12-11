## Attempt 1 — 2026-12-08
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1743 files, no violations"
- `pnpm test` — exit 0, "Test Files 693 passed | 1 skipped (694); Tests 7133 passed | 7 skipped (7140)" (same as impl-log)
- `pnpm build` — exit 0; route list includes `ƒ /api/music/tracks/[id]/audio`
- `pnpm test:db` — not run (CI-only; no SQL or migration in the diff)

### Acceptance criteria
- [x] Audio GET returns the file with an ETag for the token's org only; another org's track is 404; no token or file id in a URL or log — evidence: `library.test.ts › getTrackAudio: unknown id or another org's id → 404 not_found, drive getter never called`, `› shown track → stream with quoted etag; openFile gets the Drive id, size and timeouts`; `music-routes.test.ts › audio GET › 200: streamed bytes, Content-Type from the format, and the full header set`; `client.test.ts › openFile › log entries hold only event/op/code/status/reason`. Lookup is the existing org-scoped `trackById` (`src/server/music/tracks.ts:49-64`, `orgQuery`, `org_id = $1`). Path carries the track UUID only. `grep -n "driveFileId\|console"` on the route file: empty.
- [x] `If-None-Match` with the current ETag returns 304 without any Drive call — evidence: `library.test.ts › If-None-Match equal (plain, W/, list, *) → not_modified with no Drive call; different → stream` (asserts the getter is never called); `music-routes.test.ts › 304 carries ETag, Cache-Control, Vary, nosniff and no body`.
- [x] Streams without buffering; client disconnect cancels upstream — evidence: `client.test.ts › openFile › upstream chunks are pulled only on downstream reads (no read-ahead)`, `› cancel on the returned stream cancels the upstream body and aborts the fetch signal`, `› aborting the caller signal mid-stream aborts the upstream fetch and errors the stream`, `› idle timeout aborts upstream…`; `music-routes.test.ts › passes scope, id, isAdmin (admin only), If-None-Match and req.signal`. `highWaterMark: 0` at `src/server/drive/client.ts` openFile. Manual `pnpm dev` check not possible here (no Drive/DB/token); carried as Ming verification.
- [x] Hidden track 404 for Manager/User, 200 for Admin — evidence: `library.test.ts › hidden track → 404 for non-Admin (also with a matching If-None-Match), stream for Admin`; route passes `isAdmin: ctx.tier === "admin"` (tier from `withAuth`/`org_roles`/D86, not `members.tier`), tested for admin/manager/user.
- [x] Drive failures map to 502/503, never 401/403; image path tests green — evidence: `library.test.ts › Drive off or failing → 503 unavailable / 502 drive_error, never 401/403` (each case throws with upstream status 403); `client.test.ts › 401 refreshes… drive_auth`, `› 404/403 mapping`; `grep -rn "apiError(40[13]" src/app/api/music src/server/music` empty; `git diff origin/main...HEAD -- src/server/drive/client.test.ts` has 0 removed lines (classify extraction proven behaviour-neutral by the unchanged `request` tests); full suite green.

### Ming verification after merge (from plan)
- In a deployed environment with real Drive: fetch a ~10 MB track as Admin and as User through the proxy; confirm it streams (time to first byte well below full download), `Content-Length` survives (proxy and Next compression), and that aborting a fetch ends the upstream download.

### Scope
All product files are in the plan table. Out-of-plan items, judged:
- One-line `openFile: () => Promise.reject(new Error("not used"))` stubs in 9 OrgDrive fakes (`device-types/image(.db).test.ts`, `layout/custom-items.db.test.ts`, `map-items/image.test.ts`, `map-items/map-items-image.db.test.ts`, `members/photo.db.test.ts`, `seat-sets/seat-set-art.db.test.ts`, `wardrobe/sheet(.db).test.ts`) plus `openFile: vi.fn()` in existing `drive.test.ts` fakes: justified. They are forced by the required `OrgDrive.openFile` member (typecheck), add no assertions and change no test behaviour. The AC 5 phrase "image path's tests stay green unchanged" holds in substance: no existing assertion or expectation was edited.
- `IMAGE_VARY` import from `@/server/map-items/image` in the new route: justified. It is not a file change, follows the existing image-route precedent (`map-items/[key]/art/[dir]/image/route.ts`, `seat-sets/.../image/route.ts`), keeps `routes-guarded.test.ts` passing, and stays inside R1 (api → server).
- No High path touched (`src/server/http/**`, `**/config.*` only imported).

### Issues
None blocking.

### Rules (CLAUDE.md)
No violations found. R1: route imports only `@/lib` and `@/server`; new server code is in files that start with `import "server-only"`; check-layers clean. R3: logs carry only `event/op/code/status/reason` (tested). R6: org-scoped `trackById`; Admin from `ctx.tier`. R7: route returns only 404/502/503 domain codes; 401/403 only from `withAuth`. R5: new logic has tests.

### Blockers from review agents
None.

### Nits (do not block)
- 🟡 `src/server/drive/client.ts` openFile attempt loop: `signal?.aborted` is checked only before the loop and in the fetch-reject branch. If the caller aborts during `getToken()` or a backoff `sleep`, the next attempt adds an `abort` listener to an already-aborted signal (never fires) and starts a fresh Drive download for a gone client. Bounded (Next cancels the body when it cannot write it), but a `if (signal?.aborted) throw new DriveError("drive_unavailable")` at the top of each attempt would close it.
- `fail()` awaits `reader.cancel()` before `ctl.abort()`; aborting first would not depend on `cancel` settling for a stalled upstream. Tests pass as is.
- The cross-org 404 test relies on the mocked DB returning no row; org scoping itself is covered by `trackById`'s existing tests.

### Follow-ups (out of scope)
- Harden `createFile`'s `maxBytes` to finite positive values (SIM-154 security finding 3), as in plan assumption 9.
- Move `IMAGE_VARY` (value `"Authorization"`) to a neutral shared module now that a non-image route uses it.
- The abort-during-backoff hardening above, if not taken in this ticket.
