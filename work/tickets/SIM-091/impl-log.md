# Impl log — SIM-091

## Attempt 1
Re-checked on main after SIM-090: `presenceView` still builds `focusSeat: focus` (CheckinPage) and the `focusSeat` type / focus effect in RoomMap are as the plan describes; no reshaping.

### Files touched
- `src/lib/find-colleague.ts` (+ test): matching, `seatRows`, `focusPlan`, `readyToFocus`. Required: pure logic.
- `src/ui/search/search-api.ts` (+ test): `searchSeats`. Required: seats-only read.
- `src/ui/checkin/useFindColleague.ts`: debounced mentionable -> seat search -> room presence.
- `src/ui/checkin/FindColleague.tsx` (+ test), `src/ui/copy/find-colleague.ts`: combobox UI and copy.
- `src/ui/checkin/CheckinPage.tsx`: `pendingFind`, `onFind`, effect, `<FindColleague/>` in the switcher slot (stacked under the room switcher). Only a layout of the shown room counts as placed (`map.roomId === roomId`).
- `src/ui/roomlayout/RoomMap.tsx`: `flash?` on `focusSeat`; smooth/auto scroll; `data-found` for 3 s.
- `src/app/globals.css`: `[data-map-seat][data-found]` dashed outline + pulse under no-preference.

### Tests added
find-colleague.test.ts (matching, seatRows order/no seat/other occupant/presence, focusPlan, readyToFocus), FindColleague.test.tsx (combobox attrs, list rows, status text, No seat, error/empty, live region), search-api.test.ts (searchSeats).

### Deviations
- No RoomMap `flash` test: the test env is node with static markup (no DOM, no effects), so the `data-found` timer and scroll behaviour are not unit-tested; verify by local run.
- No DOM-level key test: keys use the existing, already-tested `pickerKey`; tests are static markup only.
- Smooth `scrollIntoView` was used (no `createCameraEase`); not exercised in a browser here.

### Checks
- `pnpm format:check`: all matched files use the correct format.
- `pnpm typecheck`: pass. `pnpm check:layers`: 1716 files, no violations.
- `pnpm test`: 683 files passed, 7021 tests passed, 7 skipped. `pnpm build`: success.

### Out-of-plan files
None.

### Follow-ups
- A pending find whose seat is missing from the room's map stays pending until the next find (harmless, never applied unless that seat appears in that shown room).

### Scope self-check
Only plan files touched; no new server read.

## Attempt 2 (REWORK)

### Fixes
- Issue 1: `src/ui/roomlayout/focus-map-seat.ts` (new, `focusMapSeat`): flash uses `focus({preventScroll:true})` then smooth (auto if reduced) `scrollIntoView`; no-flash keeps plain `focus()`. `RoomMap.tsx` effect calls it (FOUND_MS moved there).
- Issue 2: `search-api.ts` `searchSeats` now requests `limit=50`, follows `nextCursor` (cap 10 pages), fails with `too_many` or the page error so the hook shows the error line.
- Issue 3: `focus-map-seat.test.ts` (flash, reduced, cleanup, no-flash); `search-api.test.ts` two-page, cap and failing-page cases, limit=50 asserted.

### Checks
- format:check, typecheck, check:layers (1718 files, no violations), test: all exit 0.

### Out-of-plan files
`src/ui/roomlayout/focus-map-seat.ts` and its test (new, required by review Issue 3).

### Scope self-check
Only review issues fixed.
Status: READY
