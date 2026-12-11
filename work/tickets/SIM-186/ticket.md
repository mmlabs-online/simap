# SIM-186: Music page: Delete, uploader column and member-upload filter

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-184, SIM-185 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-09 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/397 |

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
Ming, 2026-12-10 (batch 2026-12-10-1): "duyệt hết, theo mặc định; cho merge SIM-182, 184, 185, 186". Plan approved (2026-12-10, batch 2026-12-10-1). Merge approved (2026-12-10, batch 2026-12-10-1). Q8 default: the marker is `music_tracks.source`, added by the SIM-183 migration and exposed as `MusicTrackDto.source` by SIM-185; this ticket only reads it and depends on SIM-185 too.

## Handoff

### 2026-12-10 — claude — PLANNING (plan approved, batch 2026-12-10-1)
- Done: consult (where applicable), plan, Ming's approval and answers recorded.
- In progress / next: waits for SIM-183 (PR #393, High, Ming merges); then `/run-batch --resume` builds it.
- Gotchas: claim cleared while the batch waits.

### 2026-12-10 — claude — DONE
- Agent calls: 4, tokens ~245k subagent (planner×1 ~78k, implementer×1 ~71k, reviewer×1 ~57k, security-ai-generated-code-auditor×1 ~39k).
- Done: implemented (Delete with confirm, deactivated mark, member-upload badge and filter); review attempt 1 PASS; security review has no blockers; PR #397 opened (medium).
- In progress / next: the batch waits for CI, then merges (merge approved by Ming, batch 2026-12-10-1). Ming's post-merge checks are in the PR.
