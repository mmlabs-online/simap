## Attempt 1 — 2026-12-07

### Files touched
| File | Required because |
|---|---|
| src/lib/sprites/move-input.ts (+test) | Pure intent/key/click/gating logic (AC 1, 2, 4, 5) |
| src/lib/sprites/walk.ts, walk.test.ts | `isSkipEvent`: Esc alone, not in a typing target; `MODIFIER_KEYS` removed (AC 3) |
| src/ui/roomlayout/useWalks.ts | `pointerdown` listener removed; keydown passes the event (AC 3) |
| src/ui/roomlayout/useKeySteer.ts (+test) | Frame arrow steps (AC 2) |
| src/ui/roomlayout/useCameraEase.ts | `steering` option; keys go through `keyAction` (AC 2) |
| src/ui/roomlayout/MoveCue.tsx | "Can't reach" cue |
| src/ui/roomlayout/RoomMap.tsx (+test) | `PresenceMapProps.move` (`MoveInputProps`), stage click, cue, key steer wiring |
| src/ui/checkin/CheckinSeatActions.tsx, CheckinButton.tsx (+tests) | "Sit here" / "Back to my seat" buttons (AC 4) |
| src/ui/checkin/CheckinPage.tsx | `canSteer`, `moveHandle`, `away`, `move` prop, wiring |
| src/ui/copy/movement.ts | D36 copy |

### Tests added / changed
- move-input.test: canSteer, isTypingTarget, keyAction, tileAtPoint, clickAction, showSitHere/showBackToSeat
- walk.test › only Esc alone skips (rewritten)
- useKeySteer.test: steps, ignores, release
- CheckinButton.test › Back to my seat; CheckinSeatActions.test › Sit here; RoomMap.test › move cue

### Checks (actual output summary)
- format:check: all files correct format
- typecheck + check:layers: pass
- test: 633 files passed | 1 skipped; 6521 tests passed | 7 skipped
- build: pass
- Not run: manual browser checks (click/tap, touch pan at 390 px, Esc skip, typing in chat); real-device touch is Ming's.

### Out-of-plan files
None. `useDragPan.ts` and `SeatOverlay.tsx` unchanged, as planned.

### Follow-ups (noticed, not done)
- `isTypingTarget` takes `unknown` (cast inside) so DOM `EventTarget` passes without casts at call sites.
- GAME-028: fill `handle`, call `onAwayChange`, wire `onRelease`.

### Scope self-check
- Could the diff be smaller? No.
