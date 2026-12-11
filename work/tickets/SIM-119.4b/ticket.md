# SIM-119.4b: AI layout generate route with repair loop, deadline and degrade-to-last-compile

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | M |
| Areas | api, security |
| Gate | plan-approval |
| Depends on | SIM-119.4, SIM-119.3b |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-11 |
| Claimed by | claude@2026-12-11T09:14Z |
| PR | — |

## Goal
Admins get an unsaved AI-generated draft layout for a room, after the size step, with up to two repair rounds and
"Another option". Split from SIM-119.4 (slice B of its plan, batch 2026-12-11-1).

## Scope reference
`docs/spec-v1.md` LAY-08; D110, D113–D115, D190; SIM-119.4 `plan.md` → `## Slice B contract (SIM-119.4b)`.

## Scope
- `POST /api/rooms/[id]/layout/ai/generate` `{runId, tried?}` → `AiGenerateResponse` (`{runId, baseVersion, grid, repairRounds, degraded, layout}`).
- `LayoutAi.generatePlan` and the layout prompt prose.
- The repair loop over the SIM-119.3b `startRepair`/`repairStep`/`finishRepair`, under a total deadline with `req.signal`.
- The `{enums:false}` fallback on `ai_unavailable`/`bad_request`.
- Degrade to the last compile, with outcome `ok` and `degraded` set.
- Run and audit rows for the layout step, written under the SIM-119.4 lease.

## Out of scope
- The size step, the lease table, the migration and the PUT size route (SIM-119.4).
- The editor dialog (SIM-119.5).

## Acceptance criteria
- [ ] As in the SIM-119.4 plan `## Slice B contract`: SIM-119.4 AC3, plus AC4/AC5 for the layout step.
- [ ] Nothing is written to rooms, seats or fixtures.
- [ ] No transaction is held across a provider call.
- [ ] No 401/403 is returned except by `withAuth` (R7).

## Technical notes
- Needs an optional `reason` on the `AiResult` failure branch (SIM-119.2), so the `bad_request` fallback can be detected.
- The total deadline depends on Ming's answer about the production proxy timeout (SIM-119.4 Q2).

## Test plan
- Handler tests with a fake `LayoutAi` and a fake clock: repair rounds, deadline degrade, abort still records and releases the lease, an invalid `runId` returns 422.
- DB test: generate leaves the layout untouched.

## Notes / answers from Ming

- Plan approved (2026-12-11, batch 2026-12-11-2): defaults 1–6 accepted (D194).
- Merge approved (2026-12-11, batch 2026-12-11-2).

## Handoff
- 2026-12-11 — claude — BACKLOG; created from the SIM-119.4 split (batch 2026-12-11-1).
