# SIM-187: Lounge panel: Upload MP3, uploader and time, Delete my upload

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-184, SIM-185 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-09 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/406 |

## Goal
Let checked-in lounge members upload their own MP3 from the queue panel and see who added each track.

## Scope reference
`docs/spec-v1.md` PRE-15 *Queue panel*, *Member upload*; OQ-178 to OQ-181; D177.

## Scope
- "Upload MP3" in the queue panel for a member checked in to the lounge: file picker, title, artist, licence checkbox, own quota used.
- Uploader and upload time on queue items and library tracks in the panel.
- "Delete my upload" on the member's own tracks, with confirmation.

## Out of scope
- Music page (SIM-186).

## Acceptance criteria
- [ ] A checked-in member uploads an MP3 and sees it join the queue; refusal codes show readable messages.
- [ ] The licence checkbox must be ticked before upload; the member's own quota used is shown.
- [ ] Queue items show who added them and when; library tracks show their uploader.
- [ ] A member deletes their own upload after confirming; they see no delete on others' tracks.
- [ ] Members not checked in here see no upload control; everything is keyboard-operable, labelled and works at 390 px.

## Technical notes
- Files: Lounge queue panel component (SIM-161), `src/ui/copy/music.ts`.
- Risks / open questions: None.

## Test plan
- Unit: route handler and server tests for every acceptance criterion and refusal code; validators in `src/lib` touched by this ticket.
- Manual: walk through the acceptance criteria in `pnpm dev` with an Admin and a User account.

## Notes / answers from Ming
Ming, 2026-12-09: accepted every default of OQ-178 to OQ-185 and raised the per-file limit to 15 MB (D177).

Split accepted (2026-12-10) — Ming: "đồng ý tách 187.1, chạy tiếp". This ticket = plan.md slice 1; AC1, AC2 and the upload part of AC5 moved to SIM-187.1.
(Was) Waiting for Ming: accept the split (SIM-187 = server/DTO additions + uploader/time + Delete my upload; new SIM-187.1 = Upload MP3 form, AC1, AC2 and the upload part of AC5) — M-189. Default: accept.

## Handoff

### 2026-12-10 — claude — BLOCKED
- Agent calls: 3, tokens ~235k subagent (frontend-developer×1 ~51k, ux-architect×1 ~51k, planner×1 default ~133k; in/out split not reported)
- Done: consults saved; plan.md READY for slice 1 (tier predicted medium, no High path); the planner proposes a split.
- In progress / next: Ming accepts or refuses the split (M-189). If accepted: create SIM-187.1 on the board, then `/run SIM-187` implements plan.md. If refused: re-plan the whole ticket.
- Gotchas: the plan adds optional DTO fields (`memberQuota`, `mine`, queue-item `uploadedBy`/`uploadedAt`) in `src/server/music/**`, so the security review runs; it uses an inline confirm instead of `DeleteDialog` (nested modal Esc risk).

### 2026-12-10 — claude — DONE
- Agent calls: 5 this run (implementer×2 default ~107k + ~26k, reviewer×2 default ~80k + ~31k, security-ai-generated-code-auditor×1 default ~63k; ~307k; in/out split not reported). Earlier: consults + planner ~235k (see BLOCKED entry). Ticket total 8 calls, ~542k.
- Done: slice 1 implemented; review attempt 1 REWORK (Escape handler untested), attempt 2 PASS; security no 🔴/🟡. PR #406 (medium).
- In progress / next: Ming reviews and merges PR #406; then SIM-187.1 (Upload MP3 form) is runnable.
- Gotchas: no DOM test environment, so focus return and 390 px are manual checks (listed in the PR). The library list still exposes the uploader's raw sub (security 💭, pre-existing).
