## Attempt 1
Verdict: REWORK

Date: 2026-12-05. Slice 1 only (AC 2, the worn preview, is GAME-023.1). Base `origin/main`, diff `git diff origin/main...HEAD`.

### Checks (run by reviewer)
- `pnpm format:check` — "All matched files use the correct format." (exit 0)
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1511 files, no violations"
- `pnpm test` — "Test Files 594 passed | 1 skipped (595)", "Tests 5982 passed | 7 skipped (5989)" (exit 0; includes `scripts/check-tokens.test.ts` and `src/lib/color/tokens.test.ts`)
- `pnpm build` — exit 0
- `pnpm test:db` — CI-only, not run (no DB change in this diff).

The results match impl-log.md.

### Acceptance criteria
- [x] 1 Invalid sheets are explained before upload. Evidence: `wardrobe-upload.test.ts` › readSheetFile (too large without reading, read_failed, not PNG + APNG without decoding, image_bad_size with px, decoder reject → image_not_png / null → unchecked, same bytes returned), sheetVerdict (unchecked, missing_frame, background_not_transparent, no_index_colours only when recolourable, wrong size), uploadErrorMessage (64 KB, slot size, 100-item limit, 8-cell cap, apiErrorMessage fallback); `ItemUploadDialog.test.tsx` › "an invalid file shows role=alert referenced by the input, and Upload stays disabled". All pass.
- [—] 2 Worn preview: moved to GAME-023.1 (plan U-A, approved). Slice 1 sheet preview: `ItemUploadDialog.test.tsx` › "a ready file shows the sheet at 1x and 2x, pixelated, with alt text and the unchecked note" passes.
- [x] 3 Upload disabled until the licence box is ticked. Evidence: `wardrobe-upload.test.ts` › uploadGate create/replace cases, createQuery "every result passes the server's query validator with the same name" (Vietnamese name kept); `ItemUploadDialog.test.tsx` › "Upload is disabled until the licence is ticked; the hint id is the submit's aria-describedby". All pass.
- [ ] 4 Plain UI kit. Kit components only (`EntityFormDialog`, `DialogField`, `DialogSelect`, `DialogCheckbox`, `Button`), no new dependency, the token guard and layers are green. **But** the template link uses a colour token that the kit does not allow for text and that fails AA in dark mode. See Issue 1.
- [x] Replace sheet (scope item). Evidence: `wardrobe-api.test.ts` › "replaceSheet PUTs the encoded id with licence=confirmed and an image/png Blob"; `wardrobe-upload.test.ts` › uploadOutcome (not_found → gone, image_changed/option_limit → reload); `ItemUploadDialog.test.tsx` › replace mode test; `CharactersView.test.tsx` › "Replace sheet shows on uploaded rows only and is disabled while busy". All pass.
- [x] Checks are green (see above).

Ming verification after merge (not verified here; carry these into the PR):
- On a deployment with Google Drive configured: upload a valid recolourable top and a headwear item, then replace one sheet. Each appears in the Items list, and the audit log has `wardrobe_item.create` / `wardrobe_item.sheet_replace` with `licenceConfirmed: true`.
- "Wear it": an uploaded item can be picked by a member, but the room map still draws the base layer for it (no ticket draws uploaded sheets yet).

### Issues
#### Issue 1 — 🔴 blocker — accessibility / UI kit (colour contrast)
- **Where**: `src/ui/characters/ItemUploadDialog.tsx:78` (the "Download the template" link, `className="w-fit text-label font-medium text-workspace-action underline"`).
- **Expected**: link text uses a token pair that the kit has verified for text at AA 4.5:1. The kit's link style is `text-text-primary` + `underline` (`src/ui/auth/fields.tsx:32` `linkClass`, `src/ui/seats/SeatDetailPanel.tsx:31`). `src/lib/color/tokens.test.ts` lists `workspace-action` on `surface` only under `NON_TEXT_PAIRS` (3:1), never as a text pair. `src/styles/tokens.css:15` notes that it is meant for "filled buttons and any white text".
- **Actual**: `#d3441f` text on the dark-theme dialog surface `#1c1f27` is 3.62:1. That fails WCAG 1.4.3 for 14 px / 500 text. Light theme is 4.55:1. This is the only place in `src/ui` that uses `text-workspace-action` as text colour.
- **Fix instruction**: change the class to the kit's link style, for example `className="w-fit text-label font-semibold text-text-primary underline"` (matching `linkClass` in `src/ui/auth/fields.tsx:32`). Do not add a new colour pair. No test change is needed, but a one-line assertion in `ItemUploadDialog.test.tsx` › "create mode" that the link has `text-text-primary` would prevent a regression.

