Status: READY

# Plan — SIM-073: Room detail: "Seats" and "Map" tabs, map loads only when its tab opens

## Scope summary
From ticket.md (Ming, 2026-11-30): "two horizontal tabs, first the seat list and the info of the user at each seat,
second the map; the map starts loading only when the user switches to tab 2; an Admin can edit the map, other roles
only view it."
Spec `docs/spec-v1.md` LAY "Room view (all roles)": `/rooms/<code>` shows the saved pixel layout read-only with LAY-06
overlays, zoom and pan, and opens the seat detail (SEA-05) on click or keyboard focus. The spec does not fix where the
map sits, so there is no conflict. Editing is already Admin-only (`canManageSeats`, `src/ui/seats/seat-actions.ts:186`).
Ticket scope: tab bar under the room header (shared `TabBar`), Seats default, Map lazy, `?tab=map` in the URL, labels
in `src/ui/copy/seats.ts`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Two tabs, Seats default with list and occupant info; Map shows map with zoom, pan, seat detail on click | `SeatsView.test.tsx › renders tablist with Seats selected and the table; map panel hidden`; local run: click a seat on the map opens the panel |
| 2 | No layout request on open; first switch to Map starts it; Seats then Map again makes no second request | `room-tabs.test.ts › mapEnabled stays true once Map was opened`; `SeatsPage` level: `SeatsPage.test.tsx › no layout fetch before Map, one after, none on re-open` (if the page cannot be rendered in the existing test setup, test the gating hook `useOpenedOnce` plus a network-tab check in the local run, recorded in impl-log) |
| 3 | `?tab=map` opens Map and loads it; `?seat=<code>` opens the detail on either tab | `room-tabs.test.ts › parseRoomTab` (none, "map", "seats", unknown, duplicate), `› roomHref` (tab+seat combos); local run of `/rooms/<code>?tab=map&seat=<code>` and `?seat=<code>` |
| 4 | Admin sees "Edit layout" on Map; Manager and User do not | `SeatsPage`/`RoomMapSection` level test with tier admin, manager, user (`editHref` defined only for admin), reusing the existing `canManageSeats` tests; local run per role if available |
| 5 | Keyboard (arrows, roving focus) and 390 px without horizontal scroll | TabBar is shared and already covered by `tab-keys` tests; `SeatsView.test.tsx › tab ids/aria-controls match panels`; manual check at 390 px |

