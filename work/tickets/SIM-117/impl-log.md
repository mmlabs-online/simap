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

## Attempt 2 — 2026-12-03
Fixes review Attempt 1, Issues 1 and 2 only.

### Files touched
- `src/ui/roomlayout/RoomMapSection.tsx`: removed `editHref` prop, the Edit layout Link and the `next/link` import; header guard is now `!bare` (Issue 1).
- `src/ui/roomlayout/RoomMapSection.test.tsx`: removed the "Edit layout link only with editHref" case (Issue 1).
- `src/ui/seats/SeatsPage.tsx`: uses `seatHref` from `./seat-view` instead of `roomSeatHref` (Issue 2).
- `src/ui/seats/room-href.ts`, `src/ui/seats/room-href.test.ts`: deleted (Issue 2).

### Checks
- format:check, typecheck, check:layers, test, build: all exit 0 ; test: Test Files 504 passed | 1 skipped; Tests 4976 passed | 7 skipped.

### Out-of-plan files
- `src/ui/roomlayout/RoomMapSection.tsx` and its test: required by AC4 and review Issue 1.
- `src/ui/seats/room-href.ts` and its test: added in attempt 1 beyond the plan's list; deleted now per review Issue 2 (reuse `seatHref`).

### Follow-ups
None.
