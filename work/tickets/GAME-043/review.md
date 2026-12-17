# Review — GAME-043

## Attempt 1 — 2026-12-17
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0 (next typegen + tsc --noEmit)
- `pnpm check:layers` — exit 0, "check-layers: 2478 files, no violations"
- `pnpm test` — exit 0, Test Files 978 passed | 1 skipped (979); Tests 10192 passed | 7 skipped (10199) (matches impl-log)
- `pnpm build` — exit 0, "Compiled successfully", 40/40 static pages
- `DATABASE_URL=postgres://simap@127.0.0.1:5432/simap pnpm test:db` — exit 0, Test Files 88 passed (88); Tests 1430 passed (1430) (matches impl-log)
- Branch contains origin/main (GAME-040 #500 included).

### Acceptance criteria
- [ ] 1a Admin can download the pet template — the file exists and equals a fresh render (`scripts/sprites/wardrobe-templates.test.ts` SLOTS + pet, green), the dialog link is covered by `ItemUploadDialog.test.tsx`, **but the rendered template is defective: see Issue 1.**
- [x] 1b Upload a valid sheet — `wardrobe-sheet-routes.test.ts` pet success row reaches `createWardrobeItem`; `sheet.db.test.ts` create pet (version 1, builtin_key null, hair_mode null, not recolourable), green in `pnpm test:db`.
- [x] 1c Preview — `wardrobe-upload.test.ts` draftPreview pet, `pixel-look-preview.test.ts` petSheetGrid, `ItemUploadDialog.test.tsx` pet grid, `characters-state.test.ts` canPreviewItem / sampleLook pet, `item-sheet-state.test.ts` sheetTarget pet; `useWornPreview.ts` skips the sample/`unavailable` path for pets.
- [x] 1d Drawn on maps — data path: `resolve.test.ts` petOfStored `pet.u-<id>-<ver>` (and builtin still `pet.cat_orange`, `resolve.test.ts:325-337`), `isPetDrawKey`; `worn-sheets.test.ts` (lib + ui); `wardrobe-sheet-frames.test.ts` anchor [8,16] parity with office.json; `RoomMap.tsx:222-229` passes `seatViews` pets; `paint.ts:36,236` resolves every frame op through `frameSource`, so sheet frames use the sheet image. Reviewer scripted check (scratch vitest, not committed): `sheetFrames("pet", "pet.u-<uuid>-3", office, all cells)` merged into office.json, then `petOps` for dirs s/e/n/w × sit/sleep gives 2 ops (shadow + frame) with the same x/y/w/h/flip as a builtin pet at the same rest, frame anchor [8,16] — 2/2 passed. Playwright map screenshot skipped: needs Identity auth plus a seeded member with an uploaded pet sheet; the scripted petOps check covers the draw geometry, and Ming's after-merge check covers pixels.
- [x] 2a VIS-07 422 codes — `wardrobe-sheet.test.ts` pet block (valid, wrong_size, missing_frame, background_not_transparent, index_colours_not_allowed, index outside cells allowed); `sheet.test.ts` checkSheetBytes pet; route rows with `getPool` not called.
- [x] 2b Org-scoped and audited — `sheet.db.test.ts` create audit row, replace bumps version + audit, another org's pet 404 with no Drive call, builtin pet replace 422 `not_allowed`.
- [x] 3 Priced / hidden like other pets — `sheet.db.test.ts` price/hide/unlock case; `pixel-look-state.test.ts` offered / pickerSheetRefs / pickerPet.

Ming verification after merge (carry to PR): real Drive upload + audit row; equip an uploaded pet and see it beside the chair on a room map and the check-in map, light and dark, same ground point as a starter pet; look at `public/wardrobe-templates/pet.png` (labels readable — currently fails, Issue 1).

### Focus items from the orchestrator
1. Deviation 3 (`UPLOAD_SLOTS` + pet makes `pixel-look-api.ts:83` require `items.pet`): safe. The only producer is `listWardrobeItems` (`src/server/wardrobe/wardrobe.ts:57-73`), which pre-fills every `WARDROBE_SLOTS` key (pet included since GAME-037 #495, already on main), so the body always has `pet: []` at least. Old bundle + new server: old guard checks 4 slots, extra `pet` ignored; an uploaded pet has no art in the old bundle (no sheet ref, `petOps` returns [] on a missing frame). New bundle + previous image: the previous image (main) already sends `pet`; its `petOfStored` gives null for an uploaded pet (no pet drawn) and its create query refuses `slot=pet` with 422 `invalid_option`, which the new UI shows as an error. No breakage. `src/ui/characters/wardrobe-api.ts` has no slot guard.
2. Consumers of `UploadSlot` / `UPLOAD_SLOTS` / `isUploadSlot`: `ItemList.tsx:245,259` Upload button and cap note now show for pets (intended, D5 shares the 100 cap; `CharactersView.test.tsx` flipped); Replace stays gated on `builtinKey === null` (`ItemList.tsx:153`) so starter pets keep no Replace (D3); `lookWithItem` is not called for pets in `useWornPreview.ts:62-68`; `pickerSheetRefs` adds pets; `item-sheet-state.ts:10` now true for pets after the `canPreviewItem` gate; `validateWardrobeCreateQuery` rejects `recolourable=true`/`hairMode` for pet; `isWardrobeTemplateSize` accepts 128 × 128 (distinct from 160 × 336 and 160 × 48). No unintended behaviour change found.
3. Builtin pets: no snapshot/golden file changed in the diff; `petOfStored` takes `row.builtinKey` first (`resolve.ts:153-157`), builtin test unchanged and green.
4. Templates: top/outfit/headwear/face png+json byte-identical to origin/main (`git diff --quiet` per file); pet.png/json equal a fresh render (lock test green).
5. Map path: see 1d.

### Issues
#### Issue 1 — 🔴 blocker — template output (AC1a)
- **Where**: `scripts/sprites/template.mjs:133` (label x), `public/wardrobe-templates/pet.png`, test `scripts/sprites/template.test.ts:166-170`.
- **Expected**: per plan (D1: "32 px spacing so the labels fit") and the test name "labels within the 32 px pitch", every pet cell label is fully drawn inside its own 32 px column box, so an Admin can read which frame goes where.
- **Actual**: the pet label is drawn at the cell's x (pitch box + 8), so a 31 px label spans x+0..x+30 and crosses into the next column's box. In the last column (cell x = 104) `walk.s.3`, `walk.e.3`, `walk.n.3` run to x = 134 on a 128 px image and are clipped to "walk.s." etc.; in columns 0-2 the labels touch with no gap ("walk.s.0walk.s.1walk.s.2"). Seen in a 6× render of the committed file (reviewer scratch: `/tmp/claude-0/s/925399088221/scratchpad/pet-template-x6.png`; label pixels in the last column reach x = 126, the image edge). The test only counts lit pixels in a window starting at x-8 and never checks the label's right edge, so it passes despite the comment on line 166.
- **Fix instruction**: in `renderTemplate`, draw the pet label from the column box's left edge: `drawText(img, pet ? x - PET_PAD_X : x, y - (…), …)` (31 px label then spans col·32 .. col·32+30, one blank column before the next box). Cell rects, `wardrobe-template.ts` and the sidecar stay unchanged. Regenerate with `pnpm sprites:template:wardrobe` + `pnpm format`, confirm the other four templates stay byte-identical. Strengthen the test: for every pet cell, assert all lit label pixels in rows y-11..y-5 lie in [x-8, x+23] (the cell's own 32 px box) and that x = col·32+31 has no label pixel, and that each label's last column is lit (not clipped).

### Rules (CLAUDE.md)
- R1: `check:layers` clean; lib changes pure, UI imports only lib/ui.
- R2: no schema change needed — `wardrobe_items_slot_check` already allows `pet`; an uploaded pet (builtin_key null, Drive file id, hair_mode null, recolourable false) satisfies the source/hair/recolour checks; the DB tests insert, replace, price and hide a pet through the real schema (`pnpm test:db` green). No migration in the diff.
- R6: no new query; create/replace/get/edit use `orgQuery` with `scope`; cross-org replace is 404 with no Drive call (DB test).
- R7: create route (`src/app/api/wardrobe-items/route.ts:31-48`) does query check, body read, `checkSheetBytes` (incl. the new `index_colours_not_allowed`) before `getPool`; replace keeps the header pre-check before the DB and the full check before Drive (`sheet.ts:229-235`); no 401/403 outside `withAuth`.
- R4: one out-of-plan file (`src/ui/portal/pixel-look-api.test.ts`), justified in impl-log (flipped case follows the planned guard change). Accepted.
- R5: new logic has tests (see AC list); only gap is Issue 1's test.

### Blockers from review agents
None. security-ai-generated-code-auditor (security-review.md): no 🔴, no 🟡; two 🔵 notes (index colours checked only at alpha 255, as planned; worn-sheet ref dedupe key lacks the slot, fails closed).

### Nits (do not block)
- `src/lib/sprites/wardrobe-sheet-frames.ts:37` and `src/lib/sprites/worn-sheets.ts:10` doc comment lines exceed the usual 120-column wrap (oxfmt does not wrap comments).
- `src/server/wardrobe/sheet.ts:28` same (long comment line).

### Follow-ups (out of scope)
- Map painter does not use the required `walk.*` pet frames yet (impl-log follow-up).

## Attempt 2

Verdict: PASS

Re-review after rework 1 (commit 9310358c).

### Checks (run by me)
- `pnpm format:check` exit 0; `pnpm typecheck` exit 0; `pnpm check:layers` exit 0 (2478 files, no violations); `pnpm test` exit 0; `pnpm build` exit 0.

### Previous blocker
- Pet template labels overflowed the 32 px column: fixed. `template.mjs` now draws a pet label from `x - PET_PAD_X` (its own column's left edge).
- Test run against the old `template.mjs` (from 6c248d70): the pet label test FAILS (label pixels differ from the label drawn alone, i.e. clipped/overwritten); with the new code the whole `template.test.ts` passes (9/9). The test now checks every lit label pixel lies in [col, col+32) and the image matches the label rendered alone.
- A label such as `walk.s.0` lights x = 0..30 of its column, so column 31 is a 1 px gap before the next column (same 1 px gap as between glyphs). No glyph is cut at x = 0 (first lit pixel is x = 0, the glyph's own column).

### Scope
- `git diff 6c248d70..HEAD`: only `template.mjs` (label x), `template.test.ts`, `public/wardrobe-templates/pet.png`, wrapped comments (`wardrobe-sheet-frames.ts`, `worn-sheets.ts`, `server/wardrobe/sheet.ts`) and the impl-log. In scope.
- `git diff --stat origin/main...HEAD -- public/wardrobe-templates`: only `pet.json` and `pet.png` are new; other templates unchanged vs main.

### Readability (AC1a, plan "labels within the 32 px pitch")
- Looked at the x6 render. All 16 labels are legible and inside their columns. Adjacent labels in a row run edge to edge, so with a 3x5 font and a 1 px gap the row reads as one line (`WALK.S.0WALK.S.1...`); the boundary is the 1 px gap. The plan's wording (labels within the 32 px pitch) is met. It is a template for admins who also see the magenta cells under each label, which makes the column mapping clear.

### Nits (do not block)
- Labels are visually run together; `s0`-style shorter labels or a wider pitch would look cleaner. Not required by the plan.

### Ming verification after merge
- As listed in plan.md (carried to the PR).
