
## Attempt 1

### Files touched
- `src/ui/roomlayout/Palette.tsx` - new `FixturePreview` (ItemSwatch from the `previewItems` row with `builtinKey === entry.sprite`, else an empty `size-6` slot), rendered for non-seat entries. Required: root cause.
- `src/ui/roomlayout/Palette.test.tsx` - 3 new tests. Required: regression test.

### Regression test
Written first. Before the fix, "fixture row with a catalog row renders an ItemSwatch preview" and "fixture row without art renders the empty slot" FAILED (2 failed, 6 passed); the seat-row test passed (unchanged behaviour). After the fix all pass.

### Checks
- pnpm typecheck: exit 0; pnpm check:layers: "2289 files, no violations"; pnpm format:check: all files correct.
- pnpm test: after the fix, 1 existing test failed (below); after adjusting it, `pnpm test src/ui/roomlayout` = 33 files / 382 tests passed. Earlier full run: 899 files passed, only that one failed.

### Out-of-plan files
- `src/ui/roomlayout/LayoutEditorViews.test.tsx` line 316: regex `>Cây xanh` assumed the name directly follows the button tag; now an empty preview span precedes it. Allowed an optional `<span ...></span>` before the name. Needed for green checks.

### Follow-ups
None.

### Scope self-check
Only plan files plus the one stale assertion above. ItemSwatch.tsx and LayoutEditor.tsx unchanged. Not committed (per orchestrator).
