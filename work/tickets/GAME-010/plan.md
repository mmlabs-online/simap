Status: READY

# Plan — GAME-010: UTC+7 time-of-day light tint

Track GAME (D142): branch `ticket/GAME-010` from `origin/feature/change-game-ui`, diff base that branch, one PR into it. Fast lane, no consult. Size S (~120 changed lines).

## Scope summary
- Spec VIS-05 (`docs/spec-v1.md` 1341-1347): "Light follows the UTC+7 time of day (D35): a soft morning, day, evening and night tint over the room, computed in the browser from the clock (no data). Name tags, bubbles and seat-state overlays are drawn above the tint and keep their contrast." "Reduced motion: static frames; the tint stays (it is not motion)." "The layout editor canvas stays static (no ambient animation, no tint)."
- D35: "Times stored in UTC and shown in UTC+7 (Asia/Ho_Chi_Minh) for every org in v1" (D79 keeps it). Fixed +7 h offset, no browser zone, no `Intl` time zone.
- Ticket: "Pure tint function of UTC+7 time; drawn under tags, bubbles and seat-state overlays." Out of scope: editor canvas.
- Style guide §3 palette: shadow `#202a3a`, accent warm `#e86a5a` `#f2c14e`, wall/floor neutrals; tint colours below are derived from these.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Tint changes with UTC+7 time, not the browser's zone | `time-tint.test.ts` › "band by UTC+7 hour" and "same epoch ms gives the same band under TZ=America/Los_Angeles and TZ=Asia/Tokyo" (run `pnpm test` with `TZ` set, or assert the function never reads `Date` local getters: it uses `Math.floor((ms + 7h) / 3600000) % 24`). Edge cases: 16:59:59 UTC (= 23:59:59 UTC+7) is night, 17:00:00 UTC is 00:00 night of next day; day rollover. |
| 2 | Name tags, bubbles and overlays keep their contrast | Code: the tint is a DOM `div` placed in `RoomMap.tsx` after the canvases and before `SeatOverlay`, so tags (`z-10`), open tags (`z-20`), bubbles and "open tag" buttons (`z-30`) in `SeatOverlay.tsx` (lines 49, 66, 120, 245, 283) stay above it; the tint div has no z-index and `pointer-events-none`. Test `RoomMap.test.tsx` › "tint layer sits before the seat overlay in DOM order". Max alpha 0.20 (night) so the canvas-drawn `state.*` overlays (inside `paintRoom`, below the tint, see Assumptions) keep their hue. Manual: dev page `/dev/roommap` at each band. |
| 3 | The tint stays with reduced motion | `RoomMap.test.tsx` › "tint renders under prefers-reduced-motion" (mock `matchMedia` reduce, assert the tint element exists with the band's colour). The tint is independent of `WalkLayer` and of `idleOn`/`ambientOn`. |
| 4 | Editor canvas has no tint | `EditorCanvas.tsx` untouched (grep shows no tint import there); it only calls `paintRoom`. |
| 5 | Tint updates over time without the ambient ticker | `useTimeTint.test.ts` › "switches band at the boundary with fake timers" and "re-reads on visibilitychange". |

## Ming verification after merge
Look at the check-in view and a room page at morning, day, evening and night (UTC+7), and with the OS reduced-motion setting on; confirm the look is soft and tags stay readable. Taste check of the colours and hour bands (assumptions below).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/time-tint.ts` | New, pure: `UTC7_OFFSET_MS`, `type TintBand = "morning"\|"day"\|"evening"\|"night"`, `tintBandAt(epochMs)`, `msToNextBand(epochMs)`, `TINTS: Record<TintBand,{color:string; alpha:number}>`, `tintStyle(band)` (rgba string). | Pure tint function (R1: lib, no DOM, no `Date` local getters). | no |
| `src/lib/sprites/time-tint.test.ts` | New unit tests. | R5. | no |
| `src/ui/roomlayout/useTimeTint.ts` | New hook: `useSyncExternalStore` over a subscribe that sets one `setTimeout(msToNextBand(Date.now()))`, re-arms after firing, and also re-notifies on `visibilitychange`; snapshot is the band string (stable primitive); server snapshot `null`. | Update over time, independent of `WalkLayer`'s 50 ms ticker and reduced motion. | no |
| `src/ui/roomlayout/useTimeTint.test.ts` | New hook test with fake timers. | R5. | no |
| `src/ui/roomlayout/RoomMap.tsx` | Render `<div aria-hidden data-time-tint={band} className="pointer-events-none absolute top-0 left-0" style={{width, height, backgroundColor}}>` inside the stage `div` (line 254) after `WalkLayer` (line 261-273) and before `<SeatOverlay>` (line 274); call `useTimeTint()` near `useReducedMotion()` (line 124). Not rendered while `fitting`. | Wiring; both views use `RoomMap` (`RoomMapSection.tsx:100`, `RoomMapDemo.tsx:14`). | no |
| `src/ui/roomlayout/RoomMap.test.tsx` | Add tests for tint DOM order, reduced motion, band colour via `vi.setSystemTime`. | R5. | no |
| `docs/art/style-guide.md` | Optional 3-line note under §3 listing the four tint colours/alphas. | Keep palette doc in sync. | no |

`WalkLayer.tsx`, `paint.ts`, `EditorCanvas.tsx` are not edited.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `time-tint.test.ts` › band by UTC+7 hour | Every hour 0-23 UTC+7 maps to the band in Assumptions; exact boundaries 04:59:59/05:00, 08:59/09:00, 16:59/17:00, 19:59/20:00 (UTC+7). |
| `time-tint.test.ts` › converts from UTC, not the local zone | Epoch for 2026-12-03T22:00:00Z is 05:00 UTC+7 next day = morning; 16:59:59Z = night; independent of `process.env.TZ`. |
| `time-tint.test.ts` › msToNextBand | Returns ms to the next boundary (> 0, <= 24 h), exact at a boundary returns the next band's full span; across UTC midnight wrap. |
| `time-tint.test.ts` › tint alphas | Every alpha <= 0.20; day is the lightest. |
| `useTimeTint.test.ts` › switches band at the boundary | Fake timers: band flips when the clock crosses 17:00 UTC+7; timer cleaned up on unmount. |
| `useTimeTint.test.ts` › re-reads on visibilitychange | Sleeping laptop/hidden tab resume gets the right band. |
| `RoomMap.test.tsx` › tint layer sits before the seat overlay | DOM order: canvas, tint, seat overlay. |
| `RoomMap.test.tsx` › tint renders under prefers-reduced-motion | Criterion 3. |
| `RoomMap.test.tsx` › tint shows on room page and presence view | Both `presenceView` set and unset. |

## Approach
1. Pure module `time-tint.ts`: `local = epochMs + 7*3600000`; hour = `Math.floor(local / 3600000) mod 24` (positive modulo). Band table by hour. `msToNextBand` = ms until the next band start hour in UTC+7, computed on the same shifted clock (no `Date` zone methods).
2. Hook `useTimeTint`: one timer to the next boundary (not a poll, not the ambient ticker), plus `visibilitychange` re-check because background timers can be throttled or paused. Works in reduced motion and with the tab visible or hidden (nothing painted while hidden is lost: the snapshot is re-read on return).
3. Placement: the room art is canvases (`paintRoom` on the static canvas, `WalkLayer` overlay canvas); tags, bubbles, open-tag buttons and hover tags are DOM in `SeatOverlay`. So the tint is a plain DOM overlay div (CSS `rgba` background, no blend mode) between `WalkLayer` and `SeatOverlay`: it tints the floor, furniture and characters on both canvases at once and cannot touch DOM text above it. No new canvas pass, so `WalkLayer` repaint logic and its 8 fps budget are unchanged.
4. Rules: R1 (lib pure, ui imports lib via `@/`), R3 n/a, R4 stay in the file list. UI copy: none (decorative, `aria-hidden`). Run `pnpm typecheck`, `pnpm check:layers`, `pnpm test`, `pnpm format:check`, `pnpm build`.

## Specialist input used
None (fast lane, no consult).

## Assumptions
Open questions resolved as defaults for Ming (change in `TINTS` / the band table only, no structural impact):
- Hour bands (UTC+7): morning 05:00-08:59, day 09:00-16:59, evening 17:00-19:59, night 20:00-04:59.
- Colours and alpha (derived from style guide §3; all alpha <= 0.20 so text and overlays stay readable): morning `#f2c14e` at 0.10 (warm gold); day `#fff6dc` at 0.04 (nearly clear, still a tint); evening `#e86a5a` at 0.14 (warm coral); night `#202a3a` at 0.20 (the palette shadow colour, cool dark).
- Views: the tint shows on every `RoomMap` use: the plain room page and the check-in presence view (and the dev demo page), because VIS-05 says "over the room" and only the editor canvas is excluded. Ambient animation stays check-in only.
- Seat-state overlays (`state.cannot`, `state.pending`, `state.mine.tint`) are drawn inside `paintRoom` on the static canvas, so the DOM tint sits over them, though the spec says above. The low alpha keeps their hue and contrast; moving them into the DOM would be a larger change. Flag for Ming; if wanted, a follow-up can repaint them above the tint. Presence markers and tags are DOM and are above it.
- Hotspot: `RoomMap.tsx` was edited by GAME-009 (merged); no other open ticket is known to edit it. If another GAME ticket is open on it, expect a small rebase around lines 254-274.
- Fixed `+7` h offset is correct year-round (Vietnam has no DST).

## Blocking questions
None.

## Split proposal
None.
