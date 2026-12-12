# SIM-211: AI dialog reload after a saved size: own test for the token check, and a manual "Reload room" that fails

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | ui |
| Gate | none |
| Depends on | SIM-208 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-12 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/459 |

## Goal
Close two gaps the SIM-208 review left as nits.
1. The sequencer in `src/ui/roomlayout/ai-run.ts` dispatches `failed(size_saved_reload_failed)` only while the run token is still current. No test proves that check on its own. The Close and size-edit race tests also pass without it, because the reducer rule drops the late failure anyway.
2. Suppose the user clicks the dialog's "Reload room" while the automatic reload after a saved size is still running, and that manual reload fails. Its result is discarded, so the dialog keeps the generic `size_unknown` copy. It does not show `size_saved_reload_failed`. The window is small, and this behaviour existed before SIM-208.

## Scope reference
Spec LAY-08; D196; SIM-208 review nits 1 and 2.

## Scope
- Add a test in `ai-run.test.ts` that fails if the token check is removed. For example, a reducer stub that would accept the late failure, or a new run started before the reload settles.
- The manual "Reload room" path (`LayoutAiDialog` → `onReload`) reports a failed manual reload the same way while the dialog is in step `size` with `size_unknown`. The planner decides whether to route the button through the sequencer or to ignore the click while the automatic reload runs (for example, disable it). Keep the narrower option if both work.

## Out of scope
- Retrying the reload automatically.
- Changing the size route, the copy wording or `useRoomLayout`.

## Acceptance criteria
- [ ] Removing the token check in `ai-run.ts` makes at least one test fail.
- [ ] A manual "Reload room" that fails during or after the automatic reload ends with `size_saved_reload_failed` (or the button is disabled while the automatic reload runs), never with a stale `size_unknown`.
- [ ] A manual reload that succeeds still remounts the editor, as today.
- [ ] All checks pass.

## Technical notes
- Files: `src/ui/roomlayout/{ai-run.ts,useLayoutAiRun.ts,LayoutAiDialog.tsx}`, maybe `src/lib/layout-editor/ai-dialog.ts`, plus tests.

## Test plan
- Unit: `ai-run.test.ts` (token check; manual reload during and after the automatic reload).
- Component: `LayoutAiDialog.test.tsx` if the button state changes.

## Notes / answers from Ming
- Plan approved (2026-12-12, batch 2026-12-12-2): defaults accepted (D197).
- Merge approved (2026-12-12, batch 2026-12-12-2).

## Handoff
- 2026-12-12 — claude — BACKLOG; created from the batch 2026-12-12-1 follow-ups (Ming: "tạo ticket cho mấy follow-up đó luôn").
- 2026-12-12 — claude (batch 2026-12-12-2) — PLANNING → IN_PROGRESS → REVIEW → DONE. The dialog's manual "Reload room" goes through a new sequencer `runReload`; a failed manual reload maps to `size_saved_reload_failed` (step `size` with `size_unknown`, token current). A new test pins the token check in `runConfirm` (fails when removed). Out of plan: one line `reload: noop` in `LayoutAiDialog.test.tsx` (typecheck). Review PASS on attempt 1. Nit: the token check inside `runReload` has no own test. No security audit (no trigger path). Agent calls: planner 1 (sonnet), implementer 1, reviewer 1. Merge approved (D197).
- 2026-12-12 — claude — DONE → MERGED. PR #459 squash-merged by agent (batch 2026-12-12-2, medium, Merge approved D197). CI needed one re-run: unrelated EXPLAIN plan test in `ranking.db.test.ts`.
