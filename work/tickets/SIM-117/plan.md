Status: READY

High path: none of the files below match a High path in `.claude/loop.config.md` (all edits are under `src/ui/**`; no server, SQL, config or workflow file). Gate none, fast lane, no consult. No server or API change (security review trigger does not fire).

# Plan — SIM-117: Remove the Map tab from the room detail; Manager room pages hide Admin controls

## Scope summary
`docs/spec-v1.md` "Rooms page and room detail per tier" (L316-328), quoted:
- "**Manager**: the room list and the room detail with its seat list, where a seat's detail (SEA-05, `?seat=<code>`) offers assign / remove occupant (SEA-03), group/project tags (SEA-04) and "cannot seat" (SEA-01). No create, edit, disable or delete room and no layout editor entry are shown (Admin-only: ROO-01, ROO-03, LAY)."
- "**Admin**: everything the Manager has, plus create, edit, disable / re-enable and delete rooms (ROO-01, ROO-03), add and delete seats (SEA-01) and the layout editor (`/rooms/<code>/edit`, LAY)."
- "The room detail has no Map tab (and so no Seats | Map tabs) for any tier: the read-only room map lives only on the check-in view (PRE-01, LAY "Room view"); the Admin edits the map in the layout editor."
- LAY "Room view (all roles)" (L715-718): "`/rooms/<code>` no longer has a read-only Map tab; the Admin edits the map in the layout ..."
- D108 (2)-(4) (Ming accepted 2026-12-03, ticket note).

