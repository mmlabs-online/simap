## Attempt 1 — 2026-12-06
Verdict: PASS

### Checks (run by reviewer)
Branch `ticket/GAME-024` at cf0c27df, clean tree, diff against `origin/main`.
- `pnpm format:check`: exit 0 ("Finished in 186ms on 1646 files").
- `pnpm typecheck`: exit 0. `pnpm check:layers`: exit 0, "check-layers: 1544 files, no violations".
- `pnpm test`: exit 0, "Test Files 607 passed | 1 skipped (608); Tests 6093 passed | 7 skipped (6100)". This matches impl-log.
- `pnpm build`: exit 0, "Compiled successfully". The impl-log did not run it; the reviewer did.
- `pnpm sprites:contact`: exit 0, "1218x23824 -> .cache/sprites/contact.png". `character.ts` still loads in plain Node.
- `pnpm test:db` (host Postgres 16, throwaway role and database, both dropped afterwards):
  - With a superuser throwaway role: exit 0, "Test Files 44 passed (44); Tests 678 passed (678)". This matches impl-log and includes `look-options.db.test.ts` and the new `wardrobe.db.test.ts` case.
  - A first run with a non-superuser role failed 1 test, `src/server/rooms/disable.db.test.ts:411` ("permission denied to set parameter session_replication_role"). The cause is the environment, not this ticket: that file is untouched and the test needs a superuser.

### Acceptance criteria
- [x] 1. Room maps draw worn uploaded items. Evidence:
  - Server: `look-options.ts:61` and `wardrobe.ts:36` map `imageVersion` (null for builtin rows). DB tests `look-options.db.test.ts` and `wardrobe.db.test.ts › listWardrobeItems: an uploaded item has imageVersion…` pass.
  - Key: `resolve.ts:70-71` (`keyOf`). `resolve.test.ts › uploaded items (GAME-024)` passes.
  - Refs: `worn-sheets.test.ts › uploadedRefsOf …` and `› refsKey …` pass.
  - Layers: `roomlayout/worn-sheets.test.ts › only a ready entry becomes a layer, under the uploaded key` passes.
  - Renderer: `character.test.ts › a key with frames in the merged manifest resolves to the sheet key; the e frame serves w, flipped` passes.
  - Wiring: `RoomMap.tsx:127-132`. Every map, including walkers through `seatViews`, gets the merged atlas.
- [x] 2. The member look picker shows and previews uploaded items. Evidence:
  - Offer filter: `pixel-look-state.ts:100`. `pixel-look-state.test.ts › items with art are offered (builtin key or uploaded sheet)…` passes.
  - Refs: `› pickerSheetRefs › lists offered and worn hidden uploaded items with versions; builtin excluded` and `› is empty without dtos` pass.
  - Preview key: `› an uploaded id gives the uploaded key` passes.
  - Wiring: `usePixelLook.ts:32-33,93`. `PixelLookPicker.tsx:61-67,129` consumes that atlas.
- [x] 3. Missing or failed sheets fall back to the base look without errors. Evidence:
  - `character.test.ts › an uploaded key with no frames is dropped…` and `› builtin keys are untouched…` pass.
  - `pixel-look-preview.test.ts › unloaded uploaded face and headwear give the base head, not null` passes.
  - `roomlayout/worn-sheets.test.ts › loading, failed and unknown entries add none and return the same atlas` passes.
  - `withLoadedItems` runs first in `resolveCharacter` (`character.ts:219`), so every surface gets the fallback.
- [x] 4. (G-B) Chat authors, Who's here and the welcome card draw worn uploaded headwear and face. Evidence:
  - `pixel-look-preview.test.ts › a loaded headwear key from a merged manifest is drawn` passes.
  - `uploadedRefsOf` dedupes across several looks (tested).
  - By inspection, `CheckinPage.tsx:298-306` collects refs from seat views, chat authors and `me.character`. The merged `atlas` reaches every consumer at lines 337, 412, 418 and 445.
  - The planned `checkinRefs` test does not exist (Issue 1).

Ming verification after merge (not reviewer-verified; carry to the PR): on the deployed app with a real Drive-backed upload:
1. Wear an uploaded top and an uploaded headwear.
2. Open a room map, the check-in chat and the picker, and confirm the items are drawn.
3. Replace the sheet and confirm open maps show the new art at the next layout load.

### Issues
#### Issue 1 — 🟡 should-fix — test / plan deviation not recorded
- **Where**: `src/ui/checkin/CheckinPage.tsx:298-306`, `src/lib/sprites/worn-sheets.test.ts`
- **Expected**: The plan's AC 4 verification names `worn-sheets.test.ts › checkinRefs collects seat views, chat authors and me`, or impl-log records why that test was dropped.
- **Actual**: The ref collection is inline in the component and has no test. impl-log does not mention the change. The inline code is simple and correct by inspection, so this does not block.
- **Fix instruction** (optional, can be a follow-up): extract a pure `checkinRefs(seatViews, messages, me)` into `src/lib/sprites/worn-sheets.ts` (or ui) and add the planned test. Or add one line under impl-log *Differences* explaining the inline choice.

### Scope
- Every changed source file is in the plan's file list or in the plan's "test literals the typecheck flags" row.
- Out-of-plan files are justified in impl-log *Out-of-plan files*:
  - `wardrobe-upload.ts` needs `imageVersion: null` for typecheck.
  - `RoomMap.test.tsx` and `RoomMapSection.test.tsx` mock `useWornSheets` because they have no `ApiFetchProvider`.
  - The other fixture edits are forced by the type change.
- The inlined uploaded-key regex in `character.ts` is a recorded deviation: plain Node cannot resolve the import. It is covered by an agreement test.
- No High path changed, no migration and no route change.

### Rules (CLAUDE.md)
No violations found.
- R1: check:layers is clean. The new lib files import only lib; the ui files use lib through `@/`.
- R2: no schema change. `image_version` already exists.
- R6: both changed reads keep `where org_id = $1` through `orgQuery`. The DB test shows another org's row is absent.
- R7: no handler changes.
- R3: no config.
- R5: green checks and new logic tested.
- No hex literals in source and no new copy.

### Blockers from review agents
None reported to the reviewer. The security auditor of `src/server/` runs in parallel; the orchestrator copies any 🔴 here.

### Nits (do not block)
- In `look-options.db.test.ts`, the "builtin rows have `imageVersion` null" assertion uses `every(...)`, which passes vacuously if `addMember` does not seed builtin rows. Adding `expect(builtin.length).toBeGreaterThan(0)` would make it meaningful. `wardrobe.db.test.ts` (seeded org) covers the builtin mapping anyway.
- `usePixelLook.ts:32` memoises `pickerSheetRefs(state)` on `[state.dtos, state.saved]` with an eslint-disable comment. That is harmless because `useWornSheets` re-memoises on `refsKey`, so the comment and the dependency list could go.
- The plan's `posePreview` case for unloaded uploaded items is covered only through `headOpsOf`. Both go through `resolveCharacter`, so the risk is low.

### Follow-ups (out of scope)
- The @-mention list draws uploaded sheets only when they are already loaded on the page (G-B).
- `RoomMap` and `CheckinPage` each own a sheet store, so the check-in page can fetch a sheet twice (the second returns 304). A shared store would fix this.
- GAME-023.2's admin client can use the server `imageVersion`.
- `disable.db.test.ts` needs a superuser for `session_replication_role`. Document this in the README / `test:db` notes, or skip the test with a clear message when the role lacks the privilege.
