Status: READY

# Plan — SIM-072: Check-in page: sidebar layout, stepper zoom defaulting to 1x, slower walk, "Home" nav label

## Scope summary
- `docs/spec-v1.md` PRE-01 (lines 702-708): "a 'Home' nav entry ... The check-in view's nav entry is labelled 'Home'
  for every tier, with the same icon (Ming, 2026-11-30; it was 'Check in')." and "the room map (LAY-06 overlays, zoom,
  pan, seat detail on click), a 'Who's here' list beside the map (below it at 390 px), a room switcher, and a floating
  'Check in' or 'Check out' button. On desktop the view uses the full content width and fits the viewport: the map
  frame takes the remaining height and scrolls inside, the page itself does not scroll."
- PRE-06 (line 773): "'Who's here' lists the members checked in to the shown room ..." (content unchanged here).
- PRE-07 (lines 784-789): walk-in / walk-out, "A click or any key skips to the end state. With
  `prefers-reduced-motion`, the character is shown seated (or gone) with no walk." (unchanged; only speed changes).
- Spec change log line 1045: "PRE-01 amended (Ming, SIM-072): the check-in view's nav entry is labelled 'Home' for
  every tier (was 'Check in'); icon unchanged."
- Ticket Notes (Ming, 2026-11-30): default check-in zoom x1; walk at about 0.7x speed for every walk, cap about
  4.3 s; layout as `mockup.png`; Check in / Check out button at the bottom of the sidebar; no page title, no room
  heading.
- Mockup (`work/tickets/SIM-072/mockup.png`): left column = "Room list dropdown (allow search)" on top, "Online in
  room list user." box below, empty box at the bottom; right = "Room Map area"; bottom-left of the map "Zoom
  control" `- x1 +`.
- D36 (UI copy in `src/ui/copy/*`), D52 (pixel end-user surface), D87 (design tokens, enforced by
  `src/ui/screen-tokens.test.ts`).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Desktop: left sidebar (picker on top, "Who's here" below), map on the right filling the rest; page does not scroll, map and list scroll inside | `CheckinView.test.tsx › lg grid: sidebar column then map column, map spans all rows` and `› Who's here cell scrolls inside (lg:min-h-0 lg:overflow-auto)` and `› root fits the viewport (lg:h-full lg:min-h-0)`; local run at 1440x900 (`pnpm dev`): `document.scrollingElement.scrollHeight === innerHeight`, list and map scroll on their own |
| 2 | Desktop button at the bottom of the sidebar (not floating); no "Check in" title and no room heading | `CheckinView.test.tsx › exactly one data-slot="checkin-button", last in DOM, fixed below lg and lg:static in row 3 of column 1`; `› h1 is sr-only, no text-display, no room heading` (state "room" no longer has `roomHeading`); local run screenshot |
| 3 | Picker filters by code or name (diacritics), choosing navigates like today, keyboard, accessible label | `room-switcher.test.ts › filterRooms ...` (code, name, diacritics, `đ`, empty query, no match, trims); `room-switcher.test.ts › pickerKey ...` (ArrowDown/Up/Home/End/Enter/Escape/Tab); `RoomSwitcher.test.tsx › combobox markup` (role, aria-expanded, aria-controls, aria-autocomplete, label); `› options list marks the active option aria-selected and shows the no-match row`; local run: type "phong" finds "Phòng ...", Enter opens it, URL `?room=<CODE>` via `router.push` (back button returns) |
| 4 | Check-in map opens at 1x; stepper `- x1 +` at map bottom-left steps one allowed level, disabled at the ends | `zoom.test.ts › stepZoom ...`; `RoomMap.test.tsx › ZoomStepper ...` (disabled ends with `allowed=[1,2]`, `x1` text, aria-labels); `RoomMapSection.test.tsx › passes defaultZoom and zoomControl to RoomMap (defaults 2 / buttons)` (RoomMap mocked); `CheckinView.test.tsx › CHECKIN_MAP is 1x stepper bare`; local run: stepper sits over the map bottom-left and does not scroll with the canvas |
| 5 | Walks 1/0.7 slower per tile (357 ms), cap about 4.3 s; skip and reduced motion unchanged | `walk.test.ts › timing constants are 357 ms per tile and a 4300 ms cap`; existing symbolic tests at `walk.test.ts:234-242` stay green; existing skip / reduced-motion tests unchanged and green |
| 6 | Nav shows "Home" (same icon) for User, Manager, Admin; hrefs and order unchanged | `AppShellView.test.tsx › every tier labels the check-in entry Home; user first link is /, manager and admin have /checkin` (updated from line 185-194), plus the existing href/order tests unchanged |
| 7 | 390 px: no horizontal scroll, "Who's here" below the map | `CheckinView.test.tsx › DOM order picker, map, Who's here, button; single column grid-cols-[minmax(0,1fr)] below lg`; local run at 390 px: `scrollWidth === clientWidth` |
| 8 | Room detail page and layout editor still default to 2x with 1x-4x buttons | `RoomMapSection.test.tsx › defaults: zoom 2, buttons`; existing `RoomMap.test.tsx › ZoomControl renders 1x/2x/3x/4x` unchanged; `EditorToolbar` / `SeatsPage` call sites not edited (diff check) |

