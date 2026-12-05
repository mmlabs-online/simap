
## Attempt 1

### Files touched
- `src/ui/characters/useLoaded.ts` (new), `useCharacterOptions.ts`: generic hook, options hook is a thin wrapper. Required by the second GET.
- `src/ui/characters/wardrobe-api.ts` (new) + `wardrobe-api.test.ts`: load, patchItem, reorderItems. Required to persist changes.
- `src/ui/characters/test-wardrobe.ts` (new): fixtures for state and view tests.
- `src/ui/characters/characters-state.ts` (+ test): `itemsOf`, `canPreviewItem`, `lookWithItem`, `itemErrorMessage`, `settleItem`, types `ItemEditing`/`ItemError`; `sampleLook` 4th param; `counts` and `hiddenToggle` params widened structurally (`{hidden: boolean}`), no behaviour change.
- `src/ui/characters/ItemList.tsx` (new): one slot list. `CharactersView.tsx` (+ test): `items` prop and Items section with its own loading/error. `CharactersPage.tsx`: items load, `writeItem` (shared `busy` lock), handlers, preview pick. `src/ui/copy/characters.ts`: `items` block.

### Tests added
State (items, parity vs `characterOfStored` for all bundled items), wardrobe-api, view (forbidden, order, loading/error, rows, move, preview, rename, errors, busy). Existing view test counts updated (h2 3, h3 9).

### Checks
- format:check: all files correct format. typecheck: clean. check:layers: 1419 files, no violations. build: ok.
- test: `1 failed | 5540 passed | 7 skipped`; the one failure is the known `scripts/sprites/contact-sheet.test.ts` CLI test (5000ms timeout), untouched.

### Deviations
- Item handlers live in `ItemsViewProps.handlers` (with `onRetry`), not in `CharactersHandlers`; they take the item only (it carries its slot).
- `settleItem` returns the existing `Settled` type. Starting a rename of an item clears a colour rename and vice versa; any write clears both error states (small additions for consistent single-edit UI).
- Parity test builds the base look with `characterOfStored` (no item) rather than `sampleLook`.

### Out-of-plan files
None.

### Follow-ups
- Manual checks (no jsdom): canvas drawing of the picked item, focus restore after an item move, Enter/Escape in the rename form.
- Scope self-check: no server, API, migration, dependency, nav or route change; no upload.

## Attempt 2

Fixes review Attempt 1, Issue 1 and both nits.
- `src/ui/characters/CharactersPage.tsx`: removed `!itemsData` from the focus-restore guard (dependency array unchanged).
- `src/ui/characters/wardrobe-api.ts`: `call` returns `internal` when the keyed field is missing (so `reorderItems` validates `items`).
- `CharactersView.tsx` nit not applied: narrowing is lost inside the `.map` closure (TS2345), so the `!` stays.
- Manual checks added: items load error (or still loading), move a colour, focus lands on the moved row; a later Items Retry does not move focus.
- Checks: format:check ok; typecheck clean; check:layers 1419 files, no violations; build ok; test `1 failed | 5540 passed | 7 skipped` (only the known `contact-sheet.test.ts` CLI timeout).