Current state in the code:
- `SeatsPage.tsx` owns the tab state (`parseRoomTab`, `mapOpened`, `mapEnabled`, L52-58), the map data (`useRoomLayout`, `placedArtEntries`, `useCatalogImages`, L76-87), `onTabChange` (L90-91), `tab` in every `roomHref(...)` call (L89, 117, 242) and the `map=` slot with `RoomMapSection` (L225-235).
- `SeatsView.tsx` renders `TabBar` Seats | Map (L117-129), a hidden Map `tabpanel` (L131-141) and wraps the seat list in a `tabpanel` (L143-149); props `map`, `tab`, `onTabChange` (L25-28, 51-53).
- `src/ui/seats/room-tabs.ts` (+ `room-tabs.test.ts`) exists only for the tabs; `roomHref` also builds the `?seat=` URL. Copy `seatsCopy.tabs` (`src/ui/copy/seats.ts:5`) is only used by `SeatsView`.
- Manager already sees no room create/edit/disable/delete: `RoomsPage.tsx:28` `canManage = atLeastTier(tier, "admin")` gates New room, Edit, Disable, Delete in `RoomsView.tsx` (L48, L98); `RoomsView.test.tsx:88-125` covers it. Add seats is gated by `canManageSeats` (admin) at `SeatsPage.tsx:236`.
- **Finding 1 (Edit layout entry would be lost).** The only link to the layout editor in the whole UI is the "Edit layout" link inside `RoomMapSection` (`editHref`, `RoomMapSection.tsx:136-143`), fed from the Map tab (`SeatsPage.tsx:232`, `roomEditorHref`). `roomEditorHref` has no other caller; the check-in map passes no `editHref`. Removing the tab alone would leave the Admin with no way to reach `/rooms/<code>/edit` (violates AC3 and the spec "Admin ... the layout editor"). So this plan moves the Admin-only "Edit layout" link into the room detail header.
- **Finding 2 (PNG export; asked by the batch note).** Removing the Map tab does **not** remove an existing PNG layout export: there is no export code anywhere in `src/ui` (grep of `src/ui/roomlayout` for export/toBlob/toDataURL/png found only the sprite atlas paths; `toBlob` is used only by profile photos, as SIM-116 also found). DSH-02's "export a room's layout as an image (PNG) from the room map" (spec L831-832, "If feasible in v1", Should) is therefore still unbuilt and remains the open follow-up SIM-116 proposed (SIM-116b). Nothing in this ticket depends on it.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | `/rooms/<code>` shows the seat list with no Map tab for every tier; `?seat=<code>` still opens that seat's detail | `SeatsView.test.tsx › no tabs, no Map panel` (no `role="tablist"`, no `room-tab-`/`room-panel-` ids, seat table present, for a found room). `room-href.test.ts › roomSeatHref` (`/rooms/C302`, `?seat=` encoded). Code read: `SeatsPage.tsx` has no `tab`, `mapOn`, `useRoomLayout`, `RoomMapSection`. Local run as User (redirected to `/checkin?room=<code>&seat=<code>` by existing `RoomsRedirect`), Manager and Admin: `/rooms/X` list only; `/rooms/X?seat=Y` opens the panel; a stale `/rooms/X?tab=map` shows the seat list (unknown param ignored). Grep: no `tabs`, `RoomTab`, `mapEnabled`, `ROOM_TABS` left under `src/`. |
| 2 | Manager sees room list and detail with assign/remove occupant, tags, "cannot seat", and no room create/edit/disable/delete or Edit layout | Existing `RoomsView.test.tsx › hides New room, Edit and Delete unless canManage` and `› Manager: the Disabled mark ...` stay green (list). New `SeatsView.test.tsx › Edit layout link only with editHref`: absent when `editHref` is not passed. New `SeatsPage` wiring helper test `seat-actions.test.ts` is unchanged; `canManageSeats("manager") === false` already tested (`seat-actions.test.ts`, confirm the case exists, add if missing). Existing `SeatActions` tests keep covering Manager assign/remove/tags/cannot seat. Local run as Manager at desktop and 390 px: no Add seats, no Edit layout; open a seat: assign, remove, tags, cannot seat present, no Delete seat. |
| 3 | Admin keeps every room and seat management action and the layout editor | `SeatsView.test.tsx › Edit layout link for Admin`: with `editHref="/rooms/C1/edit"` the link `href="/rooms/C1/edit"` renders with `roomlayoutCopy.editLayout`, has a 44 px target class (`min-h-control`) and is present on an empty seat list too. Local run as Admin: Add seats, seat actions, Edit layout opens `/rooms/X/edit`; Rooms list New/Edit/Disable/Delete unchanged. |
| 4 | No dead code or copy left for the removed tab | Grep (reviewer runs): `room-tabs`, `RoomTab`, `parseRoomTab`, `mapEnabled`, `seatsCopy.tabs`, `tabs:` in `copy/seats.ts`, `map?:` prop in `SeatsView` return nothing. `pnpm typecheck` (unused imports fail only if configured, so read the import lists of `SeatsPage.tsx`/`SeatsView.tsx`: no `TabBar`, `RoomMapSection`, `useRoomLayout`, `useCatalogImages`, `placedArtEntries`, `useEffect` if unused). `pnpm check:layers`. |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/seats/SeatsPage.tsx` | Remove tab state and URL parsing (L52-58), map hook and art (L75-82, `roomId` stays if used by `useSeatActions`), `reloadMap`/`refreshAll` (pass `refresh` to `useSeatActions`, L83-87, 129), `onTabChange` (L90-91), the `map=`/`tab=`/`onTabChange=` props (L223-235); `roomHref(pathname, {tab, seat})` becomes `roomSeatHref(pathname, seat)` (L89, 117, 242); drop `tab` from the `latest` ref (L100-104); pass `editHref={canManageSeats(tier) ? roomEditorHref(roomCode) : undefined}` to `SeatsView`; drop unused imports (`useEffect`/`useState` only if unused, `placedArtEntries`, `RoomMapSection`, `useCatalogImages`, `useRoomLayout`, `parseRoomTab` etc.) | AC1, AC3, AC4 | no |
| `src/ui/seats/SeatsView.tsx` | Remove `TabBar`, the Map `tabpanel`, the `tabpanel` wrapper attributes (keep a plain `div` or fragment), props `map`/`tab`/`onTabChange`, the `room-tabs` and `TabBar` imports; add optional prop `editHref?: string` and render an "Edit layout" `Link` next to the Add seats button (same header row, L79-83), only when `room && editHref`; style like the existing outlined link (`RoomMapSection.tsx:139` classes) and use `roomlayoutCopy.editLayout` | AC1, AC3, Finding 1 | no |
| `src/ui/seats/SeatsView.test.tsx` | Replace the tab cases (L154-176, and L179-182 which references `map`) with: no tablist/tab ids, seat table shown, no map slot; Edit layout link present only with `editHref`, also with an empty seat list, absent while the room is missing | AC1-3 | no |
| `src/ui/seats/room-tabs.ts` | Delete | Only tab logic; `roomHref` moves | no |
| `src/ui/seats/room-tabs.test.ts` | Delete | Tests for removed code | no |
| `src/ui/seats/room-href.ts` (new) | `roomSeatHref(pathname: string, seat: string \| null): string` = `pathname` or `` `${pathname}?seat=${encodeURIComponent(seat)}` `` | Pure helper kept from `roomHref`, without `tab` | no |
| `src/ui/seats/room-href.test.ts` (new) | Tests below | R5 | no |
| `src/ui/copy/seats.ts` | Delete the `tabs` line (L5) | No dead copy | no |

`src/ui/copy/roomlayout.ts` (`editLayout`) is reused, not changed. `RoomMapSection.tsx` keeps its `editHref` prop (the layout editor/other callers may use it; removing it is out of scope, see Assumptions). Not touched: `RoomsView.tsx`, `RoomsPage.tsx` (Manager already correct), layout editor files (out of scope), `useRoomLayout.ts` (still used by `CheckinPage`), `CheckinPage.tsx`.

The implementer must not touch files outside this list without recording why in impl-log.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `room-href.test.ts › roomSeatHref` | no seat gives the bare path; seat `C302-01` gives `?seat=C302-01`; `A B` and Vietnamese diacritics and `&`/`#` are encoded; legacy `?tab=` never produced |
| `SeatsView.test.tsx › no tabs` | Found room with seats: no `role="tablist"`, no `role="tabpanel"`, no `room-tab-`/`room-panel-` ids, no "Map" tab label, table with caption present; loading, error and missing states unchanged |
| `SeatsView.test.tsx › Edit layout` | Link with correct `href` only when `editHref` is given and the room is found; shown with zero seats; absent without `editHref` (Manager/User case) |
| `SeatsView.test.tsx` existing cases | Add seats button, notice, truncated text, rows, `onOpen` markup still pass after the wrapper change |
| `SeatsView.test.tsx › tokens` (existing, L184+) | Update if it asserted the tab classes |
| `seat-actions.test.ts › canManageSeats` | `manager`, `user`, `null` false; `admin` true (add the case only if missing) |
| `RoomMapSection.test.tsx`, `RoomsView.test.tsx` | Unchanged, must stay green (Manager list and `editHref` behaviour) |

