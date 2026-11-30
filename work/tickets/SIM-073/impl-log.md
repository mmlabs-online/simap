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
