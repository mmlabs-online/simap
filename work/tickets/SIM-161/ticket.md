# SIM-161: Lounge queue panel and check-in-only listening

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-160, SIM-158 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-08 |
| Claimed by | claude@2026-12-08T16:50:37Z |
| PR | — |

## Goal
Show the lounge's now playing and queue to every viewer, let checked-in members add tracks, let the Admin remove items, and play the lounge only for members checked in there.

## Scope reference
`docs/spec-v1.md` PRE-15 *Queue panel*, *Who hears*; D174 (only checked-in members hear); UI copy D36.

## Scope
- Lounge panel on the check-in view: now playing with who added it, queue in order with adders.
- "Add track" from the searchable library (shown tracks) for members checked in there; remove on every item for an Admin.
- Listening client plays the lounge room-wide (no falloff) only while the viewer is checked in to that room.

## Out of scope
- Voting, reordering, member skip (§10).

## Acceptance criteria
- [ ] Every viewer of a lounge sees now playing and the queue; only members checked in there see "Add track".
- [ ] Adding from the searchable library updates the queue after the `music` signal; refusal codes show as clear messages (limit of 10, duplicate, full).
- [ ] An Admin removes any item; others see no remove control.
- [ ] A viewer not checked in to the lounge hears nothing; checking in starts the audio, checking out or moving to another room stops it.
- [ ] Keyboard-operable, screen-reader labelled, usable at 390 px.

## Technical notes
- Files: `src/ui/music/LoungePanel.tsx`, `src/ui/music/player.ts`, `src/ui/copy/music.ts`.
- Risks / open questions: —

## Test plan
- Unit: validators and pure functions in `src/lib` touched by this ticket; route handler tests for every refusal code listed above.
- Manual: walk through the acceptance criteria in `pnpm dev` with an Admin and a User account.

## Notes / answers from Ming
Plan approved (2026-12-08, batch 2026-12-08-4). Merge approved (2026-12-08, batch 2026-12-08-4). Plan assumptions marked [confirm] take their defaults.
Ming, 2026-12-08: music room is in scope (D173, D174) and runs ahead of the waiting points tickets.

## Handoff
