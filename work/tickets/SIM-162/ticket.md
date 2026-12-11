# SIM-162: Music audio GET: streaming Drive path with ETag

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | api, security |
| Gate | none |
| Depends on | SIM-154 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-08 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/366 |

## Goal
Let members fetch a library track's audio behind the bearer, streamed from Google Drive without buffering, with a strong ETag so the browser can reuse its copy. Split from SIM-154 (slice 2).

## Scope reference
`docs/spec-v1.md` PRE-13 *Storage and serving*; D61, SIM-036.5; D173, D174; SIM-154 plan.md `## Split proposal` and consult-api-platform-engineer.md (*Streaming Drive download*, *ETag and conditional GET*); R3, R6, R7.

## Scope
- A streaming `openFile` on the Drive client and `OrgDrive`, separate from the 256 KB image path (image path unchanged): retry only before the first byte, header and idle timeouts, cancel propagation, byte cap at the stored size, upstream length equal to `size_bytes`.
- `GET /api/music/tracks/[id]/audio`: org-scoped lookup through `trackById`, `ETag: "<sha256>"`, 304 on `If-None-Match` with no Drive call, the image route's header block plus `Vary: Authorization`, `Content-Type` from the stored format.
- Hidden track audio: Admin may fetch (preview), others 404 (SIM-154 plan assumption 3).

## Out of scope
- Signed URLs or Range streaming (OQ-152, a D4 decision).
- The listening client (SIM-158).

## Acceptance criteria
- [ ] Audio GET returns the file with an ETag for the token's org only; another org's track is 404; no token or file id appears in a URL or a log.
- [ ] `If-None-Match` with the current ETag returns 304 without any Drive call.
- [ ] The response streams from Drive without buffering the whole file on the server, and a client disconnect cancels the upstream request.
- [ ] A hidden track is 404 for a Manager or User and 200 for an Admin.
- [ ] Drive failures map to 502/503, never 401/403 (R7); the image path's tests stay green unchanged.

## Technical notes
- Files: `src/server/drive/client.ts`, `src/server/drive/drive.ts`, `src/app/api/music/tracks/[id]/audio/route.ts`, `src/server/music/*`.
- Risks / open questions: a stuck Drive response holds a connection (idle timeout); a mid-stream failure truncates the body (Content-Length makes it detectable).

## Test plan
- Unit: client stream path (no buffering, cancel propagates, cap), route (304, 404 cross-org, hidden rules, headers).
- Manual: fetch a track in `pnpm dev` as Admin and User.

## Notes / answers from Ming
Split from SIM-154 by the planner (2026-12-08); scope already approved as SIM-154 AC 4.

## Handoff

### 2026-12-08 — claude — DONE
- Agent calls: 5 (api-platform-engineer×1, planner×1, implementer×1, reviewer×1, security-ai-generated-code-auditor×1; ~303k subagent tokens total)
- Done: openFile streaming path, OrgDrive.openFile, getTrackAudio, audio GET route; review PASS attempt 1, security PASS with two 🟡. Merged origin/main (SIM-155) into the branch, resolved the library.test.ts import/describe conflict; full suite 7173 passed. PR #366.
- In progress / next: Ming decides on security 🟡 1/2 and runs the real-Drive streaming check after merge.
- Gotchas: force-push is refused here; merge main instead of rebasing. OrgDrive.openFile is required, so any new OrgDrive fake needs a stub.
