# SIM-131: Check-in view: drag to resize the side panel against the map

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/274 |

## Goal
On the check-in view a member drags the divider between the side panel (Chat / Online) and the room map to make the
chat wider, so long conversations are easier to read without losing the map.

## Scope reference
- `docs/spec-v1.md` PRE-01 and *Check-in view: side panel* (new bullet, D133, Ming 2026-12-03).

## Scope
- A vertical drag handle between the side panel column and the map column on desktop (`lg`, where the panel sits
  beside the map).
- Panel width bounds: minimum = today's width (`--spacing(75)`, 300 px); maximum = 50% of the viewport width.
- Keyboard and screen-reader support for the handle.

## Out of scope
- The 390 px layout (panel below the map): no handle there.
- Storing the chosen width across visits or devices (not asked; see open questions).
- Any change to the chat or Online tab contents.

## Acceptance criteria
- [ ] On desktop a drag handle sits between the side panel and the map; dragging it changes the panel width and the
  map frame takes the rest.
- [ ] The panel never gets narrower than today's 300 px or wider than 50% of the viewport width; dragging past a
  bound stops at it.
- [ ] If the window shrinks so the current width is above 50% of the new viewport, the panel shrinks to the new
  maximum (never below 300 px).
- [ ] The handle is a focusable `separator` with `aria-valuenow`/`min`/`max` and an English label; arrow keys
  resize it in steps, Home/End jump to the bounds.
- [ ] At 390 px (panel below the map) there is no handle and the layout is unchanged.

## Technical notes
- Files: `src/ui/checkin/CheckinView.tsx` (grid `lg:grid-cols-[--spacing(75)_minmax(0,1fr)]` becomes a width
  variable), a small splitter component in `src/ui/checkin/`, a pure clamp helper in `src/lib/`, copy in
  `src/ui/copy/`. Update `CheckinView.test.tsx`.
- Risks / open questions:
  - Map zoom: D91 says a window resize never changes the zoom; the planner should keep the same for a splitter drag
    (no re-fit), unless Ming wants otherwise.
  - Persisting the width (e.g. localStorage per device, like the sidebar choice D95) is not in this ticket; ask Ming
    if wanted.
  - Pointer capture and text selection while dragging; avoid re-rendering the map canvas on every pointer move.

## Test plan
- Unit: clamp helper (min 300, max 50% viewport, viewport smaller than 600 px); keyboard step and Home/End.
- Manual: drag on desktop at 1280 and 1920 px, shrink the window, check 390 px has no handle.

## Notes / answers from Ming
- 2026-12-03 (chat): "Có thể resize giữa map và khung chat. Tối thiểu của khung chat bằng hiện tại và tối đa là 50% màn hình."

## Handoff

### 2026-12-03 — claude — DONE
- Agent calls: 3, about 95k subagent tokens (planner×1 sonnet 28k, implementer×1 34k, reviewer×1 33k).
- Done: drag handle, clamp helpers, keyboard support. Review PASS on attempt 1 (fast lane, no consult).
- In progress / next: Ming reviews and merges the PR.
- Gotchas: created as SIM-130/D131, renumbered to SIM-131/D133 after another session merged SIM-130 and D131/D132 to main. Session branch `claude/adoring-rubin-5rygcz`. The board row is fixed in this PR because the session cannot push `main`.
