# SIM-099: Playwright end-to-end smoke suite in CI

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P3 |
| Size | M |
| Areas | architecture |
| Gate | none |
| Depends on | — |
| Needs Ming | M-118 |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | — |

> **Idea, parked.** Recorded from the 2026-12-02 brainstorm session; not to be built yet. Ming decides scope (M-118),
> then the ticket is refined (scope, acceptance criteria, possibly a split) before `/run`.

## Goal
A small Playwright suite checks the main flows (sign in with a test token, check in, request a seat, approve it) on every PR, so UI regressions are caught before Ming reviews.

## Scope reference
§10 Later candidates: Playwright e2e suite (D2: after the first phase). Needs Ming's decision (adds a dev dependency and CI time).

## Scope
- Playwright as a dev dependency, a few smoke specs against a local server + throwaway DB, a CI job.

## Out of scope
- Visual regression, cross-browser matrix, testing against the real Identity.

## Acceptance criteria
_Draft; refine after Ming's scope decision._
- [ ] `pnpm test:e2e` runs the suite locally against a seeded throwaway database.
- [ ] CI runs it on PRs (with --trace off) and fails on a broken flow.
- [ ] At least: sign in, check in/out, seat request + approval.

## Technical notes
- Identity sign-in must be stubbed with a test token; decide how without weakening auth in production builds.

## Test plan
- Unit: to define at refinement.
- Manual: to define at refinement.

## Notes / answers from Ming
- 2026-12-03 Ming (M-118): park it, keep P3.
—

## Handoff
- 2026-12-03 — claude — still parked (M-118 stays open).
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-118.
