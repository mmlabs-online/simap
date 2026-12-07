## Attempt 1 — 2026-12-07
Verdict: PASS

Reviewed: implementation commit `f3bbdf0e` on `claude/quirky-allen-7ggpiy` (the branch's other changes under `work/` are batch bookkeeping). Ming's batch answers 7, 8, 9 and 13 (work/batches/2026-12-07-2.md:27-33) are taken at their defaults.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format." (1711 files)
- `pnpm typecheck && pnpm check:layers`: exit 0, route types generated, tsc clean; "check-layers: 1605 files, no violations"
- `pnpm test`: exit 0, Test Files 633 passed | 1 skipped (634); Tests 6521 passed | 7 skipped (6528). Same as impl-log.
- `pnpm build`: exit 0, "Compiled successfully"
- `pnpm test:db`: not run (CI only, and this ticket has no DB change)

### Acceptance criteria
- [x] 1. A click on a free tile emits a move intent, a click on any seat opens its detail, and a pan drag emits neither. Evidence: `clickAction` (src/lib/sprites/move-input.ts:90-102) uses GAME-025 `walkTarget` only: free → goto, sit → sit, own_seat → seat, taken/blocked/seat → cue, out_of_bounds → none, insideControl → none. Tests: move-input.test.ts › "clickAction" "maps targets to intents and cues" and "outside the room and inside a control do nothing"; "tileAtPoint" (origin/edges/negative bounds, zoom 0.5/2, scaled stage). The stage handler (src/ui/roomlayout/RoomMap.tsx:310-330) is attached only when `move` is set (l.346) and skips targets inside `button, a, [role=button]`, so the seat button's own `onClick` still opens detail. `useDragPan.ts` is unchanged, and its capture-phase blocker still swallows the click after a drag.
- [x] 2. Arrow keys emit one-tile intents only when the map has focus in the check-in room, Shift + arrows pan, and typing in chat never moves. Evidence: `keyAction` (move-input.ts:61-70) plus the "keyAction" tests (steering / not steering / modifiers). `createKeySteer` acts only when the target is the frame (useKeySteer.ts:24-30), tested in useKeySteer.test.ts › "ignores other targets, modifiers and other keys without preventing" and "steps on every arrow keydown…". `useCameraEase` pans only on `keyAction(...).kind === "pan"` and strips Shift before `e.key` (useCameraEase.ts:254-266). Without steering the behaviour equals the old guard at l.186, because `keyAction` returns pan only with no modifiers. A chat input is never the frame, so no step.
- [x] 3. Only Esc skips running walks, and clicks, taps, arrows and drags never skip. Evidence: `isSkipEvent` (src/lib/sprites/walk.ts:312-324) is true only for keydown Escape with no modifier and no typing target. walk.test.ts › "only Esc alone skips" covers modifiers, INPUT/TEXTAREA/SELECT/contenteditable, pointerdown, click, other keys and keyup Escape. useWalks.ts:65 has only the window keydown listener, and `pointerdown` is removed.
- [x] 4. "Sit here" and "Back to my seat" show only in the stated conditions and are keyboard-operable and labelled. Evidence: `showSitHere` / `showBackToSeat` (move-input.ts:107-130) plus the "showSitHere / showBackToSeat" tests. Both buttons are real `<Button type="button">` with `aria-label` from `movementCopy` (CheckinSeatActions.tsx `sitHere` block, CheckinButton.tsx "Back to my seat" block shown only for `checkout`). Tests: CheckinSeatActions.test › "Sit here is a labelled button only with the sitHere prop" and CheckinButton.test › "Back to my seat shows only beside Check out, labelled". Wiring is at CheckinPage.tsx:421-432 and 519-524.
- [x] 5. Members not checked in (or in another room) get no move intents. Evidence: `canSteer` (move-input.ts:19-21) plus the "canSteer" test. `move` is passed only when `steer && my` (CheckinPage.tsx:252). Without `move`, RoomMap attaches no stage click (l.346), `useKeySteer` is disabled and `steering` is false (l.271-280).
- [x] 6. Checks: all green (above).

Ming verification after merge (not the reviewer's; carry these in the PR): run local `pnpm dev` on desktop and at 390 px and check:
- a click or tap on a free tile vs a seat: seat detail still opens;
- the "can't reach" cue on a blocked or taken tile;
- a touch pan produces no tap intent;
- typing arrows in chat does not step;
- Shift + arrows pan in the check-in room, and plain arrows no longer pan there;
- Esc-only skip of a walk-in;
- a real-device touch check (tap vs scroll).

The implementer did not run these manual browser checks (impl-log).

### Contract for GAME-028 (checked against plan.md "Intent contract")
- `MoveIntent` (goto/tile, sit/spot, seat, step/dir), `MoveOutcome` (`{ok:true}` or `{ok:false; reason:"unreachable"|"invalid"}`) and `MoveHandle` (`{ intent(i) => MoveOutcome }`) match the plan exactly: move-input.ts:6-16.
- `MoveInputProps = { ownSeatId; takenSitSpots?: ReadonlySet<string>; onAwayChange; handle: { current: MoveHandle | null } }` is in RoomMap.tsx:72-80, which the plan allows, and is on `PresenceMapProps.move` (l.97).
- `useKeySteer(frameRef, { enabled, onStep, onRelease })` has `onRelease`, fired on arrow keyup, frame blur and window blur (useKeySteer.ts:31-37, 55-58). RoomMap wires it as a no-op stub (RoomMap.tsx:279), as planned.

### Deviation: `isTypingTarget(target: unknown)` / `isSkipEvent({ target?: unknown })`
I accept this deviation. The plan typed the parameter `{ tagName?; isContentEditable? } | null`. The implementer used `unknown` with one internal cast (move-input.ts:24-30) so that DOM `EventTarget` and `KeyboardEvent` can be passed without casts at the call sites (useWalks.ts:62-63). At runtime the function is null-safe and the `tagName ?? ""` default is safe. The public behaviour and the tests are unchanged, and the type is not part of the GAME-028 contract. The cost is that a wrong argument shape compiles silently. This is minor for a predicate that only returns false on unknown input.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: the lib stays pure (move-input imports only `./placement`, `./types`, `./walk-path`). The new `walk.ts` → `move-input` import adds no cycle, because neither `placement` nor `walk-path` imports `walk`. `check:layers` is clean.
- R4: no out-of-plan files. `useDragPan.ts` and `SeatOverlay.tsx` are untouched, as the plan says.
- R5: new logic has tests.
- D36: copy is in src/ui/copy/movement.ts.
- No High path is touched.

### Blockers from review agents
None. No review trigger matches: no `src/server/`, auth, migrations or workflows changed.

### Nits (do not block)
- MoveCue.tsx:26: the `role="status"` span mounts with its text already inside. Some screen readers do not announce a live region that is inserted already filled. A persistent, empty status region in RoomMap that receives the text would be more reliable. This was built as planned.
- RoomMap.tsx:325/328: `n: (cue?.n ?? 0) + 1` reads `cue` from the render closure. That is fine for clicks. A functional `setCue(c => …)` would be sturdier.
- walk.ts:1: the relative `./move-input` import sits above the `@/` imports (format passes, so this is only about ordering style).
- useKeySteer.ts:32: any arrow keyup releases, even one whose keydown was ignored (Shift held). This is harmless because release is idempotent in GAME-028, but worth noting for GAME-028.

### Follow-ups (out of scope)
- GAME-028: fill `handle`, call `onAwayChange`, wire `onRelease` to `own.release()`, add camera follow near the edge, and add the "You are at …" live region (already in GAME-028's plan).
