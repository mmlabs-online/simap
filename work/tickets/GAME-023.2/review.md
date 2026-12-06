# Review — GAME-023.2: Wardrobe upload: preview uploaded items in the Items list

## Attempt 1 — 2026-12-06
Verdict: PASS

### Checks (run by reviewer)
Branch `ticket/GAME-023.2` at `e10e7aeb`, diff against `origin/main`.
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1633 files)
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, "check-layers: 1531 files, no violations"
- `pnpm test` — exit 0, Test Files 602 passed | 1 skipped (603); Tests 6047 passed | 7 skipped (6054). Matches impl-log.
- `pnpm build` — exit 0 (impl-log said "not run"; the reviewer ran it, green)
- `pnpm sprites:contact` — exit 0, 1218x23824 -> `.cache/sprites/contact.png`. Matches impl-log.
- `pnpm test:db` — CI-only; no DB or server change in this diff.

### Acceptance criteria
- [x] 1. Uploaded items preview from the Items list. Evidence: `characters-state.test.ts` › "canPreviewItem accepts uploaded rows; …" and › "sampleLook with an uploaded item and version 3 carries u-<id>-3 …"; `CharacterPreview.test.tsx` › "sheet null draws as before with a merged atlas"; `useItemSheet.test.ts` › "requests only the selected uploaded item" and › "layer only when ready". Wiring: `CharactersPage.tsx` uses `useItemSheet`, builds `merged = withSheets(atlas, [sheet.layer])` and draws `samplePreview(merged.manifest, …)`. The look key (`lookWithItem(…, version)`) and the layer key (`uploadedItemKey(id, version)`) both come from the same generation, so they match. All green. The manual `pnpm dev` check is not repeated here; Ming covers it on the deployed app (below).
- [x] 2. Loading and failed sheets show a busy / failed state, never the base look. Evidence: `CharacterPreview.test.tsx` › 'sheet "loading" shows aria-busy and no canvas', › 'sheet "failed" shows the failed caption and no canvas'; `item-sheet-state.test.ts` › "status by store state". In `CharactersPage.tsx`, `drawn` is null while `sheetWait` is set. `readItemSheet` maps a missing store entry (`get` → null) to "loading". So the first render after picking an item, and the first render after a generation bump, both show loading and never the base look.
- [x] 3. Builtin preview behaviour is unchanged. Evidence: `sheetTarget` returns null for builtin rows (`item-sheet-state.ts:9`), so status and layer are null, `merged === atlas` and `sheet={null}`. `CharacterPreview.test.tsx` › "sheet null draws as before" asserts the markup is identical. `useItemSheet.test.ts` › "a builtin item requests nothing; none requests nothing". The builtin `characters-state` cases and the parity test are green.
- [x] 4. Store rules (ticket test plan). Evidence: all 10 planned cases in `wardrobe-sheets.test.ts` are green: dedupe, ≤ 4 in flight, version gate, new version revokes the old URL, failure, failed stays failed, size mismatch, atomic publish, present cells, dispose. There is also an extra case: a late result of a replaced version is ignored and revoked. The 4 cases in `wardrobe-sheet-api.test.ts` are green.

Ming verification after merge (carry into the PR):
- On the deployed app, upload a real sheet, select it in the Items list and check that the preview shows it. Then replace the sheet and check that the preview changes without a page reload.

### Issues
None.

Scope: every changed source file is in the plan's file list. `ItemList.tsx` is untouched, as the plan expected. One file is outside the plan: `CharactersView.test.tsx`. impl-log justifies it: the existing case used an uploaded face row as the "not previewable" example, and that row is now previewable. The case now uses an uploaded headwear row without `hairMode`. This is a direct consequence of the planned `canPreviewItem` change. No High path is touched and there is no server change. The route keeps `Cache-Control: private, no-cache` with an ETag, so a refetch after a replace revalidates and does not serve the stale sheet.

### Rules (CLAUDE.md)
No violations found. R1: the new files are under `src/ui/**` and import only ui and `@/lib`, and `check:layers` is clean. R3: no config or secrets. R4: changes stay within the plan. R5: checks are green and the new logic has tests. D36: the new copy is in `src/ui/copy/characters.ts`.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- `useWardrobeSheets.ts` passes `decodeSheet` as `decodePixels`. `decodeSheet` resolves null when the canvas cannot be read (privacy-hardened browsers), and the store treats null as "failed". In those browsers every uploaded preview shows the failed caption, even though the sheet itself is valid. This follows the plan, but it may be worth a note or a softer caption later.
- `useItemSheet.ts`: `version` is in the `useMemo` deps but not used in the body. This is intentional and commented, and fine without ESLint.
- impl-log "Diff size: see commit": give a number next time.

### Follow-ups (out of scope)
- The store keeps sheets of previously selected items until unmount (impl-log). GAME-024 can call `drop(id)` or add an LRU.
- A retry action for a failed sheet. Today the only retry is a page reload, which is the plan's default (a).
