# SIM-184: Music track delete API (Admin and own upload)

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | M |
| Areas | api, security, architecture |
| Gate | none |
| Depends on | SIM-183 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-09 |
| Claimed by | claude@2026-12-10T03:10:47Z |
| PR | — |

## Goal
Let an Admin delete any music track, and a member delete their own upload, freeing quota and removing the track everywhere it plays.

## Scope reference
`docs/spec-v1.md` PRE-13 *Delete*, PRE-15; OQ-181, OQ-182, OQ-184, OQ-185; D177; R6, R7.

## Scope
- `DELETE /api/music/tracks/[id]`: tombstone, remove playlist entries in the same transaction, then drop queue items and move a playing source on (one `music` signal per room).
- Remove the Drive file after the commit (best effort, a failure is logged by file reference only).
- Quota sums and every read exclude deleted tracks; a deleted track is 404 everywhere, including the audio GET.
- Audit row kept with the track id and title.

## Out of scope
- UI (SIM-186, SIM-187).

## Acceptance criteria
- [ ] An Admin deletes any track; the uploader deletes their own (no check-in needed); anyone else gets 422 `not_allowed`; another org's track is 404.
- [ ] After delete the track is gone from jukebox playlists and lounge queues; a source playing it moves on to its next track and a `music` signal is sent.
- [ ] The track's size no longer counts toward the org 1 GB or the member quota; the Drive file is removed after the commit.
- [ ] Every read of a deleted track (list, audio GET, add to playlist or queue) is 404 `not_found`.
- [ ] A repeated delete returns 200 and changes nothing; auth refusals only from the auth wrapper (R7).
- [ ] The delete is audited (`music.delete`) with track id and title.

## Technical notes
- Files: `src/server/music/library.ts` (reuse the hide path: row lock, `lockJukeboxPlaylists`, then `syncJukeboxes` / `syncLounges`), `src/app/api/music/tracks/[id]/route.ts`.
- Risks / open questions: An own delete also drops other members' queue items of that track (accepted exception to OQ-157).

## Test plan
- Unit: route handler and server tests for every acceptance criterion and refusal code; validators in `src/lib` touched by this ticket.
- Manual: walk through the acceptance criteria in `pnpm dev` with an Admin and a User account.

## Notes / answers from Ming
Ming, 2026-12-09: accepted every default of OQ-178 to OQ-185 and raised the per-file limit to 15 MB (D177).
Ming, 2026-12-10 (batch 2026-12-10-1): "duyệt hết, theo mặc định; cho merge SIM-182, 184, 185, 186". Plan approved (2026-12-10, batch 2026-12-10-1). Merge approved (2026-12-10, batch 2026-12-10-1). Q1 default: non-Admin non-owner delete of a deleted track → 404 `not_found`. Q2 default: `200 { id }`, no-store, same on repeat.

## Handoff

### 2026-12-10 — claude — PLANNING (plan approved, batch 2026-12-10-1)
- Done: consult (where applicable), plan, Ming's approval and answers recorded.
- In progress / next: waits for SIM-183 (PR #393, High, Ming merges); then `/run-batch --resume` builds it.
- Gotchas: claim cleared while the batch waits.