## Approach
1. Add `room-href.ts` + test; delete `room-tabs.ts` + test.
2. `SeatsView.tsx`: drop the tabs and map slot, add `editHref` link in the header row; update its tests.
3. `SeatsPage.tsx`: remove tab/map code, use `roomSeatHref`, pass `refresh` straight to `useSeatActions`, pass `editHref` for Admin. Keep `roomId` (needed by `useSeatActions`).
4. Remove `seatsCopy.tabs`. Grep for leftovers (AC4).
5. Run `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. Manual: User (redirect), Manager and Admin at desktop and 390 px: seat list, `?seat=` deep link, close panel keeps the URL clean, Edit layout only for Admin, old `?tab=map` link.

Rules: R1 (ui only, `@/` for lib); R4 (layout editor, Rooms list and check-in untouched; no server change, so the "UX only" note of the spec holds: APIs stay open as today); R5 (pure helper and view tested); D36 (the "Edit layout" label stays in `copy/roomlayout.ts`).

## Specialist input used
None (fast lane).

## Assumptions
- **Builds on SIM-116 and SIM-115 plans** (`work/tickets/SIM-116/plan.md`, `work/tickets/SIM-115/plan.md`, not implemented yet). SIM-116 moves "View on map" and search seat links to `/checkin?room=&seat=` for every tier, so after it no Manager/Admin link needs the room-detail map; SIM-115 adds "Manage seat" on the check-in panel linking to `/rooms/<room>?seat=<seat>`, which this ticket keeps working (`?seat=` opens the detail, AC1). Neither plan edits `SeatsPage.tsx`, `SeatsView.tsx`, `room-tabs.ts` or `copy/seats.ts`, so there is no file overlap; the only link is functional (the Map tab must not be removed before SIM-116 moves the map links, hence `Depends on`). Implement after both are merged on the batch branch.
- **PNG export flag (Finding 2).** Removing the Map tab removes no existing export. SIM-116's uncovered DSH-02 export AC is unaffected and still needs a follow-up ticket (SIM-116b) on the check-in map; flagged for the orchestrator/Ming.
- **Edit layout moves to the room detail header (Finding 1), Admin only.** The ticket Scope says "no layout editor entry" for Manager and "Admin keeps ... the layout editor", but its file list does not say where the Admin link goes; the header row next to Add seats is the smallest placement. If Ming prefers it on the Rooms list card instead, that is `RoomsView.tsx`/`RoomCard` and a different plan.
- The old rule "Edit layout hidden when the layout is truncated" (`RoomMapSection.tsx:136`) was driven by the map data and cannot be known without loading the layout; the room detail link is always shown to Admin. The editor already has its own gate (`EditorGateView`, `editor-page.ts`), so no new refusal path is needed. A decision for Ming only if he wants the old hide rule kept (it would need the layout request on the room page, which this ticket removes).
- `RoomMapSection`'s `editHref` prop and its test stay (R4): after this ticket no caller passes it; removing it is a follow-up to avoid dead-code churn in a file outside the ticket's list. Reviewer may ask to remove it; if so, add `RoomMapSection.tsx` and its test to the list.
- Users never reach `/rooms/<code>` (client redirect, `RoomsRedirect`); the "every tier" in AC1 is checked as Manager/Admin plus the redirect.
- Legacy `/rooms/<code>?tab=map` is ignored (shows the seat list); the User redirect already drops it (`rooms-redirect.test.ts:24`).
- Size: about 80 lines of product code removed or changed and about 60 of tests; one implement/review cycle.

## Blocking questions
None.

## Split proposal
None.
