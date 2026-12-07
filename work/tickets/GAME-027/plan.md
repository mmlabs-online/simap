Status: READY

# Plan — GAME-027: Check-in map input model for free movement

No schema, no API, no High path. UI + pure lib. Builds on GAME-025's plan (`work/tickets/GAME-025/plan.md`, not built yet).

## Scope summary
- Spec PRE-09 *Input* (docs/spec-v1.md 1541-1558):
  - "Click or tap a free tile: the character walks there along the shortest path; a new click while walking re-routes from the current tile. A tile with no path does nothing visible except a short "can't reach" cue on the tile (not colour alone)."
  - "Click or tap a free sit spot of a sittable item: the character walks there and sits. A taken spot does nothing but show the cue."
  - "Click or keyboard activation of a seat (desk, chair or standing spot) still opens the seat detail (SEA-05), for every seat including the member's own. The member returns to their own seat with "Sit here" in their own checked-in seat's detail, or with a "Back to my seat" control beside Check out that shows while they are away from it (OQ-122)."
  - "Arrow keys move one tile when the map is focused, in the room of the active check-in; holding a key repeats at the walk speed (357 ms per tile). Camera panning by keys moves to Shift + arrow keys there and the camera follows the character near the frame edge; everywhere else arrow keys pan as today (OQ-118)."
  - "Drag-pan, wheel and stepper zoom stay. A drag that pans never also moves the character (a move needs a click without drag, as for seat detail today)."
  - "Every control above is keyboard-operable and screen-reader labelled; the map's live region announces "You are at <seat or 'room'>" after a move ends, not every step."
- PRE-09 *Who can move* (1530-1532): "Only a member with an active check-in ... moves, and only their own character, and only while the shown room is the room of that check-in. Everyone else (not checked in, browse mode, another room, the D86 super-admin) sees the characters but cannot move one."
- PRE-07 (1395-1396): "Esc (with the map or the page focused) skips every running walk to its end state (PRE-09, OQ-119; was: a click or any key). Clicks, taps, arrow keys and drag-pan on the map never skip a walk".
- OQ-118 / OQ-119 / OQ-122 answered with their defaults (D152, decisions.md; spec 2220-2237).
- Ticket out of scope: moving the character (GAME-028), server writes (GAME-030). Camera follow near the edge (OQ-118) and the "You are at …" live region are GAME-028's (see Assumptions).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A click on a free tile emits a move intent; a click on any seat opens its detail; a pan drag emits neither | `move-input.test.ts` › "clickAction" cases (free → goto, sit spot → sit, own seat spot → seat, taken/blocked/seat → cue, out of bounds → none, target inside a button → none, steering off → none); `tileAtPoint` cases; existing `useDragPan.test.ts` › "a short press keeps the click; a long drag swallows it" (the swallowed click never reaches the stage handler, so no intent and no detail); manual: desktop click on a seat still opens detail; a click on a free tile does nothing visible until GAME-028 fills `handle` (see Ming verification) |
| 2 | Arrow keys emit one-tile intents only when the map has focus in the check-in room; Shift + arrows pan; typing in chat never moves | `move-input.test.ts` › "keyAction" table (steer on/off × shift × ctrl/alt/meta × arrows/PageUp/other); `move-input.test.ts` › "isTypingTarget"; `useKeySteer.test.ts` › "steps only for frame-target keydown", "ignores input/textarea/contenteditable targets", "emits a step on every arrow keydown incl. auto-repeat and onRelease on keyup/blur"; `useCameraEase` hook only pans on `keyAction(...).kind === "pan"` (code review) |
| 3 | Only Esc skips running walks; clicks, taps, arrows and drags never skip | `walk.test.ts` › "only Esc alone skips" (rewritten from l.461-470): Escape true; Escape+Shift/Ctrl/Alt/Meta false; Escape in input/textarea/contenteditable false; pointerdown, click, arrows, Enter, Space, "a" false; keyup Escape false. `useWalks.ts` has no `pointerdown` listener (code review) |
| 4 | "Sit here" and "Back to my seat" show only in the stated conditions and are keyboard-operable and labelled | `CheckinSeatActions.test.tsx` › "Sit here only for the own checked-in seat while away"; `CheckinButton.test.tsx` › "Back to my seat only beside Check out while away"; both render real `<button type="button">` with `aria-label` from `movementCopy`; `move-input.test.ts` › "showSitHere / showBackToSeat" tables |
| 5 | Members not checked in (or in another room) get no move intents | `move-input.test.ts` › "canSteer": no presence, presence in another room, browse mode (no presence), super-admin (no presence) → false; same room → true. `RoomMap` passes no click/keys handler when `presenceView.move` is absent (CheckinPage passes it only when `canSteer`) |
| 6 | Checks | `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm test` |

