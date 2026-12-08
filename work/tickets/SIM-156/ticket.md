# SIM-156: Jukebox fixture on the map and in the layout editor

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | ui, architecture |
| Gate | none |
| Depends on | SIM-153 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-08 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/364 |

## Goal
Let an Admin place one jukebox per room in the layout editor and show it on the check-in map, ready to open the music panel and show a playing state.

## Scope reference
`docs/spec-v1.md` PRE-14 *Fixture*, *Where*, playing state; LAY-07 Jukebox bullet; D173; OQ-162; VIS-05 furniture state.

## Scope
- `jukebox` in the editor palette (group "music"), placeholder art until drawn.
- Layout save refuses a second jukebox in a room (422 `jukebox_limit`).
- On the check-in map the jukebox is clickable and keyboard-activatable (opens the music panel hook, filled by SIM-159) and can show a playing state (static with reduced motion).

## Out of scope
- Playback and the panel content (SIM-157, SIM-159).

## Acceptance criteria
- [ ] An Admin places, moves and removes a jukebox in the layout editor; it renders on the check-in map.
- [ ] Saving a layout with two jukeboxes is refused with 422 `jukebox_limit` and nothing is saved.
- [ ] The jukebox is blocking for walking (PRE-09) and not sittable.
- [ ] Clicking or pressing Enter on the jukebox calls the music panel open hook; a playing flag switches its drawn state, static under `prefers-reduced-motion`.

## Technical notes
- Files: layout validator and item spec (catalog-driven, SIM-140.x), map renderer, `src/ui/copy/music.ts`.
- Risks / open questions: art is a placeholder until a Claude-drawn sprite (D45, D138).

## Test plan
- Unit: validators and pure functions in `src/lib` touched by this ticket; route handler tests for every refusal code listed above.
- Manual: walk through the acceptance criteria in `pnpm dev` with an Admin and a User account.

## Notes / answers from Ming
Ming, 2026-12-08: music room is in scope (D173, D174) and runs ahead of the waiting points tickets.

## Handoff

### 2026-12-08 — claude — DONE
- Agent calls: 4 (planner×1 sonnet 98k, implementer×1 68k, reviewer×1 50k, security-ai-generated-code-auditor×1 42k)
- Done: jukebox_limit rule (route, save, editor), JukeboxOverlay with stub hook, playing-state draw op; review PASS attempt 1; security PASS. PR https://github.com/mmlabs-online/simap/pull/364.
- In progress / next: Ming merges. SIM-159 fills the panel hook; SIM-157 supplies `playing`.
- Gotchas: rebase likely in RoomMap.tsx, CheckinPage.tsx and copy/music.ts with SIM-157/159.
