# SIM-073: Room detail: "Seats" and "Map" tabs, map loads only when its tab opens

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-11-30 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/174 |

## Goal
Split the room detail page (`/rooms/<code>`) into two horizontal tabs: the seat list with who sits there first, the
pixel map second. The map is fetched and drawn only when the member opens the Map tab, so the page opens faster.

## Scope reference
- `docs/spec-v1.md` LAY "Room view (all roles)": `/rooms/<code>` shows the saved pixel layout read-only with LAY-06
  overlays, zoom and pan, and opens the seat detail (SEA-05) on click or keyboard focus. LAY-01/LAY-05: the layout
  editor is for an Admin.
- Ming, 2026-11-30: two horizontal tabs, first the seat list and the info of the user at each seat, second the map;
  the map starts loading only when the user switches to tab 2; an Admin can edit the map, other roles only view it.
- No spec conflict: the spec does not fix where the map sits on the page. Editing is already Admin-only
  (`canManageSeats`, `src/ui/seats/seat-actions.ts:186`), and the server enforces it.

## Scope
- A tab bar under the room header with two tabs: **Seats** (default) and **Map**, using the shared `TabBar`
  (`src/ui/TabBar.tsx`, WAI-ARIA tabs, as in My Portal).
- Seats tab: today's seat table (seat code, occupant and their info, state), the Add seats action (Admin), the
  truncated notice and the empty state.
- Map tab: today's `RoomMapSection` (read-only map, zoom, pan, seat detail on click). The "Edit layout" link shows
  for an Admin only, as today; Manager and User only view.
- Lazy map: the room layout (`useRoomLayout`), atlas and catalog images are not fetched until the Map tab is first
  opened. Once loaded, switching back and forth does not fetch again.
- The active tab is in the URL (`?tab=map`; no param = Seats), so a link or reload keeps the tab and `?seat=` still
  opens the seat detail panel on either tab (planner default).
- Tab labels in `src/ui/copy/seats.ts` (D36).

## Out of scope
- The check-in page (SIM-072), the layout editor, seat actions and the seat detail panel.
- Any change to who may edit (already Admin-only).

## Acceptance criteria
- [ ] `/rooms/<code>` shows two tabs, "Seats" selected by default, with the seat list and occupant info; "Map" shows
      the room map with zoom, pan and seat detail on click.
- [ ] Opening the page makes no layout request; the first switch to "Map" starts it (loading state, then the map);
      switching back to "Seats" and again to "Map" makes no second request.
- [ ] `?tab=map` opens the page on the Map tab (and loads the map); `?seat=<code>` opens the seat detail on either tab.
- [ ] On the Map tab an Admin sees the "Edit layout" link; a Manager and a User do not.
- [ ] Tabs work by keyboard (arrow keys, roving focus) and at 390 px without horizontal scroll.

## Technical notes
- Files: `src/ui/seats/SeatsPage.tsx` (tab state from the URL, gate `useRoomLayout` / `useCatalogImages` on the Map
  tab having been opened), `src/ui/seats/SeatsView.tsx` (tab bar and panels), `src/ui/copy/seats.ts`, tests next to them.
- `useRoomLayout(seatsApi, roomId)` already skips a `null` room id: passing `null` until the Map tab is opened may be
  enough for the lazy load.
- Overlap with SIM-072 in `src/ui/roomlayout/RoomMapSection.tsx` (default zoom prop): run after SIM-072 to avoid a
  conflict; the room detail map keeps its 2x default and 1x–4x buttons.

## Test plan
- Unit: Seats is default; `?tab=map` selects Map; no layout fetch before Map is opened, one fetch after, none on
  re-open; Edit link for Admin only (Admin, Manager, User).
- Manual: desktop and 390 px; open a seat from the map and from the list.

## Notes / answers from Ming
- 2026-11-30 Ming: room detail page in two horizontal tabs (seat list with occupant info; map), map loads only when
  tab 2 is opened, Admin edits the map, User only views.
- 2026-11-30 Ming (batch 2026-11-30-1): "duyệt hết, theo mặc định hết, cho merge SIM-072, SIM-073". Plan approved (2026-11-30, batch 2026-11-30-1). Merge approved (2026-11-30, batch 2026-11-30-1). Batch question 6: default (`router.replace` for tabs; opening a seat keeps `?tab`).

## Handoff

### 2026-11-30 — claude — DONE
- Agent calls: 5, tokens ~207k total (planner×1 sonnet 34k, implementer×2 41k+26k, reviewer×2 74k+31k)
- Done: fast-lane plan (batch 2026-11-30-1, approved), attempt 1 REWORK (no test for the lazy-load gate), attempt 2 PASS (`mapEnabled` + tests, browser request counts 0/1/1); PR #174.
- In progress / next: CI, then squash-merge under the batch merge rule (medium + Merge approved).
- Gotchas: browser harness for SeatsPage (Vite + Playwright, fixtures for /api/*) in the session scratchpad `tabs/`.
