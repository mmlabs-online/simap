# SIM-158: Listening client: map mute button, opt-in, synced offset and distance falloff

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, architecture |
| Gate | none |
| Depends on | SIM-157, SIM-162 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-08 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/370 |

## Goal
Let members hear the room's music on the check-in view: a mute button in the top-right corner of the map, off by default and remembered per browser, playing in sync with the server and quieter with distance from the jukebox.

## Scope reference
`docs/spec-v1.md` PRE-13 *Listening* and *Sync target*; PRE-14 *Who hears*; D173, D174 (mute button top-right of the map, hidden tab keeps playing); OQ-161.

## Scope
- Mute button drawn over the map's top-right corner on the check-in view, always shown; local-storage setting; "Click to listen" until a user gesture.
- Fetch the track with the bearer into an object URL; compute offset from `started_at` and the server time; seek when drift > 0.5 s; re-read on signal and at track end.
- (Moved to SIM-165, planner split 2026-12-08:) Volume from tile distance (full ≤ 2, silent at 12, walls ignored), from the PRE-09 position else the seat; 30% for viewers with no character; smooth changes.
- Stops on room switch or leaving the view; a hidden tab keeps playing.
- "Now playing" line.

## Out of scope
- The music panel and Admin controls (SIM-159).
- Lounge-specific hearing rules (SIM-161).

## Acceptance criteria
- [ ] Audio is off on first visit; the top-right map button turns it on and the choice survives a reload in the same browser; it never covers the map's own controls and is 44 px at 390 px.
- [ ] With listening on, two clients of the same room are within about 1 s of each other (offset computed from the server time, unit-tested).
- [ ] (Moved to SIM-165) Walking from 2 to 12 tiles away fades the volume linearly to silent without steps; a viewer with no character hears 30% (pure falloff function unit-tested in `src/lib`).
- [ ] Switching rooms or leaving the check-in view stops audio at once; hiding the tab keeps it playing.
- [ ] The button and now playing line are keyboard-operable, labelled, `aria-pressed`, never by colour alone.

## Technical notes
- Files: `src/ui/music/player.ts`, `src/ui/music/MuteButton.tsx`, `src/lib/music/sync.ts`, `src/lib/music/falloff.ts`, check-in map view.
- Risks / open questions: browser autoplay rules; whole-file download before play (OQ-152).

## Test plan
- Unit: validators and pure functions in `src/lib` touched by this ticket; route handler tests for every refusal code listed above.
- Manual: walk through the acceptance criteria in `pnpm dev` with an Admin and a User account.

## Notes / answers from Ming
Ming, 2026-12-08: Plan approved (2026-12-08, batch 2026-12-08-3). Merge approved (2026-12-08, batch 2026-12-08-3). Questions answered by default ("duyệt hết; cho merge SIM-163, SIM-158; câu hỏi theo mặc định").
Ming, 2026-12-08: music room is in scope (D173, D174) and runs ahead of the waiting points tickets.

## Handoff

### 2026-12-08 — claude — DONE
- Agent calls: 6 (implementer×2, reviewer×2, security-ai-generated-code-auditor×2 by hand for the CSP; implementer 100k + 35k, reviewer 69k + 37k, auditor 59k + 32k tokens).
- Done: listening client, sync, player, mute button, now playing, CSP `media-src 'self' blob:`. Attempt 1 REWORK ("Click to listen" turned music off, plus the security 🟡 retry loop); attempt 2 PASS. Merged origin/main (icons.ts conflict resolved); checks green (7338 tests). PR #370.
- In progress / next: CI, then auto-merge (Merge approved in batch 2026-12-08-3, tier medium). Then SIM-165.
- Gotchas: no jsdom in the repo, so the hook is tested through framework-free pieces. The failed-track key is the id only, so a single looping track waits for a user action.
