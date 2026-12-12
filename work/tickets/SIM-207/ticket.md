# SIM-207: Record `lease_lost` when the round-0 fallback renew fails

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | S |
| Areas | api |
| Gate | none |
| Depends on | SIM-206 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-11 |
| Claimed by | claude@2026-12-12T00:10Z |
| PR | — |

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