## Ming verification after merge
- Manual (local `pnpm dev`, desktop and 390 px): click/tap free tile vs seat; touch pan at 390 px produces no tap intent; typing in chat with arrows does not step; Esc skips a walk-in. Until GAME-028 lands the character does not move, so the observable effects are: seat detail still opens, the "can't reach" cue on a blocked/taken tile, Shift+arrow pans, plain arrows no longer pan in the check-in room (they emit steps to the no-op stub), Esc-only skip. Real-device touch check (tap vs scroll) is Ming's.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/move-input.ts` (new) | `MoveIntent`, `MoveOutcome`, `MoveHandle`, `canSteer`, `isTypingTarget`, `keyAction`, `tileAtPoint`, `clickAction`, `showSitHere`, `showBackToSeat` (pure) | AC 1, 2, 4, 5 (R1: pure logic in lib) | No |
| `src/lib/sprites/move-input.test.ts` (new) | Unit tables | AC 1, 2, 4, 5 | No |
| `src/lib/sprites/walk.ts` (l.310-316) | `isSkipEvent` → Esc alone, not in a typing target; drop `MODIFIER_KEYS` if unused | AC 3 | No |
| `src/lib/sprites/walk.test.ts` (l.461-470) | Rewrite the skip test | AC 3 | No |
| `src/ui/roomlayout/useWalks.ts` (l.29-33, 59-71) | Remove `pointerdown` listener; keydown stays on `window`; pass modifiers + target to `isSkipEvent`; doc comment | AC 3 | No |
| `src/ui/roomlayout/useKeySteer.ts` (new) | `createKeySteer` (testable factory) + `useKeySteer(frameRef, { enabled, onStep, onRelease })`: frame `keydown`/`keyup`, window `blur`, frame `blur` | AC 2 | No |
| `src/ui/roomlayout/useKeySteer.test.ts` (new) | Factory tests | AC 2 | No |
| `src/ui/roomlayout/useCameraEase.ts` (l.205-262) | New option `steering: boolean`; `onKey` routes through `keyAction`; on `pan` calls `e.key({...fields, shiftKey: false})`; on `step`/`none` does nothing. `createCameraEase` unchanged | AC 2 (Shift+arrows pan, plain arrows stop panning in the check-in room) | No |
| `src/ui/roomlayout/MoveCue.tsx` (new) | The "can't reach" cue on a tile: outline + X glyph (SVG), `pointer-events-none`, auto-clears after 1200 ms; visually hidden `role="status"` text; no animation with reduced motion | PRE-09 cue, not colour alone | No |
| `src/ui/roomlayout/RoomMap.tsx` | `PresenceMapProps.move?: MoveInputProps` (GAME-028 shape); stage `onClick` → `tileAtPoint` + `clickAction`; calls `move.handle.current?.intent(...)`; shows `MoveCue` on `cue` or a `{ok:false}` outcome; wires `useKeySteer` (`onStep` → `handle.current?.intent({ kind: "step", dir })`, outcome ignored; `onRelease` → no-op until GAME-028's internal `release()`) and `useCameraEase({ steering })`. RoomMap does not fill `handle` (GAME-028 does) | AC 1, 2, 5 | No |
| `src/ui/roomlayout/RoomMap.test.tsx` | One static-render case: with `move` the frame keeps `tabIndex=0` + region label; cue markup has text, not colour only (render `MoveCue` directly) | AC 1, 4 a11y | No |
| `src/ui/checkin/CheckinSeatActions.tsx` | Optional `sitHere?: { onPress: () => void; seatCode: string }` → real button | AC 4 | No |
| `src/ui/checkin/CheckinSeatActions.test.tsx` | Sit-here render cases | AC 4 | No |
| `src/ui/checkin/CheckinButton.tsx` | Optional `onBackToSeat?: () => void`; button beside Check out only when `action.kind === "checkout"` and given | AC 4 | No |
| `src/ui/checkin/CheckinButton.test.tsx` | Back-to-seat render cases | AC 4 | No |
| `src/ui/checkin/CheckinPage.tsx` (l.228-244, 398, 474-484) | Compute `steer = canSteer(...)`; `const moveHandle = useRef<MoveHandle \| null>(null)`, `const [away, setAway] = useState(false)`; pass `presenceView.move = { ownSeatId, takenSitSpots: EMPTY_SET, onAwayChange: setAway, handle: moveHandle }` only when steering; "Sit here" / "Back to my seat" call `moveHandle.current?.intent({ kind: "seat" })` | AC 4, 5 | No |
| `src/ui/copy/movement.ts` (new) | `movementCopy`: `sitHere`, `sitHereLabel(code)`, `backToSeat`, `backToSeatLabel`, `cantReach`, `mapHint` (none if unused) | D36 | No |

`useDragPan.ts` and `SeatOverlay.tsx` (named in the ticket's technical notes) are NOT changed: the existing capture-phase click blocker (`useDragPan.ts:165-178`) already swallows the click after a pan drag, and seat buttons keep their own `onClick` (`SeatOverlay.tsx:203`); the stage handler ignores clicks whose target is inside a `button`/`a`. If the implementer finds either needs a change, record why in impl-log.

## Data model / migration
None.

## API contract
None.

## Intent contract (pinned with the GAME-028 architect consult; GAME-027 emits, GAME-028 consumes)
In `src/lib/sprites/move-input.ts`:
```ts
import type { Tile } from "./walk-path";
import type { Direction } from "./types";

export type MoveIntent =
  | { kind: "goto"; tile: Tile }      // free tile (walkTarget ok, kind "free")
  | { kind: "sit"; spot: Tile }       // free sit spot (walkTarget ok, kind "sit")
  | { kind: "seat" }                  // own checked-in seat spot: "Sit here", "Back to my seat", or a click resolving to own_seat
  | { kind: "step"; dir: Direction }; // one arrow keydown (incl. OS auto-repeat); controller computes the tile and owns cadence

/** What the controller answers; only "unreachable"/"invalid" show the cue. */
export type MoveOutcome = { ok: true } | { ok: false; reason: "unreachable" | "invalid" };

/** Filled by RoomMap's controller (GAME-028); lets controls outside the map send intents. */
export type MoveHandle = { intent: (i: MoveIntent) => MoveOutcome };

/** RoomMap prop (PresenceMapProps.move), present only while the viewer can steer. Shape from GAME-028's plan. */
export type MoveInputProps = {
  ownSeatId: string;
  /** Tile keys "x,y" of sit spots others hold (GAME-030); default empty. */
  takenSitSpots?: ReadonlySet<string>;
  /** True while the own character's destination is not its seat ("Sit here" / "Back to my seat" show). */
  onAwayChange: (away: boolean) => void;
  /** RoomMap fills it (GAME-028); null in GAME-027, so every intent is a no-op. */
  handle: { current: MoveHandle | null };
};
```
(`MoveInputProps` lives in `src/ui/roomlayout/RoomMap.tsx` next to `PresenceMapProps` if the implementer prefers; `MoveIntent`, `MoveOutcome` and `MoveHandle` stay in lib.)

The controller lives in RoomMap (GAME-028), because only RoomMap builds the walk grid. GAME-027 builds this prop shape directly:
- Click handler: `const outcome = move.handle.current?.intent(intent)`; a `{ ok: false }` outcome shows `MoveCue`. While the handle is null (all of GAME-027), nothing happens and no cue shows. `cue` results from `clickAction` (taken/blocked/seat) show the cue whatever the handle is.
- `useKeySteer({ onStep, onRelease })` keeps its shape: `onStep(dir)` → `move.handle.current?.intent({ kind: "step", dir })` (outcome ignored: no cue for steps); `onRelease` → no-op in GAME-027. GAME-028 wires it to its internal `own.release()` (GAME-028 plan, *Prop contract change*).
- `onAwayChange` is never called in GAME-027 (no controller), so `away` stays `false`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| move-input.test › canSteer: no presence / other room / same room | AC 5 |
| move-input.test › isTypingTarget: input, textarea, select, contenteditable true; button, div, frame, null false | AC 2, 3 |
| move-input.test › keyAction table: steer+arrow → step dir; steer+Shift+arrow → pan; steer+PageUp → pan; !steer+arrow → pan; !steer+Shift+arrow → none (today's behaviour); ctrl/alt/meta+arrow → none; "a" → none | AC 2 |
| move-input.test › tileAtPoint: origin, tile edges, negative bounds origin, zoom 0.5 and 2, stage scaled by the ease (rect width ≠ layout width) | AC 1 |
| move-input.test › clickAction: insideControl → none; free → intent goto; free sit spot → intent sit; own seat spot → intent seat; taken sit spot → cue; blocked → cue; other seat spot → cue; out_of_bounds → none (uses GAME-025 `walkGrid` fixture + `walkTarget`) | AC 1 |
| move-input.test › showSitHere / showBackToSeat tables (own seat & same room & away; not away; other seat; other room; checkout action absent) | AC 4 |
| walk.test › only Esc alone skips (rewrite l.461-470) | AC 3 |
| useKeySteer.test › arrow keydown on frame → onStep(dir) + preventDefault; auto-repeat keydown also emits (controller drops while pending); keyup of an arrow → onRelease; blur → onRelease; target not the frame (seat button, input) → nothing, not prevented; Shift/ctrl/alt/meta → nothing; disabled → nothing | AC 2 |
| CheckinSeatActions.test › Sit here shows with `sitHere` prop, hidden without; labelled; click calls onPress | AC 4 |
| CheckinButton.test › Back to my seat only with checkout action and `onBackToSeat`; labelled | AC 4 |
| RoomMap.test › MoveCue renders text (sr-only) and glyph, `pointer-events-none` | cue not colour alone |

## Approach
1. **Lib (`move-input.ts`, imports only `./walk-path`, `./types`, `./placement` (TILE)):**
   - `canSteer({ myRoomId, shownRoomId }: { myRoomId: string | null; shownRoomId: string | null }) => myRoomId !== null && myRoomId === shownRoomId`. Browse mode and the D86 super-admin have no presence, so they are covered (AC 5).
   - `isTypingTarget(t: { tagName?: string; isContentEditable?: boolean } | null)`: INPUT, TEXTAREA, SELECT or contenteditable.
   - `keyAction(e: {key, shiftKey, ctrlKey, altKey, metaKey}, steer: boolean): { kind: "step"; dir } | { kind: "pan" } | { kind: "none" }`. Arrow→dir map ArrowUp n, ArrowDown s, ArrowLeft w, ArrowRight e. Ctrl/Alt/Meta → none. With `steer`: plain arrow → step; Shift + any pan key → pan; other plain pan keys (PageUp/PageDown/Home/End as `keyPanDelta` knows them) → pan. Without `steer`: plain key → pan (today), Shift → none (today's guard in `createCameraEase.key`, l.185).
   - `tileAtPoint({ x, y }, stage: { rectWidth, layoutWidth }, bounds: {x, y}, zoom): Tile`: `s = layoutWidth / rectWidth` (covers a running ease scale), `tx = floor(((x * s) / zoom + bounds.x) / TILE)`, same for y with height ratio = width ratio.
   - `clickAction({ grid, tile, who, insideControl }): { kind: "none" } | { kind: "intent"; intent: MoveIntent } | { kind: "cue"; tile }`, using GAME-025 `walkTarget(grid, tile, who)` only: ok `free` → goto, ok `sit` → sit, ok `own_seat` → seat; `taken`/`blocked`/`seat` → cue; `out_of_bounds` → none. No free-tile rule re-implemented; no `pathTo` here (current tile unknown; `unreachable` comes back from GAME-028 as `MoveOutcome`).
   - `showSitHere({ my, shownRoomId, detailSeatId, away })`, `showBackToSeat({ my, shownRoomId, checkoutShown, away })`.
2. **Skip (AC 3):** `isSkipEvent(e: { type; key?; ctrlKey?; altKey?; metaKey?; shiftKey?; target? })` true only for `keydown` + `Escape` + no modifier + `!isTypingTarget(target)`. `useWalks` keeps a passive `window` keydown listener (Esc works with map or page focused), drops `pointerdown`, no `stopPropagation` (an open dialog still gets its Esc).
3. **Keys (AC 2):** `createKeySteer({ onStep, onRelease, isFrame })` with `keydown(e)`: `if (!isFrame(e.target)) return; const a = keyAction(e, true); if (a.kind !== "step") return; e.preventDefault(); onStep(a.dir)` — auto-repeat keydowns also emit (cadence is GAME-028's: it drops steps while one is pending and chains the latest at 357 ms); `keyup` of an arrow → `onRelease()`; `blur` → `onRelease()`. `useKeySteer` attaches to the frame (`scrollRef`), only when `enabled`, independent of reduced motion (so reduced-motion users can still step). `useCameraEase` gets `steering` and routes its frame keydown through `keyAction(ev, steering)`; `pan` → `e.key({ ...fields, shiftKey: false, preventDefault })`. Plain arrows on a focused seat button do nothing new (frame-target only; Enter/Space on a seat still opens detail).
4. **Pointer (AC 1):** a React `onClick` on the stage div (`stageRef`), only when `presenceView?.move` and `grid`: `insideControl = target.closest("button, a, [role=button]") !== null`; `tileAtPoint` from `e.clientX/Y - stage.getBoundingClientRect()`; `clickAction`; on `intent` call `move.handle.current?.intent(intent)`, show the cue at the tile when the returned outcome is `{ ok: false }`; on `cue` show it. The drag blocker in `useDragPan` (capture, `stopPropagation`) means a pan drag never reaches this handler; touch keeps native scroll and browsers send no click after a scroll; taps become clicks. Nothing here calls `finish`/skip.
5. **Cue:** `MoveCue` keyed by a counter so a repeat click restarts it; position via `screenRect` of the tile; outline + X SVG (`aria-hidden`), plus a visually hidden `role="status"` sibling with `movementCopy.cantReach`; cleared after 1200 ms (timer in RoomMap); `motion-safe:` fade only.
6. **Controls (AC 4):** CheckinPage: `const my = myPresence.data?.presence ?? null; const steer = canSteer({ myRoomId: my?.roomId ?? null, shownRoomId: roomId })`. `const moveHandle = useRef<MoveHandle | null>(null)`; `const [away, setAway] = useState(false)`; `presenceView.move = { ownSeatId: my.seatId, takenSitSpots: EMPTY_SET, onAwayChange: setAway, handle: moveHandle }`, set only when `steer && my` (`takenSitSpots` empty until GAME-030). `CheckinSeatActions sitHere` when `showSitHere(...)`; `CheckinButton onBackToSeat` when `showBackToSeat(...)`; both call `moveHandle.current?.intent({ kind: "seat" })`. Buttons: `<Button type="button">` with visible text and `aria-label` (`Sit here at seat <code>`, `Walk back to my seat`).
7. Rules: R1 (lib pure, ui → lib only via `@/`; no server imports), D36 copy in `src/ui/copy/movement.ts`, R4 (no moving, no server writes), R5 (tests above).

## Specialist input used
- frontend-developer 1 (Esc-only skip, drop pointerdown): adopted; Esc with a modifier does not skip (spec "Esc alone" per ticket).
- frontend-developer 2 (pure intent mapping, gate on room first): adopted, but the intent shape follows the GAME-028 architect contract, not `move|sit|seat|cant_reach|none`.
- frontend-developer 3 (frame-focused arrows, typing guard, `preventDefault` only when consumed): adopted. Its "cadence from the move state": adopted as GAME-028's job.
- frontend-developer 4 (emit intents only, reuse GAME-025 grid): adopted.
- frontend-developer 5 (cue with glyph + aria-live, reduced motion static): adopted.
- frontend-developer 6 ("Sit here"/"Back to my seat" real buttons, `away` stubbed): adopted.
- frontend-developer 7 ("You are at …" live region): left to GAME-028.
- ux-architect 1 (pure module, gating): adopted; `openSeat`/`pan` are not intents (seat clicks keep their own handler, pan stays in `useCameraEase`).
- ux-architect 2 (Esc-only, no input target, window listener): adopted.
- ux-architect 3 (extend frame keydown path, `moveEnabled` option, throttle to 357 ms): option adopted as `steering`; the throttle is rejected per the GAME-028 consult (controller owns cadence). The step listener is a separate frame hook so it works under reduced motion, where `useCameraEase` attaches nothing.
- ux-architect 4 (click handler, drag blocker unchanged, seat target → detail): adopted.
- ux-architect 5 ("Sit here" only when not sitting on it; `awayFromSeat` default false): adopted as `away` in CheckinPage.
- GAME-028 software-architect (via coordinator): intent type, `step` without tile, outcomes back from the controller, no cue for arrow steps, camera follow and "You are at …" are GAME-028's: all adopted.
- GAME-028 plan, *Prop contract change* (via coordinator): `MoveInputProps = { ownSeatId, takenSitSpots?, onAwayChange, handle }` and `MoveHandle` adopted; GAME-027 builds this shape directly.

## Assumptions
- **GAME-025 contract used as planned, not re-implemented:** `walkTarget(grid, dest, who?)` with `{ ok: true; kind: "free" | "sit" | "own_seat"; dir?; pose? } | { ok: false; reason: "out_of_bounds" | "blocked" | "seat" | "taken" }`, `WalkWho = { ownSeatId?, takenSitSpots? }`, `walkGrid(...).sitSpots`, `pathTo` (consumed by GAME-028, not here). If GAME-025 merges with a different shape, only `clickAction` adapts.
- **Intent contract** is the one pinned above with GAME-028, including the GAME-028 plan's prop shape (`handle` + `onAwayChange`; no `onIntent`/`onStepRelease` on the prop). GAME-027 emits through `handle.current?.intent`; GAME-028 puts the controller in RoomMap, fills the handle, computes the tile for `step`, chains held keys at 357 ms (STEP_MS), handles key release internally (`own.release()` behind `useKeySteer`'s `onRelease`), and returns `MoveOutcome` (unreachable/invalid → GAME-027's click handler shows the cue). No cue for arrow steps into walls.
- **Camera follow within 2 tiles of the frame edge (OQ-118)** and the "You are at <seat or 'room'>" live region are GAME-028's.
- **Seams:** until GAME-028, `handle.current` stays `null` (every intent is a no-op, no outcome, no cue from the controller) and `away` stays `false` because nothing calls `onAwayChange` (so "Sit here"/"Back to my seat" never show in the running app; their tests force `away`). Until GAME-030, `takenSitSpots` is empty.
- Arrows step only when the map frame itself is focused (`ev.target === frame`), not a seat button inside it.
- Esc alone (no Shift/Ctrl/Alt/Meta) skips; Esc inside an input/textarea/select/contenteditable is ignored; Esc is not stopped, so an open dialog also closes.
- "Sit here" shows only while away (no-op button otherwise); same for "Back to my seat" (spec wording).
- A click on a blocked tile or another seat's tile that is not covered by its seat button shows the cue; a click outside the room grid does nothing.
- With reduced motion, `useCameraEase` is off, so Shift+arrows use the browser's native frame scroll (if any); plain arrows still step.
- Touch: drag-pan is mouse only; touch relies on native scroll, which sends no click; tap becomes a click. Real-device check is Ming's.
- **Hotspots** (open tickets in batch 2026-12-07-2): `src/lib/sprites/walk-path.ts` (GAME-025, imported only); `RoomMap.tsx`, `CheckinPage.tsx`, `useWalks.ts` will be edited by GAME-028 (and possibly GAME-029/030); merge order 025 → 027 → 028, expect rebases. SIM-140.2 (PLANNING) touches the item spec, not these files.

## Blocking questions
None blocking; planning with these defaults (Ming may correct them later):
1. Esc with a modifier (Shift+Esc etc.) — default: does not skip ("Esc alone").
2. Esc while typing in chat — default: ignored (does not skip).
3. Arrow keys while a seat button inside the map has focus — default: no step, no change (only the focused frame steers).
4. "Sit here" when already sitting at the own seat — default: hidden.
5. Cue on a click on a blocked/non-seat tile (not only "no path"/"taken") — default: show the cue; nothing for clicks outside the room grid.

## Split proposal
None (about 350 product lines plus tests).
