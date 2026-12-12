# SIM-212: Own test for the token check in the AI dialog's manual reload (runReload)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | XS |
| Areas | ui |
| Gate | none |
| Depends on | SIM-211 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-12 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/462 |

## Goal
Pin the token check inside `runReload` (`src/ui/roomlayout/ai-run.ts`, the `token === d.lock.token` condition near line 206) with a test of its own. Today all 31 tests in `ai-run.test.ts` still pass when the check is removed. The Close test moves the dialog out of step `size`, so the reducer drops the late failure anyway. This is the same gap SIM-211 closed for `runConfirm` (SIM-211 review nit).

## Scope reference
D197; SIM-211 review nit.

## Scope
- Add one test in `src/ui/roomlayout/ai-run.test.ts`. A manual reload is in flight, then the run token changes while the dialog stays in step `size` with `size_unknown`. The test bumps `h.lock.token` without a dispatch, the same pattern SIM-211 used. Then the reload fails, and the test expects no `size_saved_reload_failed`.

## Out of scope
- Any change to `ai-run.ts` or other product code.

## Acceptance criteria
- [ ] Removing `&& token === d.lock.token` from `runReload` makes the new test fail. Restoring it makes all tests pass (record in impl-log).
- [ ] All checks pass.

## Technical notes
- Files: `src/ui/roomlayout/ai-run.test.ts` only.

## Test plan
- Unit: the new test, plus the mutation check above.

## Notes / answers from Ming
- Plan approved (2026-12-12, batch 2026-12-12-3): defaults accepted (D198).
- Merge approved (2026-12-12, batch 2026-12-12-3).

## Handoff
- 2026-12-12 — claude — BACKLOG; created from the batch 2026-12-12-2 follow-ups (Ming: "tạo ticket cho mấy follow-up đó luôn").
- 2026-12-12 — claude (batch 2026-12-12-3) — PLANNING → IN_PROGRESS → REVIEW → DONE. One test in `ai-run.test.ts` pins the token check in `runReload` (fails when the check is removed). Review PASS on attempt 1. No security audit (no trigger path). Agent calls: planner 1 (sonnet), implementer 1, reviewer 1 (sonnet). Merge approved (D198).
- 2026-12-12 — claude — DONE → MERGED. PR #462 squash-merged by agent (batch 2026-12-12-3; real tier low; merged on Ming's explicit "cho merge cả 2", D198).
