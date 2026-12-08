# SIM-157: Jukebox playback state, playlist API and the music room signal

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | M |
| Areas | api, architecture, security |
| Gate | none |
| Depends on | SIM-153, SIM-154, SIM-162 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-08 |
| Claimed by | claude@2026-12-08T14:33:47Z |
| PR | — |

## Goal
Run a room's jukebox: an Admin edits the stored playlist and plays, pauses, skips or picks tracks; the playback state lives in server memory and every change reaches viewers through a data-free `music` room signal.

## Scope reference
`docs/spec-v1.md` PRE-13 *Playback state*; PRE-14 *Playlist*, *Controls*, *Order*, *Idempotent*, *Stops*; ROO-03 music step; D93, D173, D174; OQ-158, OQ-159, OQ-163, OQ-164; R6, R7.

## Scope
- In-memory playback state per (org, room): track, `started_at`, paused offset; track ends advanced lazily on read/write (no job).
- ~~Playlist API (add, remove, reorder; ≤ 100, no duplicates, no hidden tracks), audited.~~ Moved to SIM-164 (planner split, 2026-12-08); this ticket reads the playlist and keeps playback in step with hides.
- Admin-only play, pause, skip, pick; idempotent (skip/pick name the track the Admin saw).
- Music read endpoint returning source, track, `started_at` or paused offset and the server time; new `music` signal kind.
- Stops on jukebox removal, room disable (ROO-03), room delete and restart.

## Out of scope
- The listening client and panel (SIM-158, SIM-159).
- The lounge (SIM-160).

## Acceptance criteria
- [ ] An Admin plays, pauses, skips and picks; a Manager or User gets 422 `not_allowed`; no jukebox 409 `no_jukebox`; empty playlist 409 `playlist_empty`; another org's room 404.
- [ ] Play while playing, pause while paused, and a skip or pick naming a track that is no longer current return 200 and change nothing.
- [ ] The playlist plays in order and loops; reads after a track's duration show the next track without any timer.
- [ ] Every change sends one `music` room signal with no data; the read returns the server's current time.
- [ ] Disabling or deleting the room, or saving a layout without the jukebox, clears the state; the playlist is kept (except on delete).

## Technical notes
- Files: `src/server/music/playback.ts`, `src/app/api/rooms/[id]/music/**`, room signal hub, ROO-03 disable path.
- Risks / open questions: single-instance memory (§8), as PRE-09.

## Test plan
- Unit: validators and pure functions in `src/lib` touched by this ticket; route handler tests for every refusal code listed above.
- Manual: walk through the acceptance criteria in `pnpm dev` with an Admin and a User account.

## Notes / answers from Ming
Ming, 2026-12-08: music room is in scope (D173, D174) and runs ahead of the waiting points tickets.

## Handoff
