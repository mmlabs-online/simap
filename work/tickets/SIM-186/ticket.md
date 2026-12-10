# SIM-186: Music page: Delete, uploader column and member-upload filter

| Field | Value |
|---|---|
| State | PLANNING |
| Priority | P3 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-184 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-09 |
| Claimed by | claude@2026-12-10T02:25:33Z |
| PR | — |

## Goal
Give Admins a Delete action and show who uploaded each track and when on the Music page.

## Scope reference
`docs/spec-v1.md` PRE-13 *Org music library*, *Delete*; OQ-181, OQ-183, OQ-184; D177, D52.

## Scope
- Delete button per track with a confirmation dialog (permanent, cannot be undone).
- Uploader and upload time on every track; deactivated uploader marked; member uploads marked and filterable.
- Copy in `src/ui/copy/music.ts`.

## Out of scope
- Lounge panel (SIM-187).

## Acceptance criteria
- [ ] An Admin deletes a track after confirming; the list updates and used size drops.
- [ ] Every track shows uploader and upload time; a deactivated uploader is marked deactivated.
- [ ] Member uploads are marked and a filter shows only them; Hide/Show still work beside Delete.
- [ ] Controls are keyboard-operable, screen-reader labelled and work at 390 px.

## Technical notes
- Files: `src/app/(app)/configurations/music/page.tsx`, `src/ui/copy/music.ts`.
- Risks / open questions: None.

## Test plan
- Unit: route handler and server tests for every acceptance criterion and refusal code; validators in `src/lib` touched by this ticket.
- Manual: walk through the acceptance criteria in `pnpm dev` with an Admin and a User account.

## Notes / answers from Ming
Ming, 2026-12-09: accepted every default of OQ-178 to OQ-185 and raised the per-file limit to 15 MB (D177).

## Handoff
