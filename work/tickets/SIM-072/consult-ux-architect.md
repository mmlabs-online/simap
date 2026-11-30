# Consult — ux-architect (SIM-072, 2026-11-30)

## Findings

**Current structure**
- `src/ui/checkin/CheckinView.tsx` renders a `page-content` column with an `h1` title, a switcher row, then the body. The body is an `h2` room heading plus a grid of `[map | 75-unit "Who's here" card]`. The page already fits the viewport from `lg` (`lg:h-full`, `lg:min-h-0`, `grid-rows-[minmax(0,1fr)]`).
- `CheckinButtonSlot` is `fixed right-4 bottom-… lg:bottom-6` and is rendered outside the body. It must become in-flow on desktop.
- `src/ui/RoomSwitcher.tsx` (`RoomSwitcherView`) is a native `<select>` plus a Go button. It is used only by `CheckinPage`, which wires the `selected` state, `visibleSelection`, `checkinGoTarget` and `router.push`.
- `RoomMapSection` hardcodes `useState<Zoom>(2)` and always renders a Card with the "Room map" heading and `panHint`. It has a `fill` prop.
- `RoomMap` renders `ZoomControl` above the scroll region, inside the `fill` flex column. Effective zoom is `clampZoom(zoom, allowed)`, and `allowed` comes from `allowedZooms(list.bounds)`. A "zoom limited" status `<p>` also sits above the map.
- `ZoomControl` renders all four levels (`ZOOM_LEVELS`) and disables the ones not in `allowed`. It is also used by `EditorToolbar` and by `SeatsPage` via `RoomMap`.
- `src/lib/sprites/walk.ts`: `STEP_MS = 250`, `MAX_WALK_MS = 3000`. `walk.test.ts` (lines 234–242) derives its expectations from the constants, so it should survive the change.
- Nav label: `src/ui/copy/shell.ts:54` `nav.checkin`. `AppShellView.test.tsx` lines 185–193 assert it, and line 193 hardcodes `Check in` in a regex, so it must change to "Home".
- `HomeSwitch` (`HomePage.tsx`) shows `CheckinPage` at `/` for the User tier, so the new layout also covers `/`.
- `checkinCopy.title` and `roomHeading` become unused after this ticket. Check for other users, then remove them.
- `screen-tokens.test.ts` lists `ZoomControl.tsx` and `RoomMapSection.tsx`. Any new or changed file must follow the D87 tokens, with no hardcoded colours. Check that test when adding a new picker file.

## Recommendations

1. **Layout (`CheckinView`)**
   - Remove the `h1`, the room `h2` and the switcher row.
   - Use `lg:grid lg:h-full lg:grid-cols-[--spacing(72)_minmax(0,1fr)] gap-4`, with `lg:min-h-0` on the aside and on the map cell.
   - Aside, as a flex column: picker on top; the "Who's here" section with `flex-1 min-h-0 overflow-auto`; the button slot at the bottom (`shrink-0`).
   - Below `lg`, stack in this order: picker, map, "Who's here". Use `order-*` or a single grid with explicit placement, since the aside wraps the picker, list and button.
   - Keep the `h2` for "Who's here" (`aria-labelledby`). Add an `sr-only` `h1` for landmark accessibility. This is a small interpretation of "no title"; flag it in the plan.
   - Keep the picker outside the `state.kind` branch, so it shows in loading, error and noSeat states. Otherwise a user with no seat cannot switch rooms. Today the switcher is shown in every state.

2. **Button slot**
   - Prefer a single mount of `CheckinButton`, since it likely holds flow state and a double mount could double popups or IDs.
   - Place the slot inside the aside and use responsive classes: `fixed … lg:static lg:pointer-events-auto`. `fixed` ignores DOM position below `lg`, so the floating behaviour is kept there.
   - Check `CheckinButton.tsx` (not read) for FAB-specific styling. Make it full width in the sidebar if needed.

3. **Picker**
   - Turn `RoomSwitcherView` into a combobox using the ARIA 1.2 pattern:
     - input `role="combobox"` with `aria-expanded`, `aria-controls` and `aria-activedescendant`;
     - a listbox with `role="option"` rows;
     - Arrow keys, Enter, Esc, Home and End.
   - Put the filter in a pure lib function, for example `filterRooms(rooms, query)` in `src/lib/room-switcher.ts`.
     - Normalise with NFD plus stripping combining marks, plus an explicit `đ/Đ → d` mapping (NFD does not decompose `đ`), then lowercase.
     - Match on code or name.
   - Selecting calls `router.push(checkinGoTarget(pathname, code, shownCode))` directly. This replaces `onGo` and the local `selected` state and its effect in `CheckinPage`. `checkinGoTarget` already returns null for a no-op.
   - Closed, the input shows `code - name` of the current room. Open or focused, it lists all rooms and filters as you type. An empty result shows a "No rooms match" row (add to `shell.ts` copy). Keep the accessible label via `aria-label`.
   - Drop the `go` and `placeholder` copy if they become unused. Update `RoomSwitcher.test.tsx`.
   - Do not add a library (stack rule). A hand-rolled combobox is fine.

