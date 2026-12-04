## Attempt 1 — 2026-12-04

Commit order as planned: part A `beaa9cbc` (nav, route, lists, every edit, `last_option`), then part B `40f61b68` (preview).

### Files touched
| File | Required because |
|---|---|
| `src/app/(app)/characters/page.tsx` | A. Route `/characters`. |
| `src/ui/index.ts` | A. Pages import only `@/ui` (R1). |
| `src/lib/nav.ts` | A. Admin nav entry (`palette`). |
| `src/lib/nav.test.ts` | A. Count 13, rail order, `characters is admin only`. |
| `src/ui/copy/shell.ts` | A. Nav label (`satisfies Record<NavId, string>`). |
| `src/ui/AppShellView.test.tsx` | A. Exact href list, 12 links. |
| `src/lib/icons.ts` | A. `arrow_downward`, `arrow_upward` for the move buttons. |
| `src/ui/copy/characters.ts` | A (B adds `draftName`). D36 copy file. |
| `src/ui/characters/characters-api.ts` (+ test) | A. Persisting changes. Also exports `WriteRun`. |
| `src/ui/characters/characters-state.ts` (+ test) | A: guard, lists, move, hex, plans, errors, selection. B: `sampleLook`, `samplePreview`. |
| `src/ui/characters/test-options.ts` | A. Fixture builders (hexes are generated so the token guard passes). |
| `src/ui/characters/useCharacterOptions.ts` | A. `useList`-style hook for the object DTO. |
| `src/ui/characters/CharactersPage.tsx` | A: guard, container, writes, focus restore. B: atlas, view, preview wiring. |
| `src/ui/characters/CharactersView.tsx` (+ test) | A. Pure page view. |
| `src/ui/characters/OptionList.tsx` | A. One list with rows, rename, add. |
| `src/ui/characters/AddColourForm.tsx` (+ test) | A. Inline add with derived tone chips (`ToneChips` is exported from here). |
| `src/ui/characters/CharacterPreview.tsx` (+ test) | B. Preview stage. |
| `src/ui/portal/PreviewCanvas.tsx` | B. Draw loop extracted from `LookPreview`. |
| `src/ui/portal/LookPreview.tsx` | B. Body now renders `PreviewCanvas`; props and markup unchanged. |
| `src/ui/portal/pixel-look-preview.ts` (+ test) | B. `previewOpsOfLook`; `previewOps` delegates; `Boxed` is now exported. |

### Tests added / changed
- `characters-state.test.ts`: canManageCharacters, listOf/counts, isLastVisible, hiddenToggle, moveId, hexInput, renamePlan, addPlan, errorMessage, settleOption, defaultSelection, sampleLook (incl. after reload), samplePreview.
- `characters-api.test.ts`: load (ok, internal, error code), createColour, patchColour/patchHairStyle, last_option, reorder both, ApiAccessError.
- `CharactersView.test.tsx`: forbidden, loading/error, ready layout, rows, move buttons, last visible hint, row and list errors, Preview aria-pressed, Add controls and cap, inline rename, busy, clean kit.
- `AddColourForm.test.tsx`, `CharacterPreview.test.tsx`.
- `pixel-look-preview.test.ts › previewOpsOfLook` (3 cases); existing `previewOps` and `LookStage.test.tsx` pass unchanged.
- `nav.test.ts`, `AppShellView.test.tsx` updated.

### Checks (actual output summary)
- typecheck: pass (route types generated, no `tsc` errors).
- check:layers: `check-layers: 1383 files, no violations`.
- format:check: `All matched files use the correct format.`
- test: `Test Files 545 passed | 1 skipped (546)`, `Tests 5437 passed | 7 skipped (5444)` (includes the token guard and the no-literals scan).
- build: exit 0; `ƒ /characters` listed.

### Out-of-plan files
None. Deviations inside planned files:
- The plan's file list is unchanged, but two repo guards forced small choices: the no-literals scan rejects TS generics in `.tsx` (so `WriteRun` and `WriteOutcome` are named types), and the token guard rejects hex literals and `[..rem]` values (the grid is `lg:grid-cols-3` with a 2-column list and a 1-column preview instead of a 20rem column; hexError copy says `#rrggbb`).
- `OptionList` and `AddColourForm` take selection and draft state through props; the per-row Preview toggles and selection state shipped in part A (the preview slot is empty until part B).

### Follow-ups (noticed, not done)
- No `avatar.pants.*` frames in the atlas: the sample is drawn without pants and says so (assumption 4); the pants art ticket removes the note automatically.
- Hair-style head thumbnail per row (assumption 6).
- Manual checks (node env, no jsdom): canvas drawing, focus restore after a move, Enter and Escape in the inline forms, last-visible refusal end to end.
- Screenshot not taken: an Admin session needs `pnpm dev:token`, which signs in to Identity with real credentials, and a local database; neither is available here.

### Scope self-check
- Could the diff be smaller? No: the file list is the plan's; no extra files.
- Diff size: see `git diff --shortstat origin/feature/change-game-ui..HEAD` (about +3,000 lines including tests).