## Ming verification after merge
Visual check on a real phone at 390 px and that the map request appears only after tapping Map (browser network tab).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/seats/room-tabs.ts` (new) | Pure: `ROOM_TABS = ["seats","map"]`, `DEFAULT_ROOM_TAB`, `parseRoomTab(values)` (same rule as `parsePortalTab`), `roomHref(pathname, {tab, seat})` (default tab omitted; both params kept), `tabId`/`panelId` | Pure logic first; keeps `?tab` when a seat opens or closes | no |
| `src/ui/seats/room-tabs.test.ts` (new) | Unit tests for the above | R5 | no |
| `src/ui/seats/SeatsPage.tsx` | Read `tab` from `searchParams`; `mapOpened` state (set true when tab is map, never reset); pass `roomId` to `useRoomLayout` only when `mapOpened` (else `null`); `useCatalogImages` already follows `mapView` (undefined until loaded, so no fetch; verify); `openSeat` and close/delete replace use `roomHref` keeping the tab; `refreshAll` only reloads the map when opened; `onSelectTab` does `router.replace(roomHref(...))` keeping `seat`; pass `tab`, `onTabChange`, map node to `SeatsView` | Lazy load and URL state | no |
| `src/ui/seats/SeatsView.tsx` | Replace the map slot above the table with `TabBar` (under header and notice) and two `role="tabpanel"` regions; Seats panel holds truncated notice, empty state, table; Map panel holds `map` (render the panel only when `tab === "map"` or already opened, hide the other with `hidden`) | Tabs UI | no |
| `src/ui/copy/seats.ts` | Add `tabs: { label: "Room sections", seats: "Seats", map: "Map" }` | D36 | no |
| `src/ui/seats/SeatsView.test.tsx` | Update the "map slot above the table" test (line ~152) to the tab structure; add tab/panel tests | Existing test breaks by design | no |
| `src/ui/seats/SeatsPage.test.tsx` (new, only if feasible) | Gating tests for criteria 2 and 4 | Verifies lazy load | no |

No High path files. `src/ui/roomlayout/RoomMapSection.tsx` is NOT edited.

## Data model / migration
None.

## API contract
None. (Existing layout and catalog endpoints are only called later.)

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `room-tabs.test.ts › parseRoomTab defaults to seats for none, unknown, duplicate` | criterion 3 |
| `room-tabs.test.ts › parseRoomTab returns map for a single "map"` | criterion 3 |
| `room-tabs.test.ts › roomHref keeps tab and seat, omits the default tab, encodes the seat` | criteria 3 |
| `SeatsView.test.tsx › Seats tab selected by default and shows the table` | criterion 1, 5 |
| `SeatsView.test.tsx › Map tab shows the map slot and hides the table` | criterion 1 |
| `SeatsView.test.tsx › tab ids and aria-controls match panels` | criterion 5 |
| `SeatsPage.test.tsx › no layout request before Map; one after; none on re-open` (or hook-level equivalent) | criterion 2 |
| `SeatsPage.test.tsx › Edit layout link for Admin only` (Admin, Manager, User) | criterion 4 |
| Edge cases: `?tab=map&tab=seats` (duplicate → Seats), `?tab=MAP` (unknown → Seats), invalid `?seat` still shows the panel error on either tab | Domain focus: empty/null input |

## Approach
1. Add `room-tabs.ts` with tests (pure, copied pattern from `portal-state.ts:14-27`; reuse `nextTabIndex` via TabBar).
2. Add copy in `src/ui/copy/seats.ts`.
3. `SeatsPage`: derive `tab`; `const [mapOpened, setMapOpened] = useState(tab === "map")`; effect sets it true when `tab === "map"`. Call `useRoomLayout(seatsApi, mapOpened ? roomId : null)` (it already skips null, `SeatsPage.tsx:68`; confirm in `useRoomLayout.ts` that a later non-null id fetches once and that going back to Seats does not unmount or refetch because `mapOpened` never resets). Update all `seatHref` uses (lines 80, 106, 225) to `roomHref` with the current tab so the tab survives open and close of the seat panel.
4. `SeatsView`: render `TabBar` (underline variant, `tabIdOf`/`panelIdOf` from `room-tabs.ts`), then the two panels. The map `ReactNode` is built by `SeatsPage` but `RoomMapSection` mounts only once the Map panel is shown; since `useRoomLayout` is already gated, a loading state shows first via the existing `state`.
5. Update and add tests; run format, typecheck, check:layers, test, build.
Rules: R1 (UI only imports ui/lib; no server import), R4 (stay inside this list), R5 (tests with logic), D36 (copy file).

## Specialist input used
None (fast lane, no consult).

## Assumptions
- Builds on SIM-072's plan, which runs and merges first. SIM-072 changes `src/ui/roomlayout/RoomMapSection.tsx` (default zoom and zoom-control variant props; the room detail page keeps 2x default and 1x–4x buttons as defaults). This ticket does not edit that file, so no rebase conflict is expected; if SIM-072 changes the `RoomMapSection` props used at `SeatsPage.tsx:211-217`, rebase onto it and adjust only that call.
- `?seat=` keeps working on both tabs; opening a seat from the map keeps `?tab=map`, from the list stays on Seats (planner default per ticket).
- The Seats tab panel renders the table even when the map was never opened; the map `RoomMapSection` is not mounted before Map is opened. After first open, the Map panel stays mounted (hidden) so state and data persist.
- Switching tabs uses `router.replace` (no history entry per tab), as My Portal does.
- Hotspot: `SeatsPage.tsx` / `SeatsView.tsx` have no other open ticket known to edit them; SIM-072 targets the check-in page.

## Blocking questions
None

## Split proposal
None (estimated under 250 changed lines).
