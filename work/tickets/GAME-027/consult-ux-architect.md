# Consult — ux-architect — GAME-027 (2026-12-07)

Read-only. Read: the ticket, PRE-09 *Input*, OQ-118/119/122, D152, `useWalks.ts`, `useCameraEase.ts`, `walk.ts`. Not read: `RoomMap.tsx`, `SeatOverlay.tsx`, the check-in view. GAME-025 is not built.

## Findings
- **Skip today (`useWalks.ts` 60-71):** window `pointerdown` and `keydown` call `isSkipEvent` (`src/lib/sprites/walk.ts:313`), true for any pointerdown and any non-modifier keydown; `walk.test.ts` (~l.462) asserts this and must be rewritten.
- **Key panning (`useCameraEase.ts`):** frame-only listener (`ev.target === el`); `key()` returns early with ctrl/meta/alt/shift, so Shift+arrow pan is new behaviour; arrows go through `keyPanDelta` with an eased pan; `preventDefault` only when it pans (a focused scrollable frame may also scroll natively).
- **Click vs drag:** `useDragPan.ts` (~l.173) blocks the synthetic click after a pan drag via a capture-phase click blocker on the frame; a tile click can reuse it ("a drag never moves").
- **Spec:** arrow repeat 357 ms per tile (`STEP_MS`); camera follow within 2 tiles of the edge is OQ-118 but not in this ticket's scope (GAME-028); a seat click/keyboard activation opens seat detail for every seat including your own; no path or a taken spot shows a short "can't reach" cue, not colour alone; intents only here (walking GAME-028, writes GAME-030).

## Recommendations
1. **Pure intent module (R1, lib, no DOM)** in `src/lib/sprites/` or `src/lib/`, unit-tested. Inputs: click result (tile, seat hit, drag happened) and key event. Output: `{kind:"move", tile, sitSpot?} | {kind:"step", dir} | {kind:"openSeat"} | {kind:"pan", dir} | none`. Gating `{checkedInRoomId, shownRoomId, hasActiveCheckIn, browseMode, superAdmin}`; false → none. Reuse GAME-025's `WalkGrid` / reachability for "can't reach".
2. **Skip rule:** `isSkipEvent` Esc-only (`Escape`, no input target); remove the `pointerdown` listener; keep on window (Esc works with map or page focused); rewrite the test (pointerdown false, arrows false, Escape true).
3. **Keyboard:** extend the frame keydown path (no second window listener). Plain arrow with `moveEnabled` → step + `preventDefault`; Shift+arrow → pan (relax the shift guard when `moveEnabled`); arrow without `moveEnabled` → pan as today. `moveEnabled` as a `useCameraEase` option. Throttle intents to one per 357 ms (OS repeat ~30 Hz). Ignore input/textarea/select/contenteditable targets with one tested `isTypingTarget` helper. Arrows move only when `ev.target === frame`; Enter/Space on a focused seat keeps opening its detail.
4. **Pointer:** click handler (drag blocker works unchanged; touch taps become clicks). Seat hit (seat button target) → seat detail; else pixel-to-tile mapping. Same drag threshold for touch; check `touch-action`.
5. **Controls:** "Sit here" in `SeatOverlay` detail only for the viewer's own active check-in seat when not sitting on it. "Back to my seat" beside Check out only while away; prop `awayFromSeat` (default false) until GAME-028. Real `<button>`s with `aria-label`; copy in `src/ui/copy/` (D36). "Can't reach" cue: text or icon plus `aria-live`, not colour alone.
6. **Tests:** intent mapping table (tile, seat, drag, key, gating), skip rule. Manual: desktop and 390 px, touch tap vs pan drag, typing in chat with the map focused.

## Risks
- Touch tap moving a few px classified as drag (existing threshold; real device test).
- Native scroll fighting arrows; always `preventDefault` on a step.
- Esc also closes dialogs/seat detail: no `stopPropagation`; skip only while walks run; do not eat Esc from an open popup.
- Intent shape must match GAME-025's grid API; GAME-027 emits intents only.
- Removing the pointerdown skip changes PRE-07 behaviour (intended by D152); copy/hints may need updating.

## Open questions
1. Arrow-move with focus on a seat button, or only on the frame? (Recommend frame only.)
2. Camera follow near the edge (OQ-118) belongs to GAME-028?
3. Does GAME-025 expose a reachability helper for the "can't reach" cue, or does it wait for GAME-028 feedback?
4. "Away from my seat" before GAME-028: stub prop?
