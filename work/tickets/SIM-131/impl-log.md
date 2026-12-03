## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| `src/lib/checkin-panel-width.ts` | New pure bounds / clamp / key helpers (plan) |
| `src/lib/checkin-panel-width.test.ts` | Unit tests for the helpers (R5) |
| `src/ui/checkin/PanelSplitter.tsx` | New handle: separator ARIA, pointer capture drag, keyboard |
| `src/ui/checkin/CheckinView.tsx` | Width state, resize re-clamp, CSS variable grid column, handle in map column (room state) |
| `src/ui/checkin/CheckinView.test.tsx` | Grid-class assertion updated; splitter markup test added |
| `src/ui/copy/checkin.ts` | `panelSplitter.label` copy (D36) |

### Tests added / changed
- `checkin-panel-width.test.ts › panelMaxPx`, `› clampPanelWidth` (incl. shrink cases), `› panelWidthForKey`
- `CheckinView.test.tsx › splitter: ...` (new); `› lg grid` updated to `lg:grid-cols-[var(--checkin-panel)_minmax(0,1fr)]`

### Checks (actual output summary)
- typecheck: exit 0; check:layers: "1395 files, no violations"
- format:check: "All matched files use the correct format."
- test: "Test Files 542 passed | 1 skipped; Tests 5402 passed | 7 skipped"
- build: exit 0

### Out-of-plan files
None. Deviation: the grid column is `var(--checkin-panel)` without the `,300px` fallback from the plan, because `scripts/check-tokens` rejects arbitrary px values. The variable is always set inline on the root, so the fallback was unneeded.

### Follow-ups (noticed, not done)
- Persisting the panel width (out of scope per ticket).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +190 / -4 lines (including tests)
