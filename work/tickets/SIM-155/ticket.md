# SIM-155: Configurations → Music library page

> Split (planner, 2026-12-08): row rename, hide and show (rest of AC3/AC4) moved to SIM-163. This ticket covers AC1, AC2, AC5, AC3 for upload and AC4 for the Hidden filter.

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-154 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-08 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/365 |

## Goal
Give the Admin a Music page under Configurations to upload tracks with a licence confirmation, see the space used against 1 GB, rename, hide and show tracks.

## Scope reference
`docs/spec-v1.md` PRE-13 *Org music library* (Music page under Configurations, D147, clean UI kit D52); D173, D174; UI copy in `src/ui/copy/music.ts` (D36).

## Scope
- Music page in Configurations (Admin and the D86 grant only): track list (title, artist, duration, size, uploaded by and when), upload form with the licence checkbox, rename, hide, a "Hidden" filter with show.
- Used size against 1 GB; server refusals shown as clear messages.

## Out of scope
- Playback controls (SIM-159).

## Acceptance criteria
- [ ] Only an Admin sees the Music entry in Configurations; others do not see it.
- [ ] Upload accepts .mp3/.mp4/.m4a, requires the licence checkbox, shows progress and the server's refusal messages (too large, too long, invalid, library full).
- [ ] The used-size bar shows MB used of 1 GB and updates after an upload or hide.
- [ ] Rename, hide and show work from the list; hidden tracks appear only under the "Hidden" filter.
- [ ] Keyboard-operable, screen-reader labelled, usable at 390 px; copy in `src/ui/copy/music.ts`.

## Technical notes
- Files: `src/app/(app)/configurations/music/**`, `src/ui/music/**`, `src/ui/copy/music.ts`.
- Risks / open questions: —

## Test plan
- Unit: validators and pure functions in `src/lib` touched by this ticket; route handler tests for every refusal code listed above.
- Manual: walk through the acceptance criteria in `pnpm dev` with an Admin and a User account.

## Notes / answers from Ming
Ming, 2026-12-08: music room is in scope (D173, D174) and runs ahead of the waiting points tickets.

## Handoff

### 2026-12-08 — claude — DONE
- Agent calls: 6 (frontend-developer×1 52k, ux-architect×1 51k, planner×1 104k, implementer×1 114k, reviewer×1 68k, security-ai-generated-code-auditor×1 63k)
- Done: slice 1: nav entry, Music page with Shown/Hidden tabs, used-size bar, upload dialog (licence, indeterminate progress, cancel, refusal messages), uploadedByName join. Row actions split into SIM-163. Review PASS attempt 1; security no blockers (🟡 cross-org name test gap). PR https://github.com/mmlabs-online/simap/pull/365.
- In progress / next: Ming merges; SIM-163 then runnable.
- Gotchas: strengthen the cross-org name test (security 🟡); shared nav/copy files may need a rebase.
