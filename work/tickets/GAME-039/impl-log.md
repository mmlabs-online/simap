## Attempt 1 — 2026-12-16

### Files touched
| File | Required because |
|---|---|
| src/lib/character-look/types.ts, refs.ts, resolve.ts | `pet` look key, `rowOf` pet slot, `petOfStored`, `isPetDrawKey` (AC1, AC3, AC4) |
| src/lib/points/shop.ts | pet is a lockable item key (AC2) |
| src/lib/sprites/layout.ts, map-view.ts, src/server/layout/layout.ts | `SeatView.pet` set by the server, kept by `toSeatView` (AC4) |
| src/ui/portal/pixel-look-state.ts, pixel-look-preview.ts, LookStage.tsx, PixelLookPicker.tsx, ProfileTab.tsx, src/ui/copy/portal.ts | Pet section, pet preview, copy (AC1, AC2, AC5) |
| src/ui/characters/characters-state.ts, CharactersPage.tsx | pet preview beside the sample (AC5) |
| src/ui/portal/test-look.ts | fixture pets |
| tests (refs, resolve, pixel-look-v2, shop, map-view, pixel-look-state, pixel-look-preview, pixel-look-api, LookStage, PixelLookPicker, characters-state, look.db, layout.db) | R5 |

### Tests added / changed
- All files listed in plan "Tests to write" except `CharactersView.test.tsx` (its pet Preview cases still pass unchanged) and `test-wardrobe.ts` (no fixture change needed).
- `pixel-look-api.test.ts`, `refs.test.ts`: unknown-key cases now use `wings`.
- look.db.test.ts › own look, pets (db); layout.db.test.ts › occupant with a pet.

### Checks (actual output summary)
- typecheck: clean
- format:check: All matched files use the correct format
- check:layers: 2470 files, no violations
- test: Test Files 974 passed | 1 skipped; Tests 10089 passed | 7 skipped
- build: completed (route table printed)
- test:db (all): Test Files 88 passed; Tests 1424 passed

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `seededOptions` (test-options.ts) does not include seed pets; pet tests add a pet row locally.

### Scope self-check
- Could the diff be smaller? No.
