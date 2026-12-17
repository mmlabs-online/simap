## Attempt 1 — 2026-12-17

### Files touched
| File | Required because |
|---|---|
| src/ui/copy/points.ts | `pointsCopy.bulk` strings (D36) |
| src/ui/members/member-selection.ts (+test) | pure selection model (AC2) |
| src/ui/members/useBulkGrant.ts | page hook: preview, selection, dialog target |
| src/ui/members/BulkGrantBar.tsx | selection bar and `BulkControl` type (AC1, AC5) |
| src/ui/members/MembersView.tsx (+test) | checkbox column, header checkbox, bar, gated on `bulk` prop |
| src/ui/members/MembersPage.tsx | Admin + points-on gate, hook, dialog wiring |
| src/ui/points/bulk-grant-form.ts (+test) | body, confirm line, submitter, result view (AC3, AC4) |
| src/ui/points/BulkGrantDialog.tsx (+test) | form and result dialog |
| src/ui/points/points-member-api.ts (+test) | `bulkGrantPreview`, `bulkGrant` |
| src/ui/points/points-errors.ts (+test) | `bulkGrantErrorAction` |

### Tests added / changed
- member-selection.test.ts: isSelectable, toggleOne, headerState/toggleLoaded, reconcile/hiddenCount
- bulk-grant-form.test.ts: bulkConfirm, validation, toBulkGrantBody, createBulkSubmitter, bulkResultView
- BulkGrantDialog.test.tsx: form and result views
- MembersView.test.tsx: "MembersView bulk grant (PTS-15)" block
- points-errors.test.ts, points-member-api.test.ts: new cases

### Checks (actual output summary)
- typecheck: pass (tsc --noEmit, no errors)
- check:layers: 2509 files, no violations
- format:check: pass
- test: 992 files passed, 10439 tests passed, 7 skipped
- build: skipped (symlinked node_modules in this worktree; orchestrator builds elsewhere)

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Manual run at 390 px and keyboard-only check not done here (no browser).
- `createBulkSubmitter.submit` takes a builder `(requestId) => body` instead of a body without id (same behaviour as the plan).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see `git diff --stat` of the commit.
