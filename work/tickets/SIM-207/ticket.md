# SIM-207: Record `lease_lost` when the round-0 fallback renew fails

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | api |
| Gate | none |
| Depends on | SIM-206 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-11 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/455 |

## Goal
Make a lost lease visible on every renew point of an AI generate run. SIM-206 records `lease_lost` when the renew in the repair loop fails. The round-0 fallback (the retry without enum constraints after a provider `bad_request`) still treats a failed renew as "no retry". The run then fails with the first error, and nothing says the lease was lost.

## Scope reference
Spec LAY-08; D114 (one run per room, best effort); D195; SIM-206 follow-up.

## Scope
- In `src/server/layout-ai/generate.ts` (round 0, around `(await renew())` in the fallback condition), tell a lost lease apart from "no time left".
  - When the renew returns false, the run ends as it does today (the first call's failure).
  - The run row and the audit `meta` carry the reason `lease_lost`.

## Out of scope
- Retrying without a lease.
- Changing lease TTL or renew points.
- Any UI change. No draft exists on this path, so the dialog shows the same error as today.

## Acceptance criteria
- [ ] Round 0 gets a provider `bad_request` and the renew returns false: no second provider call is made. The run row's reason and the audit `meta.code` are `lease_lost`. The HTTP response stays as today.
- [ ] Round 0 with `bad_request` and a successful renew still retries without enums (existing tests).
- [ ] All checks pass.

## Technical notes
- SIM-206 found no check constraint on `ai_layout_runs.reason`, so no migration is needed. Re-check this in the plan.
- Files: `src/server/layout-ai/generate.ts`, `generate.test.ts`.

## Test plan
- Unit: `generate.test.ts`. A first call returns `bad_request` and the `renewLease` fake returns false. Assert one provider call, the run record reason and the audit code.

## Notes / answers from Ming
- Plan approved (2026-12-12, batch 2026-12-12-1): defaults accepted (D196).
- Merge approved (2026-12-12, batch 2026-12-12-1).

## Handoff
- 2026-12-11 — claude — BACKLOG; created from the batch 2026-12-11-3 follow-ups (Ming: "tạo ticket cho mấy follow-up đó luôn").
- 2026-12-12 — claude (batch 2026-12-12-1) — PLANNING → IN_PROGRESS → REVIEW → DONE. A failed round-0 fallback renewal now makes no second provider call and records `provider_error` / `lease_lost`; response unchanged (502 `ai_unavailable`). Review PASS on attempt 1 (new test fails on the old code); security: no 🔴/🟡. Agent calls: planner 1 (sonnet), implementer 1, reviewer 1 (sonnet), security 1 (sonnet). Merge approved (D196).
- 2026-12-12 — claude — DONE → MERGED. PR #455 squash-merged by agent (batch 2026-12-12-1, medium, Merge approved D196).
