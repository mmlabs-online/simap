# Impl log — SIM-073

## Attempt 1
Files touched:
- `src/ui/seats/room-tabs.ts` (new): tab parse, `roomHref`, ids. Required for URL state.
- `src/ui/seats/room-tabs.test.ts` (new): unit tests.
- `src/ui/seats/SeatsPage.tsx`: `tab` from URL, `mapOpened` (never reset), `useRoomLayout` gets `null` until opened, `RoomMapSection` element only built once opened (so `useCatalogImages` sees no view and does not fetch), seat open/close/delete and tab switch use `roomHref` (keeps `?tab`, `router.replace` for tabs).
- `src/ui/seats/SeatsView.tsx`: `TabBar` under header, two `tabpanel` regions (inactive one `hidden`), new `tab`/`onTabChange` props.
- `src/ui/copy/seats.ts`: `tabs` copy.
- `src/ui/seats/SeatsView.test.tsx`: old "map above table" test replaced by 3 tab tests.

Tests added: room-tabs (parse default/duplicate/unknown/map, href combos), SeatsView (default Seats, Map tab, ids/aria-controls, no tabs when room missing).
`SeatsPage.test.tsx` NOT written: page needs router, session and API mocks not present in existing setup. Gating is `useRoomLayout(seatsApi, mapOpened ? roomId : null)` (hook already skips null); Edit link is the unchanged `canManageSeats(tier)` gate. Network-tab check left to Ming's post-merge verification (plan).

Checks: format:check ok; typecheck + check:layers ok; `pnpm test` 399 files passed, 4004 tests passed (7 skipped); `pnpm build` ok.
Not run: visual 390 px / browser check.

Out-of-plan files: none. Follow-ups: none.
Scope self-check: only plan files touched; RoomMapSection unchanged.

## Attempt 2 (REWORK)
Fixed Issue 1 (blocker) only.
- `src/ui/seats/room-tabs.ts`: added pure `mapEnabled(openedBefore, tab)` = `openedBefore || tab === "map"`. Required for the lazy-load regression test.
- `src/ui/seats/SeatsPage.tsx`: `const mapOn = mapEnabled(mapOpened, tab)`; used for both `useRoomLayout(seatsApi, mapOn ? roomId : null)` and the `RoomMapSection` gate. The `mapOpened` latch effect is kept. Also removes the one render where `tab === "map"` but the panel was empty.
- `src/ui/seats/room-tabs.test.ts`: `mapEnabled` tests (false for seats/not opened, true for map, true for seats after opened, true/true); `tabId("map") === "room-tab-map"` assertion (nit).

Checks: format:check ok; typecheck ok; check:layers "1034 files, no violations"; `pnpm test` "Test Files 399 passed | 1 skipped (400)", "Tests 4005 passed | 7 skipped (4012)".

Browser request-count re-run (reviewer harness `scratchpad/tabs`, rebuilt dist from the changed src, `run.cjs` + `run2.cjs`, no page errors):
- Open `/rooms/C302` (Seats): 0 layout requests, no `/sprites/office.*`.
- After clicking Map: 1 layout request; Seats -> Map again: still 1.
- `?tab=map&seat=C302-01`: 1 layout request, panel open; Esc returns to `?tab=map`. `?seat=C302-01` (Seats): 0 layout requests.

Out-of-plan files: none. Follow-ups: copy in `roomlayout.ts` ("seat table below") now points the wrong way on the Map tab (reviewer follow-up, separate ticket).
Scope self-check: only plan files touched.
