
## Attempt 1

Regression tests written first. On the unfixed code 5 failed: `MusicPanel.test.tsx › dialog is wider than max-w-md…` and 4 in `LoungePanel.test.tsx › LoungePanelView queue search` (search field, no-match, remove/skip, two-line row).

### Files touched
- `src/lib/music/queue-filter.ts` (new), `queue-filter.test.ts` (new): pure filter with real indexes (plan).
- `src/ui/music/LoungePanel.tsx`: `queueSearch` prop, search field, filtered rows with real positions, no-match message, compact two-line row (`truncate` + `title=`), wrapper state.
- `src/ui/music/MusicPanel.tsx`: `lg:max-w-3xl` added, `max-w-md` and the calc width kept so phones are unchanged.
- `src/ui/copy/music.ts`: queueSearchLabel, queueSearchPlaceholder, queueNoMatch, queueFiltered.
- `LoungePanel.test.tsx`, `MusicPanel.test.tsx`: new cases; `queueSearch` added to `props()`.

### Existing tests adjusted (same files)
- uploader test: "Uploaded by" now appears twice per queue row (meta text and its `title`), count 4 -> 6.
- points-on test: `not.toContain("truncate")` now scoped to the part after `</ol>` (tabs), since queue rows use `truncate`.

### Checks
- format:check, typecheck, check:layers (2291 files, no violations): green.
- pnpm test: Test Files 901 passed | 1 skipped; Tests 9391 passed | 7 skipped.
- pnpm build and the local browser run at 1024+ px and 390 px: NOT run.

### Out-of-plan files
None.

### Follow-ups
- Visual check of the two-line row and the 768 px cap is still needed.

### Scope self-check
Only plan files touched; nothing committed.
