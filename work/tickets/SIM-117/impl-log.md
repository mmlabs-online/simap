# Impl log — SIM-117

## Attempt 1

### Files touched
- `src/ui/seats/SeatsPage.tsx`: removed tab state, map hook/art, `refreshAll`, `onTabChange`; `roomSeatHref`; passes `editHref` (Admin only). Required: AC1, AC3, AC4.
- `src/ui/seats/SeatsView.tsx`: removed `TabBar`, Map panel, tabpanel wrapper, props `map`/`tab`/`onTabChange`; added Admin "Edit layout" link in the header row. Required: AC1, AC3.
- `src/ui/seats/SeatsView.test.tsx`: tab cases replaced by no-tabs and Edit layout cases.
- `src/ui/seats/room-href.ts` + `room-href.test.ts` (new): `roomSeatHref`.
- `src/ui/seats/room-tabs.ts`, `room-tabs.test.ts`: deleted.
- `src/ui/copy/seats.ts`: removed `tabs`.

### Tests added
`room-href.test.ts` (3 cases); `SeatsView.test.tsx` "no tabs" and "Edit layout link" cases. `canManageSeats` test already existed (`seat-actions.test.ts:71`).

### Checks
- format:check: pass (all matched files use the correct format)
- typecheck: pass; check:layers: 1301 files, no violations
- test: Test Files 505 passed | 1 skipped; Tests 4980 passed | 7 skipped
- build: pass
- Grep for `room-tabs|RoomTab|parseRoomTab|mapEnabled|seatsCopy.tabs` in `src`: no matches.
- Manual browser run (User/Manager/Admin, 390 px): not done in this environment.

### Out-of-plan files
None.

### Follow-ups
- `RoomMapSection`'s `editHref` prop now has no caller; remove in a follow-up.
- DSH-02 PNG export still unbuilt (SIM-116b).

### Scope self-check
Only plan files touched. Legacy `?tab=map` is ignored (seat list shown).
