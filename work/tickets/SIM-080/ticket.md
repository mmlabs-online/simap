# SIM-080: Check-in map opens at per-map fit-to-screen zoom

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-078 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-01 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/182 |

## Goal
On the check-in view ("Home"), each room's map opens at a zoom that fits the whole map inside the map frame, so a
member sees the full room without zooming or scrolling, whatever the room's size.

## Scope reference
`docs/spec-v1.md` §6 PRE-01 (the fit-zoom bullet) and LAY "Visual style" (opening zoom per surface);
`work/decisions.md` D91 (amends D88 for the check-in view only), D88, D80.

## Scope
- A pure fit-zoom function in `src/lib/sprites/` with unit tests.
- The check-in map opens at the fit zoom on first show and on every room switch (today the previous room's zoom is
  kept on switch, because `RoomMapSection` in `src/ui/checkin/CheckinPage.tsx` has no per-room reset).
- On the check-in view only, zoom levels below 1.0× (down to 0.1×) for the opening zoom, the stepper and
  Ctrl/Cmd + wheel.

## Out of scope
- `/rooms/<code>` and the layout editor (keep D88: 1.0–4.0, opening zoom unchanged).
- An Admin-set per-room zoom, any DB or API change.
- Recomputing on window resize.
- Shrinking or hiding name tags below 1.0×.

## Acceptance criteria
- [ ] The fit zoom is the largest 0.1 step (rounded down) at which the map's layout bounds fit the map frame in both
  width and height, between 0.1× and the D88 cap (4.0× or the canvas budget); unit tests cover a small room (zooms
  in), a big room (goes below 1.0×), a wide and a tall room, and the cap.
- [ ] The check-in view opens each room at its fit zoom, measured when the room's map is first shown, at desktop
  width and at 390 px.
- [ ] Switching room recomputes the fit zoom for the new room; a window resize never changes the zoom.
- [ ] On the check-in view the stepper and Ctrl/Cmd + wheel go down to the lower of 1.0× and the fit zoom, and up to
  the D88 cap; seat overlays, name tags and click targets stay aligned at zooms below 1.0×; drawing stays
  nearest-neighbour and name tags keep their normal size.
- [ ] `/rooms/<code>` and the layout editor behave exactly as before (range 1.0–4.0, same opening zoom); existing
  roomlayout tests still pass.

## Technical notes
- Files: `src/lib/sprites/zoom.ts` (+ test), `src/ui/roomlayout/RoomMapSection.tsx`, `RoomMap.tsx`, `ZoomControl.tsx`,
  `useWheelZoom.ts`, `src/ui/checkin/CheckinView.tsx` (`CHECKIN_MAP`), `src/ui/checkin/CheckinPage.tsx`.
- Today `ZOOM_MIN = 1` is shared by every map; the lower bound must become a per-surface option, not a global change.
- Risks / open questions: the frame size must be known before the first paint at the fit zoom (avoid a visible jump
  from 1.0×); sub-1.0 nearest-neighbour drops source pixels, which D91 accepts.

## Test plan
- Unit: fit-zoom function cases above; allowed-zoom list with a lower bound below 1.0; `CHECKIN_MAP` options;
  `RoomMapSection` resets to the fit zoom when the room changes.
- Manual: check-in view with a small and a big room at desktop width and 390 px; switch rooms; resize the window;
  stepper and Ctrl + wheel below 1.0×; `/rooms/<code>` unchanged.

## Notes / answers from Ming
- 2026-12-01 (OQ-71 → D91): auto-fit; fit the whole map; below 1.0× allowed; no recompute on resize; same at 390 px;
  check-in only.

## Handoff

### 2026-12-01 — claude — DONE
- Agent calls: 5, ~277k subagent tokens (frontend-developer×1 40k, ux-architect×1 32k, planner×1 78k, implementer×1 55k, reviewer×1 71k; models per agent files).
- Done: D91 fit-to-screen zoom on the check-in view; all checks green; reviewer PASS attempt 1 with a Playwright pass at 1280 and 390 px. PR https://github.com/mmlabs-online/simap/pull/182.
- In progress / next: Ming reviews and merges; real-phone check after merge.
- Gotchas: session could only push `claude/vibrant-einstein-pxol8c`, so the board row lives on this branch, not on `main`. Board row: DONE.
