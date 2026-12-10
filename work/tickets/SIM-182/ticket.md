# SIM-182: Raise the per-file music upload limit to 15 MB

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | XS |
| Areas | api |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-09 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/392 |

## Goal
Let Admins (and later lounge members) upload music files up to 15 MB instead of 10 MB.

## Scope reference
`docs/spec-v1.md` PRE-13 *Upload checks*; OQ-152 (answered 2026-12-09); D177.

## Scope
- Change the shared per-file limit constant from 10 MB to 15 MB.
- Update tests and any UI copy that names the limit.

## Out of scope
- Duration limit (stays 10 minutes).
- Org 1 GB limit and member quota (SIM-185).

## Acceptance criteria
- [ ] An upload of exactly 15 MB is accepted; 15 MB + 1 byte is refused with 422 `audio_too_large` before any DB or Drive call.
- [ ] The body cap while streaming uses the new limit.
- [ ] Any UI copy or help text naming the per-file limit says 15 MB.
- [ ] Existing music route tests pass with the new boundary.

## Technical notes
- Files: `src/lib/music/types.ts` (`fileBytes`), `src/app/api/music/music-routes.test.ts`, `src/ui/copy/music.ts` if it names the limit.
- Risks / open questions: None; a constant change.

## Test plan
- Unit: route handler and server tests for every acceptance criterion and refusal code; validators in `src/lib` touched by this ticket.
- Manual: walk through the acceptance criteria in `pnpm dev` with an Admin and a User account.

## Notes / answers from Ming
Ming, 2026-12-09: accepted every default of OQ-178 to OQ-185 and raised the per-file limit to 15 MB (D177).
Ming, 2026-12-10 (batch 2026-12-10-1): "duyệt hết, theo mặc định; cho merge SIM-182, 184, 185, 186". Plan approved (2026-12-10, batch 2026-12-10-1). Merge approved (2026-12-10, batch 2026-12-10-1).

## Handoff

### 2026-12-10 — claude — DONE (PR #392, batch 2026-12-10-1)
- Agent calls: 4 (planner×1 sonnet ~37k, implementer×1 default ~33k, reviewer×1 sonnet ~29k, security-ai-generated-code-auditor×1 ~35k; ~134k subagent tokens)
- Done: per-file limit and Drive large cap raised to 15 MB; copy and tests updated; review PASS attempt 1, no security blockers.
- In progress / next: CI, then merge under the batch rule (Medium, merge approved).
- Gotchas: production reverse proxy body limit must allow 15 MB (Ming check after merge).
