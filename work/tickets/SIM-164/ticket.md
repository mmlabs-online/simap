# SIM-164: Jukebox playlist edit API: add, remove, reorder (audited)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | api, security |
| Gate | none |
| Depends on | SIM-157 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-08 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/368 |

## Goal
Let an Admin edit a room's jukebox playlist: add, remove and reorder entries, audited, with playback and viewers kept in step. Split from SIM-157 (slice 2).

## Scope reference
`docs/spec-v1.md` PRE-13, PRE-14 *Playlist*; D173, D174; OQ-164; SIM-157 plan.md `## Split proposal` (draft contract); consult files in `work/tickets/SIM-157/`; R6, R7.

## Scope
- `POST /api/rooms/[id]/music/playlist {trackId}` add; `DELETE /api/rooms/[id]/music/playlist/[trackId]` remove (absent entry: 200 no-op); `PUT /api/rooms/[id]/music/playlist/order {trackIds}` reorder (exact permutation, else 409 `playlist_changed`; same order: 200 no-op).
- Admin only (422 `not_allowed`), another org's room 404, no jukebox 409 `no_jukebox`; duplicate add 200 no-op; 101st entry 409 `playlist_full`; hidden track 422 `track_hidden` (`lockTrackForPlaylistAdd`).
- Lock order: track row (add only) → per-org advisory lock → room row `for share` → entries → dense renumber; `setTrackHidden` takes the same advisory lock.
- Audit `jukebox.playlist_add`, `jukebox.playlist_remove`, `jukebox.playlist_reorder`; after commit, sync playback (SIM-157) and send one `music` signal per committed edit.

## Out of scope
- The playlist editor UI (SIM-159).

## Acceptance criteria
- [ ] An Admin adds, removes and reorders; a Manager or User gets 422 `not_allowed`; another org's room 404; no jukebox 409 `no_jukebox`.
- [ ] A duplicate add, removing an absent entry and the same order return 200 and change nothing; the 101st entry is 409 `playlist_full`; a hidden track is 422 `track_hidden`; a stale reorder is 409 `playlist_changed`.
- [ ] Positions stay dense 0..n-1 under concurrent edits and hides (DB test).
- [ ] Each committed edit writes one audit row and sends one `music` signal; removing the playing entry moves playback to the next entry.

## Technical notes
- Files: `src/server/music/playlist.ts` (new), `src/app/api/rooms/[id]/music/playlist/**`, `src/server/music/library.ts` (lock in `setTrackHidden`), `src/lib/api/error.ts`, `src/ui/copy/api.ts`.
- Risks: lock order vs `setTrackHidden`; the deferrable position key.

## Test plan
- Unit: validators; route tests for every refusal code above.
- DB: add/remove/reorder, the 100 cap, dense positions, concurrent hide.

## Notes / answers from Ming
Split from SIM-157 by the planner (2026-12-08); scope already approved as SIM-157's "Playlist API" bullet.

## Handoff

### 2026-12-08 — claude — DONE
- Agent calls: 5 (api-platform-engineer×1, planner×1, implementer×1, reviewer×1, security-ai-generated-code-auditor×1; ~340k subagent tokens total)
- Done: playlist add/remove/reorder API, shared jukebox advisory lock and renumber, setTrackHidden takes the lock, one post-commit reconcile + signal. Review PASS attempt 1; security no 🔴/🟡. PR #368.
- In progress / next: Ming confirms Assumption 1 (edits allowed on a disabled room); SIM-158/SIM-159/SIM-160 next.
- Gotchas: lock order is track → `simap.jukebox:<org>` → room → entries; SIM-160 must follow it. Hide vs room delete can still deadlock (pre-existing).
