# SIM-185: Lounge member MP3 upload API

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | api, security |
| Gate | none |
| Depends on | SIM-183, SIM-182 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-09 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/396 |

## Goal
Let any member checked in to a music lounge upload an MP3 that joins the org library and the shared queue in one request.

## Scope reference
`docs/spec-v1.md` PRE-15 *Member upload*, PRE-13 *Licence*; OQ-155, OQ-178, OQ-179, OQ-180, OQ-184, OQ-185; D177; R6, R7.

## Scope
- New upload route for the lounge queue; the Admin upload route stays unchanged.
- Checks in the spec order, all before any Drive or DB write: check-in and lounge refusals, queue limits, licence, `audio_*`, `library_full`, `member_quota` (100 MB of own tracks, hidden counted, deleted not).
- Insert the track (uploaded and licence-confirmed by the member) and append it to the queue as the member's item; remove the Drive file if the DB write fails.
- Share the check-in checks with `addToLounge` instead of copying them.

## Out of scope
- Queue panel UI (SIM-187).
- MP4 for members (refused).

## Acceptance criteria
- [ ] A member checked in to the lounge uploads an MP3; it appears in the library with uploader and time and at the end of the queue as their item.
- [ ] Refusals: 409 `not_checked_in`, 422 `not_checked_in_here`, 422 `not_allowed` (D86 super-admin), 409 `not_a_lounge`, 409 `queue_limit`, 409 `queue_full`, 422 `licence_not_confirmed`, 422 `audio_invalid` (incl. MP4), 422 `audio_too_large`, 422 `audio_too_long`, 409 `library_full`, 409 `member_quota`; none writes to Drive or the DB.
- [ ] The upload is audited with the member and licence confirmation.
- [ ] A failed DB write after the Drive upload removes the Drive file.
- [ ] Org-scoped by the token (R6); auth codes only from the auth wrapper (R7).

## Technical notes
- Files: `src/app/api/rooms/[id]/music/queue/**`, `src/server/music/library.ts`, `src/server/music/lounge.ts`, `src/lib/validate/music.ts`.
- Risks / open questions: Abuse: members can fill the org's 1 GB up to the per-member cap; a network retry may create a second track (idempotency key is a plan choice).

## Test plan
- Unit: route handler and server tests for every acceptance criterion and refusal code; validators in `src/lib` touched by this ticket.
- Manual: walk through the acceptance criteria in `pnpm dev` with an Admin and a User account.

## Notes / answers from Ming
Ming, 2026-12-09: accepted every default of OQ-178 to OQ-185 and raised the per-file limit to 15 MB (D177).
Ming, 2026-12-10 (batch 2026-12-10-1): "duyệt hết, theo mặc định; cho merge SIM-182, 184, 185, 186". Plan approved (2026-12-10, batch 2026-12-10-1). Merge approved (2026-12-10, batch 2026-12-10-1). Defaults: Q3 in-memory reservation; Q4 `member_quota` counts only live tracks with `uploaded_by = sub and source = 'lounge'`; Q5 no idempotency key; Q6 201 `{ track, state }`; Q7 400 malformed query, then check-in/queue, licence, title/artist, audio. Q8: SIM-183 adds `music_tracks.source`; this ticket inserts 'lounge' and exposes `source` on the track DTO. Re-plan for Q4/Q8.

## Handoff

### 2026-12-10 — claude — PLANNING (plan approved, batch 2026-12-10-1)
- Done: consult (where applicable), plan, Ming's approval and answers recorded.
- In progress / next: waits for SIM-183 (PR #393, High, Ming merges); then `/run-batch --resume` builds it.
- Gotchas: claim cleared while the batch waits.

### 2026-12-10 — claude — DONE (PR #396, batch 2026-12-10-1)
- Agent calls: 7 (api-platform-engineer×1 ~48k, planner×2 ~124k + ~71k, implementer×1 ~142k, reviewer×1 ~74k, security-ai-generated-code-auditor×1 ~76k; ~535k subagent tokens)
- Done: lounge member MP3 upload route and service, in-memory queue reservation, member quota (source lounge, live), `source` on the DTO, shared `storeTrack`. Review PASS attempt 1; security: no 🔴, three 🟡 abuse items proposed as a follow-up ticket.
- In progress / next: CI, then merge under the batch rule (Medium, merge approved); then SIM-186.
- Gotchas: Admin route now deletes the Drive file when the row is absent after a failed DB write.
