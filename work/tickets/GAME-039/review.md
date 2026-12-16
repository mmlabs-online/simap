## Attempt 1 — 2026-12-16
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format" (2591 files).
- `pnpm typecheck` — exit 0 (next typegen + tsc clean).
- `pnpm check:layers` — exit 0, "2470 files, no violations".
- `pnpm test` — exit 0, Test Files 974 passed | 1 skipped; Tests 10089 passed | 7 skipped.
- `pnpm build` — exit 0 (run with a 20-minute timeout; "Compiled successfully", route table printed).
- `pnpm test:db` (local Postgres 16, DATABASE_URL on the command line only) — exit 0, Test Files 88 passed; Tests 1424 passed.

These results match impl-log attempt 1.

### Acceptance criteria
- [x] A member equips one pet or No pet; the choice survives reload (test). Evidence: `src/server/members/look.db.test.ts › own look, pets (db) › free pet saved and read back; save without pet clears it` (saveOwnLook then getOwnLook returns `pet`; a save without `pet` clears it), `src/ui/portal/pixel-look-state.test.ts › pets › choose(pet, id) and choose(pet, null)…`, `src/ui/portal/PixelLookPicker.test.tsx › PixelLookPicker pets › Pet section…` (No pet is first and checked).
- [x] A priced pet that is not unlocked cannot be saved (422 `item_locked`); Unlock deducts the price once (PTS-09 rules). Evidence: `look.db.test.ts › priced pet not unlocked (points on) -> 422 item_locked, nothing written; after unlock -> saved; points off -> saved`; `src/lib/points/shop.test.ts › lockedLookKey pet`; `src/lib/points/shop.ts:4` `ITEM_KEYS` includes `pet`. The single deduction is covered by the existing `src/server/wardrobe/pets.db.test.ts:230 › a member unlocks a pet (points on): one purchase row of -500 and one unlock`. `src/server/points/unlock.ts` has no slot filter (grep).
- [x] Another org's pet id is refused (R6 db test); refusals are 422, never 401/403 after a write (R7). Evidence: `look.db.test.ts › org B's pet id, a top id in pet and a pet id in top/headwear/face -> 422 not_allowed; column and audit unchanged`. `src/server/members/look.ts` is unchanged, and both refusals (l. 107-110) run before the `update` (l. 114).
- [x] `CharacterLook` is unchanged; `SeatView.pet` is a separate optional field. Evidence: there is no diff in `src/lib/sprites/character.ts` or in `parseCharacterLook`. `src/lib/sprites/layout.ts:49` adds the optional `pet?: string`. Tests: `resolve.test.ts › characterOfStored is the same with and without a pet` and `› parseCharacterLook rejects an extra pet key`; `layout.db.test.ts › occupant with a pet: seat view pet pet.cat_orange, character identical…`; `map-view.test.ts › toMapView seat pet`.
- [x] (Plan AC5) The picker preview and the Characters page show the pet beside the character. Evidence: `pixel-look-preview.test.ts › pet preview` (3 cases), `LookStage.test.tsx › with a pet the preview label names the pet…`, `characters-state.test.ts › canPreviewItem is true for a builtin pet…; samplePreview with a pet is wider`.

Ming verification after merge (the PR must carry these; not verified here):
- In a real org with points on, a member unlocks "Shiba" (500 cookies; the balance drops once), equips it, saves and reloads. The Pet card stays checked, and the preview shows the pet beside the character in Front/Side/Back for Stand, Walk, Sit and Type.
- Choose "No pet", save and reload: no pet is shown.
- Configurations → Characters → Items → Pets → Preview on a pet: the sample is drawn with the pet beside it.
- Maps do not draw pets yet (GAME-040/041). The layout answer carries `pet` (check in DevTools) for a seated member who has a pet.

### Issues
None.

### Scope
Every changed source file is in the plan's file list. `CharactersView.test.tsx` and `test-wardrobe.ts` are listed in the plan but were not changed; impl-log explains why, and canPreviewItem for pets is covered in `characters-state.test.ts`. No High path is touched. There is no migration (`pet` is an additive jsonb key, R2).

### Rules (CLAUDE.md)
No violations found. R1: the new helpers are in `src/lib/**` and `src/ui/portal/**`, `src/server/layout/layout.ts` keeps `import "server-only"`, and check:layers is clean. R6: pet resolution uses the org-scoped `lookOpts` and `readLookOptions` rows. R7: there is no new auth path, and refusals are 422 before the write. R3: no config or secrets. D36: the copy is in `src/ui/copy/portal.ts`.

### Blockers from review agents
None. `security-review.md` attempt 1 found no 🔴.

### Nits (do not block)
- From security-review 🟡 (test only): `src/server/layout/layout.db.test.ts:318` tests an unknown uuid but not a real pet id from another org stored in `pixel_look_v2.pet`. Both take the same code path today. One more assertion would pin R6 against later changes.
- `src/ui/portal/PixelLookPicker.tsx` `PetFigure`: the `useMemo` deps include `pet`, which `petWith` rebuilds as a new object on every render. The memo never hits. This is harmless, but it could depend on `pet?.key`.
- In `look.db.test.ts`, the "after unlock" step inserts ledger and unlock rows directly instead of going through the Unlock flow. "Balance down once" is proven only by `pets.db.test.ts:230`.

### Follow-ups (out of scope)
- GAME-040/041: use only the `SeatView.pet` value that `toSeatView` checked, and build frame keys by appending suffixes (`.walk.<d>.<n>`, `.sit.<d>`, `.sleep`).
- `seededOptions` (test-options.ts) does not include the seed pets (from impl-log).
