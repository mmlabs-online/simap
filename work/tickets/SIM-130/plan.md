Status: READY

# Plan — SIM-130: Check-in view: drag to resize the side panel against the map

## Scope summary
- Ticket scope: "A vertical drag handle between the side panel column and the map column on desktop (`lg`)"; "Panel width bounds: minimum = today's width (`--spacing(75)`, 300 px); maximum = 50% of the viewport width"; "Keyboard and screen-reader support for the handle."
- Out of scope (ticket): no handle at 390 px; no persistence of the width; no change to chat / Online contents.
- `work/decisions.md` D131 (2026-12-03): "side panel is resizable on desktop: a drag handle between the side panel and the map; panel width at least today's 300 px and at most 50% of the viewport width; no handle at 390 px (panel below the map)."
- D91 (zoom, per ticket notes): a window resize never changes the map zoom; the same holds for a splitter drag (no re-fit). Verified: `RoomMapSection` fits only when `fitKey` changes (`src/ui/roomlayout/RoomMapSection.tsx:43-66`), not on frame size, so changing the column width does not re-fit. No code change needed there.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | On desktop a drag handle sits between panel and map; dragging changes panel width, map takes the rest | Test `CheckinView › renders a separator handle only in room state, hidden below lg` (markup has `role="separator"`, `aria-orientation="vertical"`, classes `hidden lg:block`); grid uses `var(--checkin-panel,300px)` + `minmax(0,1fr)`; manual drag at 1280 px |
| 2 | Width never below 300 px or above 50% viewport; drag past a bound stops there | Unit `clampPanelWidth` tests in `src/lib/checkin-panel-width.test.ts` (below min, above max, in range); manual drag past both ends |
| 3 | Window shrink: width above new 50% shrinks to new max, never below 300 | Unit: `clampPanelWidth(900, 1000)` = 500; `clampPanelWidth(900, 500)` = 300 (viewport < 600, min wins); component re-clamps on `resize` (manual: shrink window) |
| 4 | Focusable `separator` with `aria-valuenow/min/max`, English label; arrows step, Home/End jump to bounds | Markup test: `tabindex="0"`, `aria-valuenow="300"`, `aria-valuemin="300"`, `aria-label` from copy. Unit `panelWidthForKey` tests: ArrowLeft/Right +-step, Home = min, End = max, other keys = null |
| 5 | At 390 px no handle, layout unchanged | Markup test: handle has `hidden lg:block`; existing grid tests unchanged (`grid-cols-[minmax(0,1fr)]`); manual at 390 px |

## Ming verification after merge
- Drag feel on a real desktop browser (1280 and 1920 px), touch-pad and mouse; window shrink behaviour; 390 px phone shows no handle.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/checkin-panel-width.ts` | New pure helpers: `PANEL_MIN_PX = 300`, `PANEL_KEY_STEP_PX = 32`, `panelMaxPx(viewport)` = `max(min, floor(viewport/2))`, `clampPanelWidth(w, viewport)`, `panelWidthForKey(key, w, viewport)` (ArrowLeft/Right, Home, End; returns null for other keys) | Pure logic first (rule 6); lib layer | No |
| `src/lib/checkin-panel-width.test.ts` | New unit tests | R5 | No |
| `src/ui/checkin/PanelSplitter.tsx` | New client component: the handle (`role="separator"`, `aria-orientation="vertical"`, `tabIndex=0`, `aria-valuenow/min/max`, `aria-label`, `hidden lg:block`, `touch-none`, `cursor-col-resize`). Pointer events with `setPointerCapture`, drag sets width = pointer x minus the container's left edge (page-content padding), clamped; `select-none` on body while dragging is not needed because pointer capture plus `preventDefault` on pointerdown avoids selection; keyboard via `panelWidthForKey`. Props: `width`, `viewport`, `containerRef`, `onChange` | Keyboard, pointer and ARIA support | No |
| `src/ui/checkin/CheckinView.tsx` | Add `"use client"`-compatible state (`useState` width, `useEffect` window `resize` listener re-clamping, initial viewport from `window.innerWidth` in effect; SSR default = min). Root gets `style={{"--checkin-panel": `${width}px`}}`; grid class `lg:grid-cols-[var(--checkin-panel,300px)_minmax(0,1fr)]`; map column div gets `relative` and renders `<PanelSplitter>` as first child in room state only. Children props keep identity so the map does not re-render per move | The feature | No |
| `src/ui/checkin/CheckinView.test.tsx` | Update grid-class assertion (line 31) and add splitter markup tests | R5 | No |
| `src/ui/copy/checkin.ts` | Add `panelSplitter: { label: "Resize side panel" }` | UI copy lives in `src/ui/copy` (D36) | No |

## Data model / migration
None

## API contract
None

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `checkin-panel-width.test.ts › panelMaxPx` | 50% of 1280 = 640; 1920 = 960; viewport < 600 returns 300 (min wins) |
| `› clampPanelWidth` | below min -> 300, above max -> max, in range unchanged, NaN/non-finite -> 300, shrink case 900 at 1000 -> 500 |
| `› panelWidthForKey` | ArrowRight +step, ArrowLeft -step, clamped at both bounds, Home = 300, End = max, "a" = null |
| `CheckinView.test.tsx › splitter` | separator present with aria attrs and label in room state, `hidden lg:block`; absent in loading/error |
| `CheckinView.test.tsx › lg grid` (updated) | new grid-cols value with the CSS variable |

## Approach
1. Write the lib helper and tests first.
2. Add copy string.
3. Build `PanelSplitter`; during a drag update state through `onChange` (map node reference is stable, so React skips re-rendering it); use pointer capture on the handle so no window listeners are needed for drag.
4. Wire into `CheckinView`; keep all existing classes except the grid column template; below `lg` the variable is ignored because the template only applies at `lg`.
5. No map re-fit (D91). No persistence (out of scope).
6. Rules: R1 (ui imports lib via `@/`, no server code); R3/R2 not affected. Run `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

## Specialist input used
None (fast lane).

## Assumptions
- Keyboard step 32 px (not specified in the ticket; ticket says "in steps").
- "Viewport width" = `window.innerWidth`; the panel max is 50% of that, floored, and never below 300 px.
- First client render uses 300 px (same as today) so there is no hydration mismatch; the clamp effect runs after mount.
- Hotspot: `CheckinView.tsx` / `CheckinView.test.tsx` may be touched by other open check-in tickets; expect a rebase. Not checked against the board beyond this ticket.
- Persistence stays out of scope (ticket); can be a follow-up if Ming wants it (like D95).

## Blocking questions
None

## Split proposal
None (well under ~400 changed lines).
