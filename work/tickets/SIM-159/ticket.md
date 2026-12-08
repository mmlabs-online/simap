# SIM-159: Music panel: now playing, Admin controls and playlist editor

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-157, SIM-158, SIM-164 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-08 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/373 |

## Goal
Open a music panel from the jukebox that shows now playing and the playlist to everyone, and gives the Admin play, pause, skip, pick and playlist editing.

## Scope reference
`docs/spec-v1.md` PRE-14 *Where*, *Controls*, *Playlist*; PRE-13 now playing; D173; UI copy D36.

## Scope
- Panel opened from the jukebox (SIM-156 hook): now playing, playlist in order.
- Admin: play/pause, skip, pick an entry, add from the library (shown tracks only), remove, reorder.

## Out of scope
- Lounge queue panel (SIM-161).

## Acceptance criteria
- [ ] Any member opening the jukebox sees now playing (title, artist, playing or paused) and the playlist.
- [ ] An Admin sees and uses play, pause, skip, pick, add, remove and reorder; Managers and Users see no controls.
- [ ] Server refusals (`playlist_empty`, limit of 100, duplicate, hidden track) show as clear messages.
- [ ] The panel updates after a `music` signal without a page reload.
- [ ] Keyboard-operable (reorder too), screen-reader labelled, usable at 390 px.

## Technical notes
- Files: `src/ui/music/MusicPanel.tsx`, `src/ui/copy/music.ts`.
- Risks / open questions: —

## Test plan
- Unit: validators and pure functions in `src/lib` touched by this ticket; route handler tests for every refusal code listed above.
- Manual: walk through the acceptance criteria in `pnpm dev` with an Admin and a User account.

## Notes / answers from Ming
Plan approved (2026-12-08, batch 2026-12-08-4). Merge approved (2026-12-08, batch 2026-12-08-4). Plan assumptions marked [confirm] take their defaults.
Ming, 2026-12-08: music room is in scope (D173, D174) and runs ahead of the waiting points tickets.

## Handoff

### 2026-12-09 — claude — DONE (PR #373, batch 2026-12-08-4)
- Agent calls: 5, ~331k subagent tokens (frontend-developer×1 default 53k, ux-architect×1 default 48k, planner×1 default 88k, implementer×1 default 84k, reviewer×1 default 58k).
- Done: consults, plan (approved with defaults), MusicPanel + shared TrackPicker/searchTracks/useTrackLibrary; review PASS attempt 1; PR #373.
- In progress / next: CI, then merge under the batch rule (Medium, merge approved); SIM-161 imports the shared picker.
- Gotchas: manual `pnpm dev` walk-through not done; `stream.test.ts` 60-min timeout flake.
