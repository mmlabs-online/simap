# SIM-072: Check-in page: sidebar layout, stepper zoom defaulting to 1x, slower walk, "Home" nav label

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-11-30 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/173 |

## Goal
Rework the check-in room view to Ming's mockup (`mockup.png`): a left sidebar with a searchable room picker and the
list of members in the room, and the map filling the rest with a compact zoom stepper. The map opens at 1x and the
characters walk more slowly, so the room reads at a glance and the walk is easy to follow.

## Scope reference
- `docs/spec-v1.md` PRE-01 (view layout: room map, "Who's here" beside the map, room switcher, floating button, fits
  the viewport on desktop), PRE-06 ("Who's here" list), PRE-07 (walk-in and walk-out).
- D52 (pixel end-user surface), D87 (Simap design tokens).
- Ming, 2026-11-30: default map zoom on the check-in page is x1; the character walks to the seat at about 0.7x the
  current speed; check-in page layout as in `mockup.png`.
- PRE-01 amended 2026-11-30 for the nav label ("Check in" → "Home", every tier); see the spec change log.
- No other spec conflict: PRE-01 says "beside the map" without a side, and gives no default zoom or walk speed. The
  250 ms per tile in `src/lib/sprites/walk.ts` is a code constant, not spec text.

## Scope
- Layout (desktop, `lg` and up), per `mockup.png`:
  - Left sidebar, fixed width: on top, a **room picker dropdown with search** (type to filter rooms by code or name;
    picking a room opens it, with no separate Go button); below it, the "Who's here" list ("Online in room"), which
    scrolls inside the sidebar; at the bottom of the sidebar, the **Check in / Check out button** (moved from the
    floating slot, Ming 2026-11-30).
  - No page title ("Check in") and no room heading above the layout (Ming, 2026-11-30): the picker shows the room.
  - Right: the room map area takes the remaining width and height. The page itself does not scroll (PRE-01).
  - The zoom control sits over the map in its bottom-left corner as a stepper: `-`, the current level (`x1`), `+`.
- Below `lg` (390 px): the sidebar content stacks, map first and "Who's here" below it (PRE-01). The picker stays on top.
- The check-in map opens at zoom 1x (today it is 2x). `-` and `+` step through the allowed levels (`allowedZooms`)
  and are disabled at the ends.
- Walk speed: every walk (walk-in, walk-out, move seat) plays at 0.7x the current speed: a step takes about
  357 ms (now 250 ms) and the cap on a whole walk goes from 3 s to about 4.3 s (Ming, 2026-11-30).
- Nav: the check-in entry in the app sidebar is labelled **"Home"** for every tier (User, Manager, Admin); the
  icon (`meeting_room`), href and order stay as they are (Ming, 2026-11-30; PRE-01 amended).
- UI copy in `src/ui/copy/checkin.ts` / `roomlayout.ts` (D36).

## Out of scope
- The room detail page (`/rooms/<code>`, `SeatsPage`) and the layout editor keep their 1x–4x buttons and 2x default.
- The button's behaviour, the popup, the seat detail panel and the polling stay as they are (only the button's
  place changes on desktop).
- New walk art (PRE-07 phase 2).

## Acceptance criteria
- [ ] On desktop the check-in page shows a left sidebar (room picker with search on top, "Who's here" below) and the
      map on the right filling the remaining space; the page does not scroll, the map and the list scroll inside.
- [ ] On desktop the Check in / Check out button sits at the bottom of the sidebar (no floating button there), and
      the page shows no "Check in" title and no room heading.
- [ ] Typing in the room picker filters rooms by code or name (Vietnamese diacritics included); choosing a room shows
      it (same URL behaviour as today's switcher); the picker works by keyboard and has an accessible label.
- [ ] The check-in map opens at 1x; a stepper `- x1 +` at the map's bottom-left changes the zoom one allowed level
      at a time, and its buttons are disabled at the lowest and highest allowed level.
- [ ] Walk-in, walk-out and move-seat walks take 1/0.7 of today's time per tile (about 357 ms per step) and are
      capped at about 4.3 s; skip and reduced-motion behaviour are unchanged (PRE-07).
- [ ] The sidebar nav shows "Home" (same `meeting_room` icon) instead of "Check in" for User, Manager and Admin;
      hrefs and order unchanged (User: first entry, `/`; Manager/Admin: `/checkin`).
- [ ] At 390 px the page has no horizontal scroll and "Who's here" is below the map.
- [ ] The room detail page and the layout editor still default to 2x with the 1x–4x buttons.

## Technical notes
- Files: `src/ui/checkin/CheckinView.tsx`, `src/ui/checkin/CheckinPage.tsx`, `src/ui/RoomSwitcher.tsx` (or a new
  searchable picker in `src/ui/`), `src/ui/roomlayout/RoomMapSection.tsx` (default zoom and zoom control variant as
  props), `src/ui/roomlayout/ZoomControl.tsx` (stepper variant), `src/lib/sprites/walk.ts` (`STEP_MS`,
  `MAX_WALK_MS`), `src/ui/copy/shell.ts` (`nav.checkin`), `src/ui/AppShellView.test.tsx`
  (asserts the "Check in" label today), tests next to each.
- `RoomSwitcherView` is used only by `CheckinPage` today (2026-11-30), so it can become the searchable picker.
- Below `lg` the button keeps its floating place (planner default; the sidebar is stacked there).
- `CheckinButtonSlot` is fixed-position today: the desktop sidebar needs an in-flow slot instead.

## Test plan
- Unit: picker filter (code, name, diacritics, empty result); stepper next/previous level and disabled ends with a
  limited `allowed`; check-in map default 1x vs room detail 2x; walk duration with the new step.
- Manual: desktop and 390 px screenshots of the check-in page against `mockup.png`; a check-in walk looks slower.

## Notes / answers from Ming
- Mockup: `work/tickets/SIM-072/mockup.png` (Ming, 2026-11-30).
- 2026-11-30 Ming: (1) yes, slow every walk (walk-in, walk-out, move seat) and scale the 3 s cap (about 4.3 s);
  (2) put the Check in / Check out button in the empty area at the bottom of the sidebar; (3) no page title and no
  room heading.
- 2026-11-30 Ming: rename the sidebar nav entry "Check in" to "Home" for every tier, keep the icon (spec PRE-01
  amended).
- 2026-11-30 Ming (batch 2026-11-30-1): "duyệt hết, theo mặc định hết, cho merge SIM-072, SIM-073". Plan approved (2026-11-30, batch 2026-11-30-1). Merge approved (2026-11-30, batch 2026-11-30-1). Batch questions 1–5: defaults (1: build as the 2026-11-30 note, PRE-01 "floating" wording amended later by Ming, M-97; 2: sr-only h1 "Home"; 3: 357 ms / 4300 ms; 4: map heading and pan hint hidden, 300 px sidebar, full-width button, "Select a room"; 5: one PR).

## Handoff

### 2026-11-30 — claude — DONE
- Agent calls: 7, tokens ~404k total (frontend-developer×1 53k, ux-architect×1 50k, planner×1 94k, implementer×2 70k+28k, reviewer×2 80k+29k)
- Done: consult, plan (batch 2026-11-30-1, approved), attempt 1 REWORK (picker click/tap appended to the label), attempt 2 PASS; PR #173.
- In progress / next: CI, then squash-merge under the batch merge rule (medium + Merge approved).
- Gotchas: session branch reused; stale SIM-071 history folded in with an `-s ours` merge (force push refused). Browser checks via a Vite + Playwright harness in the session scratchpad.