## Ming verification after merge
- Visual check of the check-in page on desktop and on a real phone (390 px) against `mockup.png`, and that a
  check-in walk looks slower but still easy to follow.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/walk.ts` (lines 17-19) | `STEP_MS = 357`, `MAX_WALK_MS = 4300`; doc comment "357 ms per tile (0.7x speed, Ming 2026-11-30), a whole walk capped at 4.3 s" | Walk speed | no |
| `src/lib/sprites/walk.test.ts` | Add literal assertion of both constants | R5, notices a revert | no |
| `src/lib/sprites/zoom.ts` | Add `stepZoom(zoom: Zoom, allowed: readonly Zoom[], dir: -1 \| 1): Zoom \| null` (next lower / higher allowed level, null at the end or when `allowed` is empty) | Pure stepper logic | no |
| `src/lib/sprites/zoom.test.ts` | `stepZoom` tests | R5 | no |
| `src/lib/room-switcher.ts` | Add `filterRooms(rooms, query)` (fold with `foldText` from `@/lib/search/fold`, trim, "includes" on code or name, empty query returns all in input order) and `pickerKey(key, state, count)` (pure keyboard reducer, see Approach 4) | Pure picker logic | no |
| `src/lib/room-switcher.test.ts` | Tests for `filterRooms` and `pickerKey` | R5, Domain focus (diacritics, empty) | no |
| `src/ui/RoomSwitcher.tsx` | Replace native select + Go with an ARIA 1.2 combobox: `RoomSwitcherView({ rooms, current, onPick })` plus exported presentational `RoomPickerOptions` for tests | Searchable picker | no |
| `src/ui/RoomSwitcher.test.tsx` | Rewrite for the combobox (old select/Go assertions go) | Existing tests break by design | no |
| `src/ui/copy/shell.ts` (lines 54, 78) | `nav.checkin: "Home"`; `roomSwitcher: { label: "Room", placeholder: "Select a room", noMatch: "No rooms match", option: (code, name) => \`${code} - ${name}\` }` (`go` removed) | Nav rename, picker copy (D36; existing switcher copy lives here) | no |
| `src/ui/AppShellView.test.tsx` (lines 185-194) | Rename test, assert `>Home<` for user, manager and admin, replace the hard-coded `Check in` regex with `Home` | Nav rename | no |
| `src/ui/copy/checkin.ts` | `title: "Home"` (now only the sr-only h1, matching the nav label); keep `roomHeading` (used by `CheckinPopup.tsx:111,143`) | Accessible page name | no |
| `src/ui/copy/roomlayout.ts` (near line 38) | Add `zoomIn: "Zoom in"`, `zoomOut: "Zoom out"`, `zoomInSymbol: "+"`, `zoomOutSymbol: "-"`, `zoomStepLevel: (z) => \`x${z}\`` | Stepper copy (D36) | no |
| `src/ui/roomlayout/ZoomControl.tsx` | Add `ZoomStepper({ zoom, onZoom, allowed })` export; `ZoomControl` unchanged | Stepper variant | no |
| `src/ui/roomlayout/RoomMap.tsx` (props 62-78, render 170-219) | Optional `zoomControl?: "buttons" \| "stepper"` (default `"buttons"`); stepper branch wraps the scroll region in a `relative` box and overlays `ZoomStepper` bottom-left; buttons branch is today's markup | Stepper over the map | no |
| `src/ui/roomlayout/RoomMap.test.tsx` | Add `ZoomStepper` tests (existing `ZoomControl` tests untouched) | R5 | no |
| `src/ui/roomlayout/RoomMapSection.tsx` (props 16-29, line 42, header 80-93) | Additive optional props `defaultZoom?: Zoom = 2`, `zoomControl?: "buttons" \| "stepper" = "buttons"`, `bare?: boolean = false`; `useState<Zoom>(defaultZoom)`; pass `zoomControl` to `RoomMap`; when `bare`, omit the heading/panHint row (edit link still shows if given) and use `p-2` instead of `p-4` | Check-in 1x + stepper + map fills the area; room detail unchanged | no |
| `src/ui/roomlayout/RoomMapSection.test.tsx` | Add tests with `vi.mock("./RoomMap")` capturing props | R5, criterion 8 | no |
| `src/ui/checkin/CheckinView.tsx` | New grid layout, sr-only h1, no room heading, button slot in flow from `lg`; `CheckinViewState` "room" drops `roomHeading`; export `CHECKIN_MAP = { defaultZoom: 1, zoomControl: "stepper", bare: true } as const` | Layout | no |
| `src/ui/checkin/CheckinView.test.tsx` | Update the stale class/heading assertions (lines 8, 21-37) and add the new layout tests | Existing tests break by design | no |
| `src/ui/checkin/CheckinPage.tsx` (lines 153-156, 199-219, 242-256) | Drop `selected` state and its effect; pass `{...CHECKIN_MAP}` to `RoomMapSection`; new picker props (`current={shownCode}`, `onPick`); drop `roomHeading`; remove now-unused imports (`visibleSelection`, `checkinCopy` if unused) | Wire picker, 1x stepper | no |
| `src/ui/checkin/CheckinButton.tsx` (line 23) | Span gets `lg:items-stretch` so the button fills the sidebar width; behaviour unchanged | Sidebar button | no |
| `src/ui/screen-tokens.test.ts` (MIGRATED list ~line 80) | Add `"ui/RoomSwitcher.tsx"` so the new picker is checked against D87 tokens | D87 | no |

No High path files (checked against `loop.config.md` → High paths). `src/lib/search/fold.ts` is read-only reuse.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `walk.test.ts › timing constants are 357 ms per tile and a 4300 ms cap` (`expect(STEP_MS).toBe(357)`, `expect(MAX_WALK_MS).toBe(4300)`) | AC5 |
| `zoom.test.ts › stepZoom steps one allowed level up and down` (allowed `[1,2,3,4]`: 1→+2, 3→-2) | AC4 |
| `zoom.test.ts › stepZoom returns null at the ends and for an empty allowed` (1,-1 → null; 4,+1 → null; `[1,2]` 2,+1 → null; `[]` → null) | AC4 |
| `zoom.test.ts › stepZoom steps from a zoom that is not in allowed` (zoom 3, allowed `[1,2]`, -1 → 2; +1 → null) | AC4 edge |
| `room-switcher.test.ts › filterRooms matches code, case-insensitive` ("c3" → C302) | AC3 |
| `room-switcher.test.ts › filterRooms matches name ignoring diacritics and đ` ("phong hop" → "Phòng họp"; "dao" → "Đào"; "PHÒNG" → same) | AC3, Domain focus |
| `room-switcher.test.ts › filterRooms: empty or whitespace query returns all in order; no match returns []` | AC3, Domain focus (empty) |
| `room-switcher.test.ts › pickerKey: ArrowDown opens and moves, clamps at the last; ArrowUp clamps at 0; Home/End` | AC3 keyboard |
| `room-switcher.test.ts › pickerKey: Enter picks the active option only when open and active >= 0; Escape closes and resets; Tab closes; other keys return null` | AC3 keyboard |
| `room-switcher.test.ts › pickerKey with count 0: ArrowDown opens with active -1, Enter picks nothing` | AC3 edge (no match) |
| `RoomSwitcher.test.tsx › combobox: input role=combobox, aria-expanded=false, aria-autocomplete=list, aria-controls points at the listbox id` | AC3 |
| `RoomSwitcher.test.tsx › sr-only label for the input with shellCopy.roomSwitcher.label` | AC3 |
| `RoomSwitcher.test.tsx › closed value is "CODE - Name" of the current room, escaped; placeholder when current is null or not listed` | AC3 |
| `RoomSwitcher.test.tsx › no <select> and no Go button` | AC3 (no separate Go) |
| `RoomSwitcher.test.tsx › RoomPickerOptions: one role=option per room, active has aria-selected=true and id used by aria-activedescendant; empty list shows the noMatch row` | AC3 |
| `RoomSwitcher.test.tsx › control scale: input has min-h-control rounded-lg border-border-strong bg-surface text-label w-full` | D87, AC7 |
| `RoomMap.test.tsx › ZoomStepper: group labelled Zoom, "-" and "+" with Zoom out / Zoom in labels, level text x1` | AC4 |
| `RoomMap.test.tsx › ZoomStepper: at zoom 1 with allowed [1,2] "-" disabled and "+" enabled; at 2 "+" disabled` | AC4 |
| `RoomMapSection.test.tsx › defaults: RoomMap receives zoom 2 and zoomControl "buttons"; heading and panHint shown` | AC8 |
| `RoomMapSection.test.tsx › defaultZoom 1, zoomControl stepper, bare: RoomMap receives zoom 1 and "stepper"; no heading row` | AC4 |
| `CheckinView.test.tsx › CHECKIN_MAP is { defaultZoom: 1, zoomControl: "stepper", bare: true }` | AC4 |
| `CheckinView.test.tsx › lg grid: sidebar column then map column, map spans all rows` (`lg:grid-cols-[--spacing(75)_minmax(0,1fr)]`, `lg:grid-rows-[auto_minmax(0,1fr)_auto]`, map cell `lg:col-start-2 lg:row-span-3`) | AC1 |
| `CheckinView.test.tsx › root fits the viewport (lg:h-full lg:min-h-0); Who's here cell lg:min-h-0 lg:overflow-auto` | AC1 |
| `CheckinView.test.tsx › h1 is sr-only with checkinCopy.title, no text-display, no room heading` | AC2 |
| `CheckinView.test.tsx › exactly one data-slot="checkin-button": fixed with the tab-bar offset below lg, lg:static lg:col-start-1 lg:row-start-3` | AC2, focus restore in `CheckinPopup.tsx:49` |
| `CheckinView.test.tsx › DOM order: switcher, map, Who's here, button; below lg grid-cols-[minmax(0,1fr)]` | AC7 |
| `CheckinView.test.tsx › loading, error and noSeat still render the switcher and the button slot, no Who's here` | picker in every state |
| `AppShellView.test.tsx › every tier labels the check-in entry Home; user first link is /, manager and admin have /checkin` | AC6 |

Existing tests to keep green unchanged: `walk.test.ts:234-242` (symbolic), `RoomMap.test.tsx › ZoomControl ...`,
`CheckinButton.test.tsx` (`pointer-events-auto` still on the span), `screen-tokens.test.ts`, the copy no-literals test.

## Approach
1. **Walk speed.** `walk.ts:18-19` → 357 / 4300 (integers; 250/0.7 = 357.14, 3000/0.7 = 4285.7, rounded per the
   ticket's "about"). `plan()` at line 126 already derives the duration; the pose and bob come from progress, so
   nothing else changes. The long-path test needs `path.length - 1 > 4300/357 ≈ 12.04`, same as before (12). Add
   the literal test.
2. **Nav.** `shell.ts:54` → `"Home"`. Update `AppShellView.test.tsx:185-194` and add the Admin case. Leave
   `shellCopy.pages.checkin.title` (route skeleton title, not the nav label) unchanged.
3. **Zoom.** Add `stepZoom` to `zoom.ts`: `sorted = [...allowed].sort()`, dir -1 → last level `< zoom`, +1 → first
   level `> zoom`, else null. Add `ZoomStepper` to `ZoomControl.tsx`: `role="group"` `aria-label={zoomLabel}`,
   container `inline-flex items-center gap-1 rounded-lg border border-border bg-surface p-1 shadow-card`, kit
   `Button variant="text" size="sm"` for `-` / `+` (no raw `<button>`, `screen-tokens.test.ts:200`) with
   `aria-label` zoomOut / zoomIn and `disabled` when `stepZoom` returns null, and a `<span aria-live="polite"
   className="min-w-10 text-center text-label font-semibold text-text-primary">` showing `zoomStepLevel(zoom)`.
   In `RoomMap.tsx`, add `zoomControl` prop (default `"buttons"`). Buttons branch: today's markup byte-for-byte.
   Stepper branch: no `ZoomControl` above; keep the `zoomLimited` `<p>` in flow; wrap the scroll region in
   `<div className="relative min-h-0 lg:flex lg:flex-1 lg:flex-col">` (when `fill`), give the scroll region
   `isolate` so the seat overlay's z-10..z-30 stays inside it, and place `<div className="absolute bottom-3
   left-3 z-10">` with `ZoomStepper zoom={effective} allowed={allowed}` after the scroll region (outside the
   overflow element, so it does not scroll away). In `RoomMapSection.tsx` add the three optional props with
   defaults that reproduce today exactly (2, `"buttons"`, not bare); do not restructure the component (SIM-073
   batch note).
4. **Picker (pure first).** In `room-switcher.ts`:
   `filterRooms(rooms, query)`: `q = foldText(query.trim())`; `q === ""` → `rooms`; else rooms where
   `foldText(code).includes(q) || foldText(name).includes(q)`.
   `pickerKey(key, { open, active }, count)` returns `{ open, active, pick?: number, reset?: true } | null`:
   ArrowDown → open, `active = open ? min(active + 1, count - 1) : (count > 0 ? max(active, 0) : -1)`; ArrowUp →
   open, `active = max(active - 1, count > 0 ? 0 : -1)`; Home / End (only when open) → 0 / count - 1; Enter → when
   open and `0 <= active < count` `{ open: false, active: -1, pick: active }`, else null; Escape → when open `{
   open: false, active: -1, reset: true }`, else null; Tab → `{ open: false, active: -1 }`; others → null (the
   input handles them). The component calls `preventDefault` when the result is non-null and not Tab.
   `RoomSwitcher.tsx` (`"use client"`): state `query: string | null` (null = show the current room's label),
   `open`, `active`. Input value `query ?? (currentRoom ? option(code, name) : "")`, `placeholder` copy;
   `role="combobox"`, `aria-expanded`, `aria-controls={listId}`, `aria-autocomplete="list"`,
   `aria-activedescendant` = active option id when open; `<label htmlFor className="sr-only">` with `label` copy;
   `useId` for ids. Focus or click → open (list shows all rooms; current room marked `aria-current="true"` or a
   check); typing → `query`, open, `active = 0` (or -1 if no match); pick → `setQuery(null)`, close, `onPick(code)`;
   blur → close and `setQuery(null)`. Options are `<li role="option" id aria-selected>` in a `<ul role="listbox">`
   rendered only when open, `absolute inset-x-0 top-full mt-1 max-h-72 overflow-auto rounded-lg border border-border
   bg-surface shadow-card`, inside a `relative z-40 w-full min-w-0` wrapper (above the map overlay below `lg`);
   options `min-h-control px-3 flex items-center text-label text-text-primary cursor-pointer`, active `bg-canvas`;
   `onMouseDown={e => e.preventDefault()}` then `onClick` pick (avoids the blur race). Empty result: one
   non-option `<li role="presentation">` / status row with `noMatch`. Input disabled when `rooms.length === 0`.
   Export `RoomPickerOptions` (the `<ul>`) for SSR tests. Use only D87 token classes, no `focus-visible:` /
   `focus-within:` (rely on the global focus ring for the input, as the old select did).
   `CheckinPage.tsx`: `onPick={(code) => { const href = checkinGoTarget(pathname, code, shownCode); if (href)
   router.push(href); }}` (same `router.push`, same URL, no-op for the shown room); remove lines 153-156.
5. **Layout (`CheckinView.tsx`).** Root: `page-content max-w-none! grid grid-cols-[minmax(0,1fr)] content-start gap-4
   lg:h-full lg:min-h-0 lg:content-stretch lg:grid-cols-[--spacing(75)_minmax(0,1fr)]
   lg:grid-rows-[auto_minmax(0,1fr)_auto]`. Children in DOM order:
   (a) `<h1 className="sr-only">{checkinCopy.title}</h1>`;
   (b) picker cell `min-w-0 lg:col-start-1 lg:row-start-1` holding `switcher`;
   (c) main cell `min-w-0 lg:col-start-2 lg:row-start-1 lg:row-span-3 lg:min-h-0` holding the state body (map, or
   the loading / error / noSeat card);
   (d) only in state "room": `<section aria-labelledby>` `lg:col-start-1 lg:row-start-2 lg:min-h-0
   lg:overflow-auto` with today's Who's here Card;
   (e) the single `CheckinButtonSlot`: `pointer-events-none fixed right-4 z-20
   bottom-[calc(--spacing(20)+env(safe-area-inset-bottom))] lg:pointer-events-auto lg:static lg:z-auto
   lg:col-start-1 lg:row-start-3` (drop `lg:bottom-6`). One element, one `data-slot`, so `CheckinPopup.tsx:49`
   focus restore keeps working. Below `lg` the order is picker, map, Who's here, floating button (PRE-01). No
   ancestor gets `transform` / `filter` / `contain`, so `fixed` still anchors to the viewport.
   `CheckinButton.tsx:23`: add `lg:items-stretch`. Export `CHECKIN_MAP`; `CheckinPage` spreads it into
   `RoomMapSection` (keeps `fill` and `notice`).
6. Add `ui/RoomSwitcher.tsx` to `screen-tokens.test.ts` MIGRATED; run `pnpm format:check`, `pnpm typecheck && pnpm
   check:layers`, `pnpm test`, `pnpm build`; then the local run at 1440 px and 390 px (record in impl-log).

Rules: R1 (only `src/ui` and `src/lib` touched; `RoomSwitcher.tsx` imports `@/lib/...` and `./copy`; lib stays pure,
`foldText` is lib→lib); R3, R6, R7 not affected (no server or API change); R4 (only the files above); R5 (pure
logic tested); D36 (all new strings in `src/ui/copy/shell.ts` / `roomlayout.ts` / `checkin.ts`); D87 (tokens, test).

## Specialist input used
- Frontend 1, UX 1 (grid, sidebar, sr-only h1, picker in every state): adopted; single grid with explicit `lg`
  placement instead of an `<aside>` wrapper, so the 390 px DOM order (picker, map, list) needs no `order-*` and the
  map is not duplicated.
- Frontend 2, UX 2 (one button slot with responsive classes, `lg:static`): adopted. Checked `CheckinButton.tsx`: the
  span is `items-end`; `lg:items-stretch` makes it full width in the sidebar (UX open question answered).
- Frontend 3, UX 3 (ARIA 1.2 combobox, `filterRooms` with `foldText`, `checkinGoTarget` + `router.push`, drop
  `selected` state, `onMouseDown` guard): adopted. Added a pure `pickerKey` reducer because Vitest runs in the
  `node` environment with SSR-only rendering (`vitest.config.ts:16`), so keyboard logic must be unit-testable
  without a DOM. `placeholder` copy is kept (closed state with no room; `AppShellView.test.tsx:180` uses it); `go`
  is removed.
- Frontend 4, UX 4 (`defaultZoom`, variant prop, overlay outside the scroll region, `stepZoom` in `zoom.ts`, hide
  map heading/panHint on check-in): adopted, with prop name `zoomControl` (UX) and a `bare` prop. Added `isolate`
  on the scroll region in the stepper branch because `SeatOverlay.tsx:204` uses `z-30`. New `zoomStepLevel` copy
  (`x1`, as in the mockup and ticket) instead of reusing `zoomOption` (`1x`), which stays for the buttons.
  Glyph buttons `-` / `+` from copy instead of icons (no `remove` icon in `src/lib/icons.ts`; avoids changing the
  font subset).
- Frontend 5, UX 5 (357 / 4300 integers, literal test): adopted.
- Frontend 6, UX 6 (nav rename, test update): adopted; `pages.checkin.title` left as is (frontend open question 3).
- Frontend 14, UX "remove `title`/`roomHeading`": partly rejected: `roomHeading` is still used by
  `CheckinPopup.tsx:111,143`; `title` is kept for the sr-only h1 and set to "Home".

## Assumptions
- **Spec wording conflict (flag, non-blocking):** PRE-01 (line 706) says "a floating 'Check in' or 'Check out'
  button". Ming's 2026-11-30 note in the ticket moves it to the bottom of the sidebar on desktop; below `lg` it stays
  floating. This plan follows Ming's explicit later decision; the orchestrator should ask Ming to amend the PRE-01
  wording ("floating below lg; at the bottom of the sidebar on desktop") in the spec change log. Not edited here
  (planner writes only plan.md; R4).
- "No page title": the visible h1 and room heading are removed; an `sr-only` h1 ("Home", matching the nav label)
  stays for screen readers and heading structure (both consultants). The picker shows the room.
- The sidebar list keeps the PRE-06 title "Who's here" (the mockup's "Online in room" is a sketch label).
- On check-in the map card's "Room map" heading and pan hint are hidden (`bare`) so the map fills the area; the scroll
  region keeps its `aria-label` (`regionLabel`).
- The `zoomLimited` notice stays in flow above the map in the stepper branch (rare; small height cost).
- Zoom state lives in `RoomMapSection`, initialised once from `defaultZoom`; switching rooms within the page keeps the
  member's chosen level, and `clampZoom` handles rooms that allow fewer levels. A too-large room shows no stepper (as
  today).
- Sidebar width `--spacing(75)` (300 px, today's Who's here width; the UX's 72-76 range).
- The picker shows the placeholder "Select a room" when the shown room is not in the loaded list (loading, noSeat)
  and is disabled only while the list is empty. It stays visible in loading, error and noSeat states (today's
  switcher is shown in every state).
- Picking the room already shown just closes the list (no navigation), as Go did for the current selection.
- `visibleSelection` in `src/lib/room-switcher.ts` becomes unused by the page; it and its tests stay (no dead-code
  check; removing it is a follow-up).
- Hotspots: no other ticket is in `IN_PROGRESS`, `REVIEW` or `DONE` on `work/backlog.md`. In this batch SIM-073
  runs after and does not edit `RoomMapSection.tsx` (its plan, "Assumptions"); this plan only adds optional props
  there and keeps `SeatsPage`'s call at `SeatsPage.tsx:211-217` valid without change.

## Blocking questions
None

## Split proposal
None. Estimate: about 330 product lines and 250 test lines (the test share is large because the picker keyboard and
layout are asserted in SSR tests). If the implementer finds the picker alone pushes the diff well past this, fall
back to two slices on the same branch history: slice A (walk speed, nav label, zoom stepper + 1x default, layout and
button move, keeping the old select) and slice B (searchable picker), and record it in impl-log.
