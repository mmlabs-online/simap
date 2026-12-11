# BUG-028: AI dialog stays stuck on "Saving size" when the room reload after a saved size fails

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S3 |
| Priority | P3 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Found in | local (SIM-119.5b review, 2026-12-11) |
| Introduced in | SIM-119.5b (#451) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-11 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/453 |

## Report
Found by the SIM-119.5b reviewer, not by Ming (2026-12-11). If a confirmed room size is saved but the editor cannot apply it locally (`planSizeSaved` → `reload`), the dialog calls `onReload()` and waits for the editor to remount. If that room reload fails and the page keeps the old view, the editor never remounts. The dialog then stays on "Saving size" with Cancel and Esc disabled until a browser reload.

## Environment
- Layout editor, "Generate with AI" dialog, desktop browser.

## Steps to reproduce
1. Open the AI dialog on a room. Check a description and get a size.
2. Make the size save succeed but return a size the editor cannot apply locally, so `planSizeSaved` returns `reload`.
3. Make the room reload request fail (e.g. a network error) so the page keeps the old view.

## Expected
- The dialog leaves the "Saving size" step and shows an error with "Reload room" and a working Close.

## Actual
- The dialog stays on "Saving size". Cancel and Esc are disabled until the browser is reloaded.

## Root cause
**Suspected:** `src/ui/roomlayout/ai-run.ts:95-97` calls `onReload()` and leaves the dialog state in `confirming`. `useRoomLayout.ts:36-44` keeps the old view when the reload fails, so the editor (and the dialog) never remounts.

## Scope
- Fix the cause above. For example, dispatch `failed(size_unknown)` (reloadable) before or after calling `onReload()`, so the dialog leaves `confirming`.

## Out of scope
- Other AI dialog behaviour.

## Acceptance criteria
- [ ] A regression test in `src/ui/roomlayout/ai-run.test.ts` shows that after a `reload` plan the dialog leaves `confirming` (fails on `main` before the fix).
- [ ] The dialog shows the "Reload room" error and Close works when the reload does not remount the editor.
- [ ] All checks pass.

## Technical notes
- Files: `src/ui/roomlayout/ai-run.ts` and its test, maybe `useLayoutAiRun.ts`.
- Test level: the unit test on the pure sequencer.

## Notes / answers from Ming
- Plan approved (2026-12-11, batch 2026-12-11-3): defaults accepted (D195).
- Merge approved (2026-12-11, batch 2026-12-11-3).

## Handoff
- 2026-12-11 — claude — BACKLOG; created from the batch 2026-12-11-2 follow-ups (Ming: "tạo ticket cho 4 mục đó luôn").
- 2026-12-11 — claude (batch 2026-12-11-3) — DONE. After a saved size that needs a room reload, `runConfirm` dispatches `failed(size_unknown)` before `onReload()`, so the dialog leaves "Saving size" (`ai-run.ts:96-97`). The regression test fails 2/18 on main and passes 18/18 with the fix. Review PASS. Agent calls: planner 1, implementer 1, reviewer 1 (fast lane). Tier medium, merge approved (D195). Follow-ups: dedicated "saved, could not refresh" copy; `onReload` reporting failure.
- 2026-12-11 — claude — DONE → MERGED. PR #453 squash-merged by agent (batch 2026-12-11-3, medium, Merge approved D195).
