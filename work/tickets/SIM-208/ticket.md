# SIM-208: AI dialog says "size saved, could not refresh" when the room reload fails

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | BUG-028 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-11 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/457 |

## Goal
When a new room size is saved but the room reload that follows fails, tell the user exactly that. Since BUG-028 the dialog leaves "Saving size" and shows the generic `size_unknown` copy ("Reload room"). Two gaps remain:
- `onReload` is `() => void`, so the dialog cannot know whether the reload worked.
- The copy does not say that the size was saved.

## Scope reference
Spec LAY-08; D195; BUG-028 follow-ups.

## Scope
- `onReload` (`src/ui/roomlayout/LayoutEditor.tsx`, `useLayoutAiRun.ts`, `ai-run.ts`, and the page that passes it) reports success or failure, for example by returning `Promise<boolean>`.
- `ai-run.ts`:
  - After a saved size, a reload that succeeds continues as today.
  - A reload that fails dispatches `failed` with a dedicated code, for example `size_saved_reload_failed`.
- `src/ui/copy/layout-ai.ts` gets dedicated copy. Draft: "The new room size was saved, but the room could not be refreshed. Reload the room to continue." It keeps the "Reload room" action and a working Close.

## Out of scope
- Retrying the reload automatically.
- Changing the size route or its errors.

## Acceptance criteria
- [ ] Size saved and reload fails: the dialog shows the new copy with "Reload room" and Close. It is never stuck on "Saving size".
- [ ] Size saved and reload succeeds: unchanged.
- [ ] Other `onReload` callers (the reload at `ai-run.ts` near line 180, `SaveErrorBanner`) keep working.
- [ ] The copy is in `src/ui/copy/layout-ai.ts` (D36).
- [ ] All checks pass.

## Technical notes
- `onReload` comes from the room layout page. Check how it reloads (router refresh, or refetch) and what failure it can actually observe. If it cannot observe one, the plan says so and keeps the copy change only.
- Files: `src/ui/roomlayout/{ai-run.ts,useLayoutAiRun.ts,LayoutEditor.tsx}`, the page under `src/app/**`, `src/lib/layout-editor/ai-dialog.ts` if it maps codes, `src/ui/copy/layout-ai.ts`, plus tests.

## Test plan
- Unit: `ai-run.test.ts`. Cover a reload that resolves false or throws after a saved size, and a reload that succeeds.
- Unit: the dialog's error mapping for the new code.

## Notes / answers from Ming
- Plan approved (2026-12-12, batch 2026-12-12-1): defaults accepted (D196).
- Merge approved (2026-12-12, batch 2026-12-12-1).

## Handoff
- 2026-12-11 — claude — BACKLOG; created from the batch 2026-12-11-3 follow-ups (Ming: "tạo ticket cho mấy follow-up đó luôn").
- 2026-12-12 — claude (batch 2026-12-12-1) — PLANNING → IN_PROGRESS → REVIEW → DONE. `useRoomLayout.reload` returns `Promise<boolean>` up to `onReload`; after a saved size the dialog leaves "Saving size" first, then a failed reload shows `size_saved_reload_failed` (narrow reducer rule in step `size`). Review PASS on attempt 1 (3 new tests fail on old code). No security audit (no trigger path). Nits: the token check in ai-run has no own test; a manual "Reload room" during the first reload keeps generic copy (pre-existing). Agent calls: planner 1 (sonnet), implementer 1, reviewer 1. Merge approved (D196).
- 2026-12-12 — claude — DONE → MERGED. PR #457 merged by Ming (batch 2026-12-12-1, medium).
