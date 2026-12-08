## Attempt 1 — 2026-12-08

### Files touched
| File | Required because |
|---|---|
| `src/server/drive/client.ts` | `classify` extraction (behaviour-neutral), `readSmall`, new streaming `openFile` |
| `src/server/drive/client.test.ts` | `openFile` describe block (additions only) |
| `src/server/drive/drive.ts` | `OrgDrive.openFile`, `Pick` adds `openFile`, doc comment |
| `src/server/drive/drive.test.ts` | new openFile pass-through test; existing `client` fakes gained `openFile: vi.fn()` (type-required by the `Pick`) |
| `src/server/music/library.ts` | `getTrackAudio`, `AUDIO_*_TIMEOUT_MS` |
| `src/server/music/library.test.ts` | `getTrackAudio` tests |
| `src/app/api/music/tracks/[id]/audio/route.ts` (new) | GET route |
| `src/app/api/music/music-routes.test.ts` | `getTrackAudio` in mocked `svc`, audio route tests |

### Tests added / changed
- client.test.ts › openFile: request shape, exact bytes, no read-ahead, cancel, caller abort mid-stream, pre-aborted signal, overflow, short body, length/null body, idle timeout, header timeout + retry, 503 retry / 429 x3, no retry after headers, 401 refresh, 404/403 mapping, bounded error body, input guards, log fields.
- drive.test.ts › openFile passes the id and options to the client unchanged.
- library.test.ts › getTrackAudio: unknown/other org 404; shown stream + openFile args; If-None-Match variants; hidden for non-Admin/Admin; Drive failure mapping.
- music-routes.test.ts › audio GET: non-UUID, getPool null, args passed (admin/manager/user), 200 headers + bytes (mp3/mp4), 304, refusals.

### Checks (actual output summary)
- typecheck: pass (exit 0)
- check:layers: "1743 files, no violations"
- format:check: pass
- test: "Test Files 693 passed | 1 skipped (694); Tests 7133 passed | 7 skipped (7140)"
- build: pass
- test:db: not run (no SQL touched)
- Manual `pnpm dev` check: NOT run. This environment has no `DRIVE_*` variables, no `DATABASE_URL` and no dev token, so no real Drive or authenticated request is possible. Left to Ming's post-merge verification (plan: streaming, Content-Length through the proxy, Next compression of audio/*).

### Out-of-plan files
- `src/server/device-types/image.db.test.ts`, `image.test.ts`, `src/server/layout/custom-items.db.test.ts`, `src/server/map-items/image.test.ts`, `map-items-image.db.test.ts`, `src/server/members/photo.db.test.ts`, `src/server/seat-sets/seat-set-art.db.test.ts`, `src/server/wardrobe/sheet.db.test.ts`, `sheet.test.ts` — each OrgDrive fake gained one line `openFile: () => Promise.reject(new Error("not used"))` because `OrgDrive.openFile` is required and `pnpm typecheck` fails otherwise. No behaviour change.
- Route imports `IMAGE_VARY` from `@/server/map-items/image` for the `Vary` value: `routes-guarded.test.ts` forbids the literal auth header name in route files (same precedent as the image routes).

### Follow-ups (noticed, not done)
- Harden `createFile`'s `maxBytes` to accept only finite positive values (SIM-154 security finding 3).
- `IMAGE_VARY` could move to a neutral shared module.

### Scope self-check
- Could the diff be smaller? No; the OrgDrive test-fake lines are forced by the type.
- Diff size: see commit stat.