4. **Zoom stepper and default**
   - Add props to `RoomMapSection`: `defaultZoom?: Zoom` (default 2) and `zoomControl?: "buttons" | "stepper"`. Pass them through to `RoomMap` and `ZoomControl` as `variant`.
   - Check-in passes `defaultZoom={1}` and `"stepper"`. `SeatsPage` and the editor stay unchanged.
   - Stepper in `ZoomControl` (`variant="stepper"`): a `-` button, an `x1` text (`aria-live="polite"`) and a `+` button.
     - Compute the previous and next level from `allowed` (sorted). Disable `-` and `+` at the ends.
     - Add "Zoom out" and "Zoom in" labels to `roomlayoutCopy`, and keep `role="group"` with the zoom label.
     - Add a pure helper `stepZoom(zoom, allowed, dir)` in `src/lib/sprites/zoom.ts` for unit tests.
   - Overlay placement: the control sits at the bottom-left over the map, not above it.
     - In `RoomMap` with `fill`, wrap the scroll region and the control in a `relative` container, with the control `absolute bottom-3 left-3 z-10`.
     - The control must sit outside the scrolling element so it does not scroll away.
     - It needs a surface background from the tokens so it reads over the canvas.
     - Offset it so it does not cover the horizontal scrollbar.
     - Move or keep the `zoomLimited` note so it does not break the fill height.
   - Check what `clampZoom` does if the requested zoom is below the lowest allowed level.
   - For check-in, hide the "Room map" heading and `panHint` row and drop the Card padding (a `bare` or `hideHeader` prop), so the map fills the area as in the mockup. The scroll region already has an `aria-label` (`regionLabel`).

5. **Walk speed**
   - `STEP_MS = 357` (250/0.7 = 357.14) and `MAX_WALK_MS = 4300` (3000/0.7 = 4285.7). Update the doc comment above them.
   - Pose stepping derives from `pos`, not time, so the animation scales automatically.
   - `walk.test.ts` line 241 requires `path.length - 1 > MAX_WALK_MS / STEP_MS`. The ratio is about 12.04, the same as before, but run it.
   - The earlier grep shows no other consumers of `STEP_MS` outside `walk.ts` and its test.

6. **Nav**
   - Set `nav.checkin: "Home"`. Update the `AppShellView.test.tsx` test title (line 185) and the hardcoded regex (line 193).
   - Search for other tests or e2e text referencing the nav label "Check in".

7. **Tests (R5)**
   - Room filter: code, name, diacritics, `đ`, empty result.
   - `stepZoom` and stepper disabled ends with a limited `allowed`.
   - `defaultZoom` 1 vs 2 in `RoomMapSection`.
   - Walk constants.
   - Nav label.
   - `CheckinView` markup: no visible title, button inside the aside, picker present in every state.

## Risks
- **Double mount of the button** could double popups or IDs (see Recommendation 2). The button's behaviour must not change. R7 and `apiFetch` are not otherwise affected (UI only).
- **Fit-viewport on `lg`**: every flex or grid ancestor of the scroll regions needs `min-h-0`, or the page will scroll. The existing `page-content max-w-none!` plus `lg:h-full` relies on the shell giving a height; verify against `AppShellView`.
- **Combobox accessibility** is the largest new surface. Focus stays on the input, the listbox closes on blur, and the click-versus-blur race on options needs `onMouseDown` preventDefault.
- **Overlay stepper versus seat overlay**: z-index must put the stepper above the canvas and seat tags, and it must not block clicks on seats beyond its own box.
- **Mobile (390 px)**: the picker width must not cause horizontal scroll. The floating button and bottom nav offset (`spacing(20)`) are unchanged.
- **1x default** on large rooms gives small characters and tags. This is the requested behaviour.
- **Dropped `h1`**: an `sr-only` heading keeps screen-reader landmarks.

## Open questions
- What should the picker show while the rooms list is loading or has failed? Planner default: disabled, with the placeholder.
- When `shownCode` is null (noSeat or loading), the picker shows a "Select a room" placeholder. Is that acceptable?
- Sidebar width: the mockup suggests about 15–20% of the width. I suggest a fixed 18–19rem (`--spacing(72)` to `76`), unconfirmed.
- Does `CheckinButton.tsx` assume floating (FAB) styling? I did not read it; the planner should check before choosing the in-sidebar style.
- Below `lg` the button stays floating (planner default in the ticket notes).

Files read: work/tickets/SIM-072/ticket.md, work/tickets/SIM-072/mockup.png, src/ui/checkin/CheckinView.tsx, src/ui/checkin/CheckinPage.tsx, src/ui/RoomSwitcher.tsx, src/ui/roomlayout/RoomMapSection.tsx, src/ui/roomlayout/RoomMap.tsx, src/ui/roomlayout/ZoomControl.tsx, src/lib/sprites/walk.ts.
