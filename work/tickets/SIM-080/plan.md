Status: READY

# Plan — SIM-080: Check-in map opens at per-map fit-to-screen zoom

## Scope summary
- `docs/spec-v1.md` §6 PRE-01 (lines 729-736): "The map opens at a zoom chosen per map so the whole room fits the
  screen (D91; amends D88 for this view only). The "fit zoom" is the largest 0.1 step (rounded down) at which the whole
  map (layout bounds) fits inside the map frame in both width and height, measured when the room's map is first shown
  and again on every room switch. It may go below 1.0× so a big map fits too (lowest step 0.1×); it never goes above
  the canvas-budget cap or 4.0×. A window resize never changes the zoom. On this view the stepper and Ctrl/Cmd + wheel
  go down to the lower of 1.0× and the fit zoom, and up to the D88 cap. Same rule at 390 px (the frame there is the
  full content width). Below 1.0× the map stays nearest-neighbour and name tags keep their normal size (they may
  overlap, D80). No stored value, no DB change. `/rooms/<code>` and the layout editor are unchanged (D88)."
- `docs/spec-v1.md` LAY "Visual style" (line 427-428): "Each map surface sets its opening zoom: the check-in view
  opens each map at its "fit to screen" zoom, which may go below 1.0× on that view only (PRE-01, D91)".
- `work/decisions.md` D91: "…the largest 0.1 step at which the whole map fits the map frame (width and height),
  computed on first show and on every room switch, never on window resize; may go below 1.0× (lowest 0.1×) on this
  view only, so the stepper/wheel there go down to min(1.0×, fit zoom); top stays the D88 cap. Same at 390 px. Auto-fit
  only (no Admin-set value, no DB change). `/rooms/<code>` and the layout editor keep D88."
- D88: range 1.0–4.0 in 0.1 steps, capped by the canvas budget, nearest-neighbour. D80: name tags always visible in the
  presence view.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Fit zoom = largest 0.1 step (rounded down) at which the layout bounds fit the frame in width and height, between 0.1× and the D88 cap (4.0× or canvas budget); tests: small room (zooms in), big room (< 1.0), wide, tall, cap | `pnpm test` → `src/lib/sprites/zoom.test.ts` › `describe("fitZoom")` cases listed under Tests; read `fitZoom` in `src/lib/sprites/zoom.ts` |
| 2 | Check-in opens each room at its fit zoom, measured when the room's map is first shown, at desktop width and at 390 px | Static: `RoomMapSection.test.tsx` › "fitToFrame with a fitKey renders RoomMap pending with minZoom 0.1" and `zoom.test.ts` › `frameInner`. Local run (`pnpm dev`, `pnpm seed:dev`): Home at 1280×800 and at 390×844 (devtools) with a small and a big seeded room: whole map visible, no scrollbars in the frame, stepper label shows the fit value (e.g. `x0.6`), no visible frame at 1.0× before it (reload a few times) |
| 3 | Room switch recomputes the fit zoom; a window resize never changes it | `RoomMapSection.test.tsx` › "fitPending: same key false, new key true, no key false". Local run: switch small → big → small room, label changes to each room's fit; zoom manually, switch away and back → fit again; resize the window → label unchanged. Code read: no `resize` listener / `ResizeObserver`, the fit effect depends only on the pending flag and `list` |
| 4 | Check-in stepper and Ctrl/Cmd + wheel go down to min(1.0, fit) and up to the D88 cap; overlays, tags, click targets aligned below 1.0; nearest-neighbour; tags normal size | `zoom.test.ts` › `zoomLevels(0.1)`, `allowedZooms(bounds, 0.4)`, `fitFloor`; `RoomMap.test.tsx` › "ZoomStepper with allowed from 0.4: minus disabled at 0.4, label x0.4"; `useWheelZoom.test.ts` › "below 1.0: wheel out from 1.0 goes to 0.9, stops at the floor"; `SeatOverlay.test.tsx` › "at zoom 0.5 and 0.1 the seat button box equals screenRect", "tag classes at 0.5 and 0.1 equal those at 2", "always mode renders at 0.1 without throwing". Local run: big room, step down to the floor (minus disabled), small room (fit > 1) stops at x1.0; click a seat at 0.5 opens its detail; canvas still pixelated (`image-rendering: pixelated` unchanged) |
| 5 | `/rooms/<code>` and the layout editor unchanged (1.0–4.0, same opening zoom); existing roomlayout tests pass | `pnpm test` green with the existing `RoomMapSection` "defaults: RoomMap receives zoom 2…" test, `RoomMap.test.tsx`, `useWheelZoom.test.ts`, `zoom.test.ts` `allowedZooms` cases unchanged; diff shows `EditorCanvas.tsx`, `SeatsPage.tsx`, `LayoutEditorPage.tsx` untouched. Local run: `/rooms/<code>` opens at x2.0, minus disabled at x1.0 |

Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

