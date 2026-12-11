# SIM-206: Record `lease_lost` when an AI generate run loses its lease

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | api |
| Gate | none |
| Depends on | SIM-119.4b |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-11 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/452 |

## Goal
Audit and run rows should tell a lost lease apart from a real deadline. Today a failed lease renewal during generate is recorded as degraded `deadline`.

## Scope reference
Spec LAY-08; D114 (one run per room, best effort); SIM-119.4b review nit 3 and security follow-up.

## Scope
- In `src/server/layout-ai/generate.ts`, when `renewLease` returns false, finish with degraded reason `lease_lost` instead of `deadline`. The draft is still returned (D114, best effort).
- Add `lease_lost` to `AI_DEGRADED` (`src/lib/layout-ai/api.ts`) and its reader, and to the dialog notes copy if the dialog shows the degraded reason.

## Out of scope
- Refusing the run when the lease is lost.
- Changing the lease TTL or renewal points.

## Acceptance criteria
- [ ] A generate whose lease renewal returns false records the run as `ok` with reason `lease_lost`, the response has `degraded: "lease_lost"`, and audit `meta.code` is `lease_lost`.
- [ ] A real deadline is still recorded as `deadline`.
- [ ] `readAiGenerateResponse` accepts `lease_lost`, and the slice A dialog handles it (note copy, or the same handling as `deadline`).
- [ ] All checks pass.

## Technical notes
- First check whether `ai_layout_runs.reason` has a check constraint on values. If it does, this needs a migration (a High path; the Gate becomes `plan-approval`).
- Files: `src/server/layout-ai/generate.ts`, `src/lib/layout-ai/api.ts`, maybe `src/lib/layout-editor/ai-dialog.ts` and `src/ui/copy/layout-ai.ts`, plus tests.

## Test plan
- Unit: `generate.test.ts` with a `renewLease` fake returning false, and with a real deadline.
- Unit: the reader and the dialog note.

## Notes / answers from Ming
- Plan approved (2026-12-11, batch 2026-12-11-3): defaults accepted (D195).
- Merge approved (2026-12-11, batch 2026-12-11-3).

## Handoff
- 2026-12-11 — claude — BACKLOG; created from the batch 2026-12-11-2 follow-ups (Ming: "tạo ticket cho 4 mục đó luôn").
- 2026-12-11 — claude (batch 2026-12-11-3) — DONE. A failed lease renewal during generate now records degraded `lease_lost` (no migration); the reader and the dialog note cover it. Review PASS on the first pass; security found no 🔴, one optional 🟡 (existing behaviour). Agent calls: planner 1, implementer 1, reviewer 1, security 1 (fast lane). Tier medium, merge approved (D195).