#### Issue 2 — 🟡 should-fix — accessibility (dangling aria-describedby while submitting)
- **Where**: `src/ui/characters/ItemUploadDialog.tsx:64` together with `:192`.
- **Expected**: `submitDescribedBy` points only at an element that exists.
- **Actual**: while `submitting`, the gate is closed (`busy`), so `submitDescribedBy={hintId}` is set, but the hint `<p id={hintId}>` is hidden by `!gate.open && !submitting`. The submit button then references a missing id.
- **Fix instruction**: use `submitDescribedBy={gate.open || submitting ? undefined : hintId}`, the same condition as the hint.

### Rules (CLAUDE.md)
- R1: no violations. The new files in `src/ui/characters/**` import only `@/lib/**` and `../` ui modules (`../copy/*`, `../EntityFormDialog`, `../mapItems/map-items-api`); `pnpm check:layers` is clean.
- R3: no config, env or secrets.
- R4: every changed source file is in the plan's file list. `CharactersView.tsx` is untouched, as the plan allowed. `src/ui/copy/api.ts`, `src/server/**` and `src/app/**` are untouched (`git diff --stat` is empty for them). `image_too_large` (64 KB from `WARDROBE_LIMITS.sheetBytes`), `option_limit` (100-item slot limit) and `image_bad_size` (template size + "yours is W × H") are overridden locally in `uploadErrorMessage` (`src/ui/characters/wardrobe-upload.ts:188-220`), as planned. `REPLACE_QUERY` is omitted because it would be unused; this is recorded in impl-log and accepted (`wardrobe-api.ts` hardcodes `licence=confirmed`, and the test covers it).
- R5: the checks are green, and the new pure logic has tests. `sheet-decode.ts` and `useItemUpload.ts` are thin and browser-only, as the plan allowed.
- D36: all new strings are in `src/ui/copy/characters.ts` (`upload` block, `row.replace*`, `status.replaced`). KB and size values come from `WARDROBE_LIMITS` / `wardrobeTemplate`, not literals.
- Token guard: no hex literals or arbitrary sizes in the diff. The test colours come from the palette and number arrays.
- High paths touched: none.

The a11y items requested by the orchestrator:
- File input: native `type="file" accept="image/png"` inside a label with visible text.
- Refusal: `<p role="alert">`, referenced by the input's `aria-describedby`, with `aria-invalid`.
- Checking state: `aria-busy`.
- Submit errors: through the kit's `role="alert"` (`EntityFormDialog.tsx:120`).
- Licence and Recolourable: `DialogCheckbox` with wrapping labels; the hair mode is a labelled `DialogSelect`.
- Submit: disabled until the licence box is ticked, with the hint on `aria-describedby`.
- Upload item: disabled at the cap, with the cap note linked by `aria-describedby`.
- Preview images: alt text at both scales.

Apart from Issues 1 and 2, these are all fine.

### Blockers from review agents
None.

### Nits (do not block)
- `charactersCopy.upload.choose` ("Choose a file") is never used. The dialog keeps the native file input instead of the plan's `sr-only` input + label pattern. That is fine for a11y, but either use the string or drop it.
- The licence help line (`ItemUploadDialog.tsx:188`) is not linked to the checkbox. `aria-describedby` on the `DialogCheckbox` would let screen readers announce it.
- `formVerdict` casts the refused code with `f.code as "image_bad_size"` (`wardrobe-upload.ts:137`). Widening `SheetVerdict`'s failure `code` to `string` (or to the `SheetRead` code union) would avoid the cast.
- If an Admin picks the same file path again after fixing it, many browsers fire no `change` event. Resetting `e.target.value = ""` after `onPick` would allow a re-pick.

### Follow-ups (out of scope)
- "Draw uploaded wardrobe items on maps and in the picker" (GAME-018 plan:351), as in impl-log.