## Ming verification after merge
- On a real phone (about 390 px wide): Home opens each room with the whole map visible inside the map frame; switching
  rooms re-fits; rotating the phone does not change the zoom. Big rooms look like a thumbnail with full-size name tags
  (D91/D80 accepted tradeoff).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/zoom.ts` | `zoomLevels(min = ZOOM_MIN)` (loop from `Math.round(min * 10)`, :23-27); `allowedZooms(bounds, min = ZOOM_MIN)` (:61); new `CHECKIN_ZOOM_MIN = 0.1`, `fitZoom`, `fitFloor`, `frameInner`. `ZOOM_MIN` stays 1 | Pure fit logic and per-surface lower bound (ticket scope, technical note "not a global change") | No |
| `src/lib/sprites/zoom.test.ts` | New cases (see Tests) | R5 | No |
| `src/lib/sprites/layout.ts` | Doc comment of `Zoom` (:5): "1.0-4.0 … (D88); the check-in view may go down to 0.1 (D91)" | Keep the type comment true | No |
| `src/ui/roomlayout/RoomMap.tsx` | New props `minZoom?: Zoom` (default `ZOOM_MIN`) and `onFit?: (zoom: Zoom \| null) => void`; `allowedZooms(list.bounds, minZoom)` (:143); while `onFit` is given render the frame with an empty 0×0 stage, measure it in a layout effect and call `onFit`; add the pending flag to the paint effect deps (:146-152) | Measure before first paint; lower bound per surface | No |
| `src/ui/roomlayout/RoomMapSection.tsx` | New props `fitToFrame?: boolean`, `fitKey?: string`; fit state `{ key, floor }`; exported pure `fitPending(fit, fitKey, fitToFrame)`; pass `minZoom` / `onFit` to `RoomMap` | Owns the zoom state (:51); reset per room | No |
| `src/ui/roomlayout/RoomMapSection.test.tsx` | New cases; extend the `seen` mock record with `minZoom` and `pending` (`onFit !== undefined`) | R5 | No |
| `src/ui/roomlayout/RoomMap.test.tsx` | ZoomStepper case with a 0.4 floor | R5 | No |
| `src/ui/roomlayout/useWheelZoom.test.ts` | Case with `allowed = zoomLevels(0.1)` | R5 (no logic change in `useWheelZoom.ts`) | No |
| `src/ui/roomlayout/SeatOverlay.test.tsx` | Cases at zoom 0.5 and 0.1 | R5, alignment below 1.0 | No |
| `src/ui/seats/useRoomLayout.ts` | Also return `roomId`: the room the current `state.view` belongs to (one state object `{ roomId, state }`, set together in `reload`, :31-39) | Not in the ticket's file list. Needed because the hook keeps the old room's view during a reload (:10-13) while `presenceView.roomId` already names the new room (`CheckinPage.tsx:91,132-134`); a fit keyed on that id would fit the old room's layout. Additive: other callers (`SeatsPage.tsx:76`, `LayoutEditorPage.tsx:59`) ignore it | No |
| `src/ui/checkin/CheckinView.tsx` | `CHECKIN_MAP = { defaultZoom: 1, zoomPlacement: "corner", bare: true, fitToFrame: true }` (:15), comment updated (defaultZoom = fallback when the frame cannot be measured) | Check-in-only switch | No |
| `src/ui/checkin/CheckinView.test.tsx` | Update the `toEqual` at :12 | Existing assertion | No |
| `src/ui/checkin/CheckinPage.tsx` | Pass `fitKey={map.roomId ?? undefined}` to `RoomMapSection` (:196-211) | Room-switch reset | No |

Not touched: `ZoomControl.tsx`, `useWheelZoom.ts` (already list-driven, `ZoomControl.tsx:9`, `zoom.ts:96`),
`EditorCanvas.tsx` (keeps `allowedZooms(list.bounds)` default), `SeatOverlay.tsx`, `paint.ts`, `RoomMapDemo.tsx`.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `zoom.test.ts` › `zoomLevels` › "with min 0.1: 40 levels from 0.1 to 4.0, each equal to its literal" | Lower bound below 1.0 |
| `zoom.test.ts` › `zoomLevels` › "default is unchanged (1.0 to 4.0)" | AC5 |
| `zoom.test.ts` › `allowedZooms` › "with min 0.4 starts at 0.4; budget still cuts the top (2400×2400 → last 1.7)" and "4096×4097 with min 0.1 is non-empty, last below 1.0" | Per-surface bound + budget |
| `zoom.test.ts` › `fitZoom` › "small room zooms in: 320×224 bounds in a 1000×700 frame → 3.1" | AC1 small |
| `zoom.test.ts` › `fitZoom` › "big room goes below 1.0: 3200×2400 in 1000×700 → 0.2" | AC1 big |
| `zoom.test.ts` › `fitZoom` › "wide room is width-bound; tall room is height-bound" | AC1 wide/tall |
| `zoom.test.ts` › `fitZoom` › "caps at 4.0 for a tiny room" and "caps at the canvas budget (2400×2400 bounds, huge frame → 1.7)" | AC1 cap |
| `zoom.test.ts` › `fitZoom` › "exact fit is not rounded down by float noise (640×480 in 640×480 → 1.0; 330 in 1000 → 3.0)" | Rounding |
| `zoom.test.ts` › `fitZoom` › "floors at 0.1 when nothing fits (returns the lowest allowed level)" | Lower edge |
| `zoom.test.ts` › `fitZoom` › "returns null for a zero frame or zero bounds" | jsdom/hidden guard |
| `zoom.test.ts` › `fitZoom` › "the result's canvasSize fits the frame and the next level does not (table of bounds/frames)" | Property of the definition |
| `zoom.test.ts` › `fitFloor` › "min(1, fit): 0.4 → 0.4, 2.3 → 1.0, null → 1.0" | AC4 lower bound |
| `zoom.test.ts` › `frameInner` › "max-height none → clientHeight; '590.4px' → floor minus borders (offsetHeight − clientHeight); width is clientWidth" | 390 px height rule |
| `RoomMapSection.test.tsx` › "fitPending: same key false, new key true, no key false, fitToFrame off false" | AC3 room switch reset |
| `RoomMapSection.test.tsx` › "fitToFrame with a fitKey renders RoomMap pending with minZoom 0.1" | AC2 pending first render |
| `RoomMapSection.test.tsx` › "without fitToFrame: not pending, minZoom 1, zoom 2" | AC5 room page |
| `RoomMap.test.tsx` › `ZoomStepper` › "allowed from 0.4: minus disabled at 0.4, label x0.4, plus enabled" | AC4 stepper |
| `useWheelZoom.test.ts` › "below 1.0: wheel out from 1.0 calls onZoom(0.9); at the floor 0.1 nothing steps but the page zoom is prevented" | AC4 wheel |
| `SeatOverlay.test.tsx` › "at zoom 0.5 and 0.1 the seat button box equals screenRect" | AC4 alignment |
| `SeatOverlay.test.tsx` › "tag classes at 0.5 and 0.1 equal those at 2" | AC4 tags normal size |
| `SeatOverlay.test.tsx` › presence › "always mode renders at zoom 0.1 without throwing (3 px seats)" | `layoutTags` with tiny seats |

The suite runs in the node env with static markup (no jsdom, see `src/ui/auth/accountId.test.ts:6`); do not add jsdom.
Effects (measurement, reset) are covered by the pure helpers above plus the manual pass.

## Approach
1. **zoom.ts (lib, pure, R1).**
   - `zoomLevels(min = ZOOM_MIN)`, `allowedZooms(bounds, min = ZOOM_MIN)`; `export const CHECKIN_ZOOM_MIN = 0.1`.
   - `fitZoom(bounds: {w,h}, frame: {w,h}, min = CHECKIN_ZOOM_MIN): Zoom | null`: null if any side ≤ 0;
     `allowed = allowedZooms(bounds, min)`; null if empty; return the last `z` of `allowed` with
     `canvasSize(bounds, z).w <= frame.w && .h <= frame.h`, else `allowed[0]`. Using the rounded painted size (as
     `allowedZooms` does) makes "fits" exact and immune to float noise; the cap (4.0 or budget) comes from `allowed`.
   - `fitFloor(fit: Zoom | null): Zoom` = `fit === null ? ZOOM_MIN : Math.min(ZOOM_MIN, fit)`.
   - `frameInner({ clientWidth, clientHeight, offsetHeight, maxHeight }: …): { w, h }`: `w = clientWidth`; if
     `maxHeight` is a px string (`/^\d+(\.\d+)?px$/`), `h = Math.floor(px) − (offsetHeight − clientHeight)`, else
     `h = clientHeight`. Doc-comment why (step 3).
2. **RoomMap.tsx.**
   - Props `minZoom = ZOOM_MIN`, `onFit?`. `allowed = allowedZooms(list.bounds, minZoom)` (deps `[list, minZoom]`).
   - `const fitting = onFit !== undefined`. While fitting, the frame (`scrollRef` div) renders its normal classes but
     the stage is `<div ref={stageRef} className="relative" style={{ width: 0, height: 0 }} />` (no canvas, walk layer
     or overlay), so the frame's size does not depend on the map and has no scrollbars.
   - New `useLayoutEffect` after the paint effect: if `!fitting || !list || !scrollRef.current` return; read
     `frameInner({ clientWidth, clientHeight, offsetHeight, maxHeight: getComputedStyle(el).maxHeight })`, set
     `el.scrollLeft = el.scrollTop = 0`, call `onFitRef.current(fitZoom(list.bounds, frame))`. Deps `[fitting, list]`
     (latest `onFit` held in a ref). State set from a layout effect is flushed before paint, so the browser never
     paints the empty stage or a 1.0× map.
   - Add `fitting` to the paint effect deps so the canvas paints when it mounts even if `effective` did not change.
   - No `resize` listener, no `ResizeObserver` (D91).
3. **Frame height below lg (consultants' disagreement; chosen: measure the frame's own CSS cap, no CSS change).**
   Below `lg` the frame is `max-h-[70vh]` and content-sized (`RoomMap.tsx:192`). With the empty stage it is 0 px tall,
   so the fit height is taken from its computed `max-height` (browsers resolve `70vh` to px) minus its borders; from
   `lg` the computed value is `none` (`lg:max-h-none`) and the `lg:flex-1` frame has a layout-defined height, so
   `clientHeight` is used. Rejected: a fixed `h-[70vh]` on the check-in frame (ux-architect option) because it changes
   today's layout (a wide room would leave an empty band under the map); rejected: `0.7 * innerHeight` in JS
   (frontend option a) because it duplicates the CSS breakpoint and value in JS. The chosen rule reads the one CSS
   source of truth, keeps the layout identical (after the fit the content-sized frame wraps the map, at most 70vh),
   and stays inside D91 ("fits the map frame", "same at 390 px": width = full content width).
4. **RoomMapSection.tsx.**
   - Props `fitToFrame = false`, `fitKey?: string`. State `fit: { key: string; floor: Zoom } | null`.
   - `export function fitPending(fit, fitKey, fitToFrame)` = `fitToFrame && fitKey !== undefined && fit?.key !== fitKey`.
   - To `RoomMap`: when pending, `minZoom={CHECKIN_ZOOM_MIN}` (so a map too big for the budget at 1.0 can still
     render its frame) and `onFit={(z) => { setFit({ key: fitKey, floor: fitFloor(z) }); setZoom(z ?? defaultZoom); }}`;
     when fitted, `minZoom={fit.floor}`, no `onFit`; when `fitToFrame` is off, neither prop (room page as today).
5. **Room-switch reset (consultants' disagreement; chosen: layout effect keyed on the loaded layout's room id, not a
   `key` remount).** Reasons: (a) `useRoomLayout` keeps the previous room's view during the new fetch
   (`useRoomLayout.ts:10-13,31-39`) while `presenceView.roomId` already names the new room, so both a `key={roomId}`
   remount and an effect on `presenceView.roomId` would measure the old room's layout and never re-fit when the new
   one arrives; (b) remounting `RoomMap` re-runs `useAtlas`, which has no module cache (`useAtlas.ts:12-16`,
   `loadAtlas.ts:46` `cache: "no-cache"`), so every switch would refetch the atlas and flash "loading"; (c) a same-room
   reload (`map.reload()` after a move, polls) keeps the key, so a manual zoom is not dropped. Implementation:
   `useRoomLayout` stores `{ roomId, state }` together and returns `roomId` (the room of `state.view`); `CheckinPage`
   passes `fitKey={map.roomId ?? undefined}`; a new key makes `fitPending` true and step 2 re-measures.
6. **CheckinView / CheckinPage.** Add `fitToFrame: true` to `CHECKIN_MAP`; pass `fitKey`. Update the CheckinView test.
7. **Tests** as listed; run all checks.

Rules: R1 (lib stays pure, ui imports `@/lib/sprites/zoom` only; `pnpm check:layers`), R4 (only listed files;
`useRoomLayout.ts` addition justified above), R5 (tests above). R2/R3/R6/R7 not touched (no DB, env, server or API).

## Specialist input used
- frontend-developer 1 (zoom.ts `min` params, `fitZoom` using rounded `canvasSize`, cap via `allowedZooms`): adopted;
  `fitZoom` returns null for non-positive input (documented), section falls back to `defaultZoom`.
- frontend-developer 2 (layout effect, measure before paint, option b empty stage): adopted; combined with the
  computed `max-height` rule for below `lg` (step 3).
- frontend-developer 3 (`minZoom` prop, floor `min(1, fit)` kept in state, editor untouched): adopted. Prop
  `fitToFrame` on `RoomMap` replaced by `onFit` presence (one prop, also marks "pending").
- frontend-developer 4 (effect over remount, ref guard against re-fit on reload): adopted, but keyed on the loaded
  layout's room id instead of `presenceView.roomId` (stale-view trap, step 5).
- frontend-developer 5, 6 (overlay and wheel/stepper tests below 1.0, no logic change): adopted.
- frontend-developer 7 (jsdom `clientWidth` mocks, effect tests): rejected, the suite has no jsdom; covered by pure
  helpers + manual pass.
- frontend-developer risk "scroll after fit": adopted (scroll reset in the fit effect).
- ux-architect 1 (no jump; measure before paint): adopted via layout effect; "measure a wrapper during loading"
  rejected, the frame needs the atlas-ready layout and the empty-stage commit is never painted.
- ux-architect 2 (key remount): rejected, see step 5.
- ux-architect 3 (per-surface bound, `min(1.0, fit)`, no fit button): adopted.
- ux-architect 4 (tiny seat targets below 1.0; tags remain usable targets; no fix invented): adopted as a manual check.
- ux-architect 5 (defined height at 390 px): adopted as "use the frame's 70vh cap", without a CSS change; `clientWidth`
  / `clientHeight` of the scroll div used (borders excluded), sub-pixel `max-height` floored.

## Assumptions
- **390 px height (for Ming, no layout change):** below `lg` the fit height is the frame's existing `max-h-[70vh]`
  cap minus its 2 px border, not "the visible space under the switcher". The frame keeps its content-sized CSS, so
  after the fit it wraps the map (a wide room shows a frame shorter than 70vh, as today). On a short phone (e.g.
  667 px tall) 70vh plus the header, switcher and bottom nav can exceed the screen, so the bottom of a tall room's map
  may need a page scroll; the page already scrolls at 390 px ("Who's here" below the map). If Ming wants "fits the
  visible screen" there, that is a follow-up (a different height rule).
- The frame box is used as-is: the corner zoom stepper (`RoomMap.tsx:241`) overlays the map's bottom-left corner, as
  today.
- From `lg`, the fit is taken once per room against the frame size at that moment; content that later changes the
  layout (none known above the frame at `lg`) does not re-fit (D91, no recompute).
- During the new room's layout fetch the old room's map stays on screen at the old zoom, as today; the new room
  fits when its layout arrives. Hiding the old map during the fetch is not in scope.
- A map whose canvas is over the budget even at 1.0× (today "too large" on check-in) now opens at a fit level below
  1.0× on check-in (D91 "so a big map fits too"); the room page still shows "too large".
- If the frame cannot be measured (0 size), the map opens at `defaultZoom` 1.0 with floor 1.0.
- Strict mode in dev may call `onFit` twice with the same value; harmless.
- Hotspots: no other open ticket (IN_PROGRESS / REVIEW / DONE) edits these files; SIM-020 (DONE) is api/security only.

## Blocking questions
None.

## Split proposal
None (estimated ~300 changed lines including tests).
