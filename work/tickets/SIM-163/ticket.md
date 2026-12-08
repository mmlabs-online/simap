# SIM-163: Music library page: rename, hide and show tracks

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-155 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-08 |
| Claimed by | claude@2026-12-08T15:31:39Z |
| PR | — |

## Goal
Let the Admin rename, hide and show tracks from the Music library list. Split from SIM-155 (slice 2).

## Scope reference
`docs/spec-v1.md` PRE-13 *Org music library* (rename, hide never delete); D173, D174; SIM-155 plan.md `## Split proposal` and assumption A5; consult files in `work/tickets/SIM-155/`; UI copy D36.

## Scope
- Row actions in `TrackCard.tsx`: Rename; Hide on the Shown tab, Show on the Hidden tab; `aria-label` with the title; per-row pending lock.
- `RenameDialog.tsx` (title and artist; Enter saves, Esc cancels; focus back to the row's Rename button).
- `music-api.ts` `rename` (PATCH `/api/music/tracks/[id]`) and `setHidden` (PUT `.../hidden`); reload the library after each.
- Focus moves to the next row or the list heading when a row leaves its tab; a caption that hidden tracks leave playlists and queues (no confirm, A5); icons `visibility` / `visibility_off`; `not_found` → reload message.

## Out of scope
- Server changes (the API exists from SIM-154).

## Acceptance criteria
- [ ] Rename, hide and show work from the list; hidden tracks appear only under the "Hidden" filter.
- [ ] The used-size bar re-reads after a hide (hidden tracks still count, so it does not drop).
- [ ] Each action's accessible name includes the track title; focus never stays on a removed row.
- [ ] Refusals (`invalid_option`, `not_found`, `unavailable`) show as clear messages; nothing is lost on a failed rename.
- [ ] Keyboard-operable, screen-reader labelled, usable at 390 px; copy in `src/ui/copy/music.ts`.

## Technical notes
- Files: `src/ui/music/**`, `src/ui/copy/music.ts`, `src/lib/icons.ts`.
- Risks / open questions: —

## Test plan
- Unit: music-api rename/setHidden with a fake fetcher; view states for row actions and the rename dialog.
- Manual: rename, hide and show in `pnpm dev` as an Admin.

## Notes / answers from Ming
Ming, 2026-12-08: Plan approved (2026-12-08, batch 2026-12-08-3). Merge approved (2026-12-08, batch 2026-12-08-3). Questions answered by default ("duyệt hết; cho merge SIM-163, SIM-158; câu hỏi theo mặc định").
Split from SIM-155 by the planner (2026-12-08); scope already in SIM-155 AC3/AC4.

## Handoff
