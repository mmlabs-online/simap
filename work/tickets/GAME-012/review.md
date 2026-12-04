Verdict: PASS

## Attempt 1 — 2026-12-04
Verdict: PASS

Diff base: `origin/feature/change-game-ui...HEAD` (GAME track, D136).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0 / exit 0, "check-layers: 1346 files, no violations"
- `pnpm test` — exit 0, "Test Files 534 passed | 1 skipped (535); Tests 5352 passed | 7 skipped (5359)" (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — CI-only, no DB or migration change in this ticket.
- Targeted: `vitest run ease.test.ts useCameraEase.test.ts useDragPan.test.ts` — 3 files, 33 tests passed.

Smoke (reviewer, Playwright + system Chrome, `pnpm dev`, `/dev/roommap`, run twice: `reducedMotion: no-preference` and `reduce`):
- no-preference: stepper `+` x25 → mid-ease stage `transform: scale(0.958045)`; 400 ms later transform `""`. ArrowRight on the focused frame → scrollLeft 0 → 40. Wheel deltaY 100 → scrollTop 0 → 100. Drag 50 px left → scrollLeft 40 → 90 (drag follows the pointer). Seat button click right after a `+` click (mid-ease) → clicked. All scroll values integers. No console or page errors.
- reduce: mid-zoom transform `""` (no ease); key, wheel, drag and seat click behave the same; no errors.
- Page scroll at the bottom edge: page `scrollY` stayed 0 (the page is not taller than the viewport here, and the frame keeps `overscroll-contain`, so this is the pre-ticket behaviour, see below).

### Acceptance criteria
- [x] Zoom steps and range unchanged — `zoom.ts`/`zoom.test.ts`/`useWheelZoom.ts`/`pan.ts`/`useDragPan.ts` have no diff (`git diff --stat`); zoom still commits to React state at once (`RoomMap.tsx:227-232` only reads `effective`); stepper showed the target level.
- [x] Easing is whole-pixel at rest — `ease.test.ts › zoom ease end state` (exactly 1), `› pan ease end state` (integer each frame, exactly target at k=1); `useCameraEase.test.ts › settles and clears the stage transform`; `clearStage` empties transform, transform-origin and will-change (`useCameraEase.ts:78-88`); smoke: transform `""` and integer scroll after settling.
- [x] Reduced motion: instant — `on = enabled && !reduced` (`useCameraEase.ts:220`) gates the zoom layout effect (`:226`) and the listener effect (no scroll/key/wheel/pointerdown listeners attached); a flip mid-ease runs the effect cleanup, which calls `snap()`. Smoke with emulated reduce: no transform mid-zoom. Note: the planned hook-level tests (`reduced motion: …`, `no ease on first paint, room switch or fit change`) do not exist; impl-log discloses this (no DOM test env). Accepted on reading + smoke; see Issue 2.
- [x] Zoom eases between steps — `useCameraEase.test.ts › zoom change starts a transform ease…`, `› new zoom mid-ease starts from the current visual zoom`; `ease.test.ts › easeOrigin` (incl. fixed-point round trip). I checked the origin math: with s0 = 1/r and origin `(after-before)·r/(r-1)` frame 0 reproduces the old view exactly, so the shrunken transformed overflow never clamps the anchored scroll. Stepper is outside the frame (`RoomMap.tsx:316-327`), so stepper clicks do not hit the snap and do retarget.
- [x] Key and wheel panning ease; drag unchanged — tests `arrow key eases…`, `ignores modified keys…`, `wheel notches accumulate…`, `leaves fine trackpad deltas…`, `pointerdown cancels the ease and snaps to target`; `useDragPan.test.ts` untouched and green; smoke drag OK.
- [x] rAF cancelled on unmount and new input; retarget — `run()` cancels before requesting (single handle); effect cleanup calls `snap()` which cancels (`:117-128`) and writes nothing when refs are already detached; test `unmount cancels the frame`. Pan retarget accumulates from the current target (`:133-145`), test `new pan input mid-ease extends the target`.

Focus points checked:
- Keys: `keydown` listener is on the frame and requires `ev.target === el` (`:240`), so focused seat buttons, inputs, chat and other controls never lose arrow keys. Shift/Ctrl/Meta/Alt not intercepted; Space left native.
- Edges: `preventDefault` only when the clamped target differs from the current one; at an edge the event stays native, so edge behaviour is unchanged (the frame already had `overscroll-contain` before this ticket, so a wheel at the edge did not chain to the page before either).
- pointerdown: window capture runs before `useDragPan`'s element capture listener; it only snaps, never prevents default, filters to `el.contains(target)`; clicks on seats work (smoke).
- impl-log claims match the code and my check output.

### Issues
#### Issue 1 — 🟡 should-fix — zoom during a running pan ease
- **Where**: `src/ui/roomlayout/useCameraEase.ts:159-182` (`zoom()`) with the pan tick at `:95-100`
- **Expected**: a zoom that commits while a key/wheel pan ease is running ends at the zoom's scroll (the Ctrl+wheel anchor, or the unchanged scroll for the stepper).
- **Actual**: `pan.fromL/toL` are old-zoom pixels; the tick keeps writing them after the layout changed, overwriting the wheel anchor `useWheelZoom` just set and leaving the settled scroll off by about (r-1)·scroll px (e.g. wheel notch then Ctrl+wheel within 180 ms). The rest state is still whole-pixel and valid, only the position is wrong.
- **Fix instruction**: at the start of `zoom()`, drop the in-flight pan (`pan = null`; the layout effect already read the current scroll as `after`), or scale `pan.fromL/toL/fromT/toT` by `ratio` and re-clamp; add a factory test "zoom mid-pan does not overwrite the post-zoom scroll".

#### Issue 2 — 🟡 should-fix — planned hook-gating tests missing
- **Where**: `src/ui/roomlayout/useCameraEase.ts:220-226`; plan "Tests to write" rows `no ease on first paint, room switch or fit change` and `reduced motion: …`
- **Expected**: the gating decision has a unit test (R5).
- **Actual**: covered by reading and smoke only (disclosed in impl-log).
- **Fix instruction**: extract the condition into a pure exported `shouldEaseZoom(prev, next, on)` and unit-test first paint (`prev` null), resetKey change, same zoom, and `on=false`.

### Rules (CLAUDE.md)
No violations found. R1: ui imports only `@/lib/sprites/ease`; lib file is pure (check:layers green). R4: changed files equal the plan's file list (plus ticket work files). R2/R3/R6/R7 not touched. R5: checks green; new math and factory have tests (gap noted in Issue 2).

### Blockers from review agents
None

### Nits (do not block)
- `useCameraEase.ts:167` `if (ratio === 1) return;` leaves an in-flight zoom anim scaling relative to the previous layout; clearing the stage (`clearStage()`) there would be exact. Float equality makes this near-impossible in practice.
- `useCameraEase.ts:58` notch heuristic: macOS trackpad swipes can emit integer pixel deltas ≥ 50 (Safari/Chrome), which would be eased instead of native. Chrome also already smooth-scrolls mouse notches natively, so the JS ease mostly doubles it. Worth checking in Ming's trackpad verification.
- A wheel notch during an active drag now tweens scroll for 180 ms while the drag also writes scroll (brief fight); before, native wheel scroll was overwritten on the next pointermove.
- Mid-ease retarget origin for wheel zoom is approximate (impl-log follow-up); stepper retarget (origin 0) is exact.

### Follow-ups (out of scope)
- Issues 1-2 if not fixed in this ticket.
- Ming verification after merge (carry into the PR): feel of 180 ms easeOutCubic on a real trackpad and mouse wheel on the deployed check-in map; trackpad fling not intercepted; scrollbar flicker on zoom-out (plan assumption 6).
