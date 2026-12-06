# Review — GAME-023.1

## Attempt 1 — 2026-12-06
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck`: exit 0. `pnpm check:layers`: exit 0, "check-layers: 1522 files, no violations".
- `pnpm test`: exit 1, "Tests 1 failed | 6020 passed | 7 skipped (6028)". The failure is
  `scripts/sprites/contact-sheet.test.ts > contact sheet > CLI renders the committed atlas into --out`:
  "sprites:contact: Cannot find package '@/lib' imported from /home/user/simap/src/lib/sprites/wardrobe.ts".
  **This branch causes it; it is not the known flake** (see Issue 1).
- `pnpm build`: exit 0.
- `pnpm test:db`: CI-only, and the diff touches no DB code.

### Acceptance criteria
- [x] AC 1: the dialog shows the item on the sample character in every template pose and direction at 1x and 2x.
  Evidence: `pixel-look-preview.test.ts › wornGrid: 4 x 7 cells in WORN_DIRS x WORN_POSES order, one shared box, walk
  frames 0-3, type frame 1` and `› a missing frame gives a null cell …`; `wardrobe-sheet-frames.test.ts` (top, outfit
  and headwear geometry, resolve integration); `WornGrid.test.tsx › ready: two tables (1x, 2x), 4 rows x 7 columns …`;
  `ItemUploadDialog.test.tsx › a ready file shows the worn grid …`; `wardrobe-upload.test.ts › draftPreview` (3 cases).
  All pass. The wiring is at `src/ui/characters/CharactersPage.tsx:243-247` and `ItemUploadDialog.tsx:148-156`.
  I did not run the manual `pnpm dev` check. The implementer did not run it either (impl-log follow-ups).
- [ ] AC 2: uploaded items preview from the Items list. **Deferred to GAME-023.2** by the approved split (W-A). It is
  not verified in this PR, and `canPreviewItem` is unchanged (`characters-state.ts:245-246`). GAME-023.2 is on the board.
- [x] AC 3: builtin preview behaviour is unchanged. Evidence: no existing test assertion was edited (the only removed
  lines in the test diff are import lines that were rewritten). The existing `characters-state`, `pixel-look-preview`,
  `paint`, `PreviewCanvas`, `CharacterPreview` and `LookGrid` tests pass. The new `paint.test.ts › atlas without
  sources draws from atlas.image and caches per image as before` passes. `previewItemKey` returns `builtinKey` when it is
  set (`characters-state.ts:249-250`), and `sampleLook` still gates on `canPreviewItem` (`characters-state.ts:215`).
- Ming verification after merge (for the PR): upload a real top and a real headwear sheet on the deployed app, and
  check every cell at 1x and 2x.

### Issues
#### Issue 1 — 🔴 blocker — regression in the sprite tooling (`pnpm sprites:contact`) and a red test
- **Where**: `src/lib/sprites/wardrobe.ts:3` (`import { isCanonicalUuid } from "@/lib/validate/uuid";`), which only
  `parseUploadedItemKey` (`wardrobe.ts:101-106`) uses.
- **Expected**: `wardrobe.ts` stays loadable by plain Node type stripping. `scripts/sprites/contact-sheet.mjs:215-221`
  imports `src/lib/sprites/wardrobe.ts` directly with `node --experimental-strip-types`. There is no loader, so neither
  the `@/` alias nor an extensionless relative value import resolves there. On `origin/main` the file has only a
  type-only import (stripped at run time).
- **Actual**: the import is a runtime one. Every run fails the same way on HEAD (I ran it twice):
  `node --experimental-strip-types --disable-warning=ExperimentalWarning scripts/sprites/contact-sheet.mjs --out …`
  gives "Cannot find package '@/lib' imported from …/src/lib/sprites/wardrobe.ts" with exit 1. The same command on an
  `origin/main` copy (`git archive origin/main src/lib scripts public/sprites package.json`) gives "sprites:contact:
  1218x23824 -> …" with exit 0. So `pnpm sprites:contact` (art tooling, style guide §8b) is broken, and the
  contact-sheet test is red because of this branch. impl-log's "known flake" is wrong, and that mismatch is itself a
  blocker.
- **Fix instruction**: keep `src/lib/sprites/wardrobe.ts` free of runtime imports. Pick one of these:
  - (a) Move `UPLOADED_KEY` and `parseUploadedItemKey` into a new pure lib file, for example
    `src/lib/sprites/uploaded-item-key.ts`, that imports `isCanonicalUuid`. Update the import in `wardrobe.test.ts` and
    list the new file under *Out-of-plan files*.
  - (b) Check the UUID inline in `wardrobe.ts` without importing (for example, a local copy of the canonical regex with
    a comment that points to `src/lib/validate/uuid.ts`).

  `uploadedItemKey` and `DRAFT_SHEET_ID` can stay in `wardrobe.ts`. Then re-run
  `pnpm sprites:contact --out "${TMPDIR:-/tmp}/c.png"` and `pnpm test`, and record the real results in impl-log. The
  contact-sheet test must pass. If it still fails, record its actual error rather than calling it a flake.

### Rules (CLAUDE.md)
- R5: no PASS without green checks; `pnpm test` is red (Issue 1).
- R1: no violations (`check:layers` is clean; ui imports only lib, ui and portal; lib imports only lib).
- R3 and R4: no violations. Every changed file is in the plan's file list. The two deviations (the 4th argument
  `atlasFailed` of `useWornPreview`, and the `label` on decorative cells) are justified in impl-log.
- No High path is changed.

### Blockers from review agents
None. No review trigger matches the changed paths.

### Nits (do not block)
- `useWornPreview.ts:34`: `draft` is recomputed for every `form` change, including each keystroke in the name field.
  Each recompute rescans the pixels in `presentCells`, and the `merged` and `grid` memos then rebuild the whole merged
  atlas (a copy of every office frame) and the 28-cell grid. It is cheap enough now. Memoising on
  `[form.file, form.slot, form.recolourable, form.hairMode]` would avoid it.
- `wardrobe-sheet-frames.test.ts` resolve integration: the plan says "flipped at dx 0", but the test checks only `key`
  and `flip`, not `dx`.
- `src/ui/copy/characters.ts`: `worn.unavailable` and `worn.failed` have the same text. This is noted in impl-log and
  is fine.
- `ticket.md` still shows `Attempts | 0`. That is the orchestrator's bookkeeping.

### Follow-ups (out of scope)
- The contact-sheet CLI test is the only guard that keeps `src/lib/sprites/{character,palette,wardrobe}.ts` runnable
  under plain Node. A short comment in those files ("loaded by scripts/sprites/contact-sheet.mjs under
  --experimental-strip-types: type-only imports only") would stop this from happening again.

## Attempt 2 — 2026-12-06
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "Finished in 134ms on 1624 files" (no format errors).
- `pnpm typecheck`: exit 0, "Types generated successfully", tsc clean. `pnpm check:layers`: exit 0,
  "check-layers: 1522 files, no violations".
- `pnpm test`: exit 0, "Test Files 598 passed | 1 skipped (599)", "Tests 6021 passed | 7 skipped (6028)". This includes
  `scripts/sprites/contact-sheet.test.ts`, which failed in Attempt 1.
- `pnpm build`: exit 0.
- `pnpm sprites:contact`: exit 0, "sprites:contact: 1218x23824 -> /home/user/simap/.cache/sprites/contact.png".
- `pnpm test:db`: CI-only. The diff touches no DB code.
- impl-log Attempt 2 claims match my runs.

### Attempt 1 Issue 1: fixed
- `src/lib/sprites/wardrobe.ts` now has only the type-only import `import type { HairMode } from "./character";`
  (line 3). Plain Node strips it at run time. The runtime `@/lib/validate/uuid` import is gone.
- The fix uses option (b). `CANONICAL_UUID` (`wardrobe.ts:98-100`, with a comment pointing to
  `src/lib/validate/uuid.ts`) is character-for-character the same regex as `src/lib/validate/uuid.ts:1`. The
  `typeof` guard in `isCanonicalUuid` is not needed here because `m[1]` is always a string. Behaviour is unchanged, and
  the existing `wardrobe.test.ts` cases for the round-trip, the rejects (uppercase, non-UUID, the draft) and the wire
  pattern still pass.
- impl-log corrects the wrong "known flake" claim from Attempt 1.

### Acceptance criteria
- [x] AC 1: worn grid in the dialog. The evidence is the same as in Attempt 1, and all of those tests still pass.
- [ ] AC 2: deferred to GAME-023.2 by the approved split (W-A). It is not part of this PR.
- [x] AC 3: builtin preview behaviour is unchanged. The evidence is the same as in Attempt 1, and the full suite is green.
- Ming verification after merge (for the PR): upload a real top and a real headwear sheet on the deployed app, and
  check every cell at 1x and 2x.

### Issues
None.

### Rework scope
- Commit `d2eb218f` changes only `src/lib/sprites/wardrobe.ts` (+4/-2, in the plan's file list) and `impl-log.md`.
  Commit `f367e747` is the orchestrator's state change in `ticket.md`. There are no out-of-plan files and no High
  paths.

### Rules (CLAUDE.md)
No violations found. R1: lib still imports only lib (`check:layers` is clean). R5: all checks are green.

### Blockers from review agents
None.

### Nits (do not block)
- The Attempt 1 nits still apply: the `useWornPreview.ts:34` memo deps, the missing `dx` assertion in
  `wardrobe-sheet-frames.test.ts`, and the duplicate `worn.unavailable`/`worn.failed` copy.
- The UUID regex now exists in two places. The comment documents this, and impl-log lists it as a follow-up.

### Follow-ups (out of scope)
- Same as Attempt 1: add a "type-only imports only, loaded by contact-sheet.mjs under plain Node" comment to
  `src/lib/sprites/{character,palette,wardrobe}.ts`.
