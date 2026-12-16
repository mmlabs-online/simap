## Attempt 1 — 2026-12-16
Verdict: REWORK

Reviewed commit 28e69b7d only (`git show 28e69b7d`).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0 (next typegen + tsc, no errors)
- `pnpm check:layers` — exit 0, "check-layers: 2377 files, no violations"
- `pnpm test` — exit 0, "Test Files 938 passed | 1 skipped (939); Tests 9759 passed | 7 skipped (9766)" (matches impl-log)
- `pnpm build` — exit 0
- Browser check (reviewer, not committed): a Vite bundle of the real `FakeTerminal` + `LightsButton` + `useLightsKey`
  inside the same overlay markup as `RoomMap.tsx:747-765` (stepper `z-10` bottom-left, top-right `z-10`, cover
  `inset-0 z-20`, button `z-30`), built CSS from `.next/static`, Chromium via Playwright, motion on:
  - typing runs (at 250 ms line 0 is `→ sta`), the full round streams in, then round 2 starts typing again (loops);
  - line 0 spans are `"→ static"` and `" glyphhanger --subset=Inter-Light.ttf"`: one space between prompt and command;
  - was sizes `rgb(255, 107, 107)` (red), now sizes `rgb(90, 247, 142)` (green), same font size as the line; final
    line `→ static` with the block cursor;
  - backtick typed in an `<input>`: lands in the input, `aria-pressed` stays `true`; backtick with focus on body:
    toggles to `false`; button click toggles back to `true`;
  - `reducedMotion: "reduce"`: all 23 lines present at 200 ms, no typing;
  - no page errors;
  - **Tab order while the cover is shown: `zoom` → `mute` → `Turn on the lights`**: the covered controls are still
    focusable, and `elementFromPoint` over the mute button returns the terminal title bar (see Issue 1).

### Acceptance criteria
- [x] Lightbulb button at the map's bottom-right with accessible label and `aria-pressed` — evidence:
  `LightsToggle.test.tsx` (both states, `type="button"`, icon `aria-hidden`); `RoomMap.test.tsx › bottomRight sits at
  the bottom-right, the stepper stays bottom-left`; `RoomMap.tsx:764`.
- [x] Pressing it hides the map, animated terminal loops with prompt, command, warnings, coloured was/now sizes, new
  prompt — evidence: `fake-terminal.test.ts` (order, tones, loop), `FakeTerminal.test.tsx`, browser check above.
  (But see Issue 1: the cover also hides the music/zoom controls while leaving them focusable.)
- [x] Button again, or backtick outside text inputs, shows the map; backtick ignored in inputs — evidence:
  `fake-terminal.test.ts › lightsKeyAction` (input, textarea, select, contenteditable, modifiers, repeat), reuse of
  `isTypingTarget` (`src/lib/sprites/move-input.ts:28`, covers contenteditable so the chat composer is guarded),
  browser check above.
- [x] No network request or stored state — evidence: no `fetch`/`apiFetch`/`localStorage`/`sessionStorage`/cookie in
  the new files; state is `useState` in `RoomMapSection.tsx:76`.
- [x] Reduced motion shows text without typing — evidence: `revealPlan(…, true)` test, `FakeTerminal.test.tsx`,
  `FakeTerminal.tsx:45` (no timers when reduced), browser check above.
- [ ] Unit tests cover generator and toggle; all checks pass — checks green and tests present, but the new cover
  behaviour (Issue 1) has no test.

### Issues
#### Issue 1 — 🔴 blocker — accessibility / correctness: the cover hides the zoom stepper and the top-right music controls but leaves them keyboard-focusable
- **Where**: `src/ui/roomlayout/RoomMap.tsx:750` (cover `absolute inset-0 z-20`) vs `:752` (stepper `z-10`) and
  `:757-760` (top-right slot `z-10`).
- **Expected**: the plan's own rule for this cover is "so the hidden map cannot be tabbed into" (plan, RoomMap row);
  nothing hidden under the terminal should receive keyboard focus. The ticket also keeps music out of scope ("Muting
  music … out of scope"), so turning the lights off should not take away the mute / now-playing controls.
- **Actual**: only the scroll region gets `inert` (`RoomMap.tsx:590`). The stepper and the `topRight` group (volume,
  now playing, queue on the check-in page) sit under the opaque terminal (`z-20` over `z-10`) but stay in the tab
  order. Reproduced in Chromium: Tab goes to the hidden zoom buttons, then the hidden mute button, before the
  lightbulb; the mute button's area is painted by the terminal title bar. Keyboard users focus invisible controls,
  and mouse users cannot reach mute while the lights are off.
- **Fix instruction**: in `RoomMap.tsx`, when `cover` is set:
  1. render the `topRight` wrapper above the cover (`z-30`, same as the lightbulb) so the music controls stay visible
     and usable; and
  2. hide the zoom stepper while covered (do not render it, or wrap it with `inert` and keep it under the cover; not
     rendering is simpler since zoom does nothing on a hidden map).
  Add a `RoomMap.test.tsx` case: with `cover` + `topRight` + corner `onZoom`, the top-right wrapper has `z-30` and the
  stepper is absent (or inside an `inert` element); without `cover` the existing classes are unchanged (the existing
  top-right tests at lines ~370-398 must still pass).

#### Issue 2 — 🟡 should-fix — layout: the lightbulb button covers the terminal's last lines
- **Where**: `src/ui/roomlayout/FakeTerminal.tsx:489` (body `p-3`) with the button at `RoomMap.tsx:764`
  (`absolute bottom-3 right-3`, 48 px).
- **Expected**: the streamed text, in particular the green "now" size at the end of the subset lines, stays readable.
- **Actual**: in the 720x420 render the button sits over the end of the third subset line (`now 90.13 KB` is partly
  hidden); at 390 px width, with more wrapping, it will cover more.
- **Fix instruction**: give the terminal body bottom padding that clears the button (e.g. `pb-16` instead of the
  bottom part of `p-3`, on-scale per the token guard), so auto-scroll keeps the last line above the button.

### Out-of-plan files
- `src/lib/icons.ts` (`"lightbulb"`): justified; `Icon` only accepts listed names and the font subset URL is built
  from `ICON_NAMES` (`icons.test.ts` keeps it sorted).
- `src/ui/checkin/CheckinView.test.tsx`: justified; existing `CHECKIN_MAP` `toEqual` must include `lights: true`.
- `scripts/check-tokens.mjs` allowlist entry for `FakeTerminal.tsx`: justified. The plan anticipated it ("add an
  allowed exception there and record why"), there are no theme-invariant dark tokens in `src/styles/tokens.css`, and
  the window is meant to look like a fixed screenshot in both themes. Not a High path. Note the entry is file-wide, so
  it also exempts the cursor's `h-[1em] w-[0.6em] translate-y-[0.15em]` (arbitrary-px rule); the reason text only
  mentions colours (nit below).

### Rules (CLAUDE.md)
- R1: no violations (`check:layers` green; lib `fake-terminal.ts` imports only lib; copy imported by ui only).
- D36: all visible text (labels, sr-only note, prompt, command, warning, subset templates, prop pool, file names) is
  in `src/ui/copy/lights.ts`; lib takes it as data. OK.
- R3/R6/R7: not affected. R4: out-of-plan files justified above. R5: see Issue 1 test.
- Timers: `FakeTerminal.tsx:44-70` clears the interval and every timeout in the effect cleanup; turning the lights on
  unmounts the terminal (`RoomMapSection.tsx:137`), so all timers stop. `useLightsKey` removes its listener on
  unmount/change (`LightsToggle.tsx:577`). OK.

### Blockers from review agents
None.

### Nits (do not block)
- The prompt `→ static` is typed character by character with the command (`FakeTerminal.tsx:448`, typing budget
  starts at line 0 part 0); a real shell shows the prompt at once and only the command is typed.
- `check-tokens.mjs` reason could say "fixed colours and the em-sized block cursor" since the allowlist is file-wide.
- `off` survives the map going to loading/empty (room switch), so the terminal comes back when the next room loads;
  fine, but worth a line in the spec note if Ming notices.

### Follow-ups (out of scope)
- Arrow-key walking still acts on the hidden map while the lights are off (accepted in the plan).

### Ming verification after merge
- Light and dark theme, 390 px width (button vs floating check-in button), typing timing, backtick on his keyboard
  layout (dead-key layouts report `Dead`, not `` ` ``).

## Attempt 2 — 2026-12-16
Verdict: PASS

Reviewed commit c0730ac7 (`git show c0730ac7`): 3 source lines in `RoomMap.tsx`/`FakeTerminal.tsx`, one new test, impl-log/ticket notes. Nothing else changed.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, "2377 files, no violations"
- `pnpm test` — exit 0 (all files passed, including the new RoomMap case)
- `pnpm build` — exit 0
- Browser (reviewer, not committed): attempt-1 Vite harness rebuilt with the real `FakeTerminal`, markup mirrored from the new `RoomMap.tsx` (stepper absent, top-right `z-30`), CSS from the fresh `.next` build, Chromium:
  - Tab order from the chat input: `mute` → `Turn on the lights` (hidden zoom no longer reachable);
  - `elementFromPoint` at the mute button centre returns the mute button (clickable above the cover);
  - last terminal line bottom 399 px vs lightbulb top 404 px (720x420, auto-scrolled): not covered;
  - typing, loop, colours, backtick behaviour, reduced motion and page errors unchanged from attempt 1 (no errors).
  Caveat: the harness mirrors the RoomMap markup; the real component is covered by the unit test below. The 390 px width was not rendered meaningfully (harness is fixed 720 px).

### Attempt 1 issues
- Issue 1 (blocker) — fixed. `RoomMap.tsx:751` renders the corner stepper only `&& !cover`; `:759` gives the top-right wrapper `z-30` when `cover` is set, else `z-10`. New test `RoomMap.test.tsx › while covered, topRight rises to z-30 and the corner stepper is not rendered` asserts both states, and the old top-right tests still pass.
- Issue 2 (should-fix) — fixed. `FakeTerminal.tsx:78` body `px-3 pt-3 pb-16`; measured clear of the button.

### Acceptance criteria
All met as in attempt 1; the unit-test criterion now also covers the cover behaviour.

### Out-of-plan files
None new.

### Nits
Attempt-1 nits remain optional (prompt typed char by char; `check-tokens.mjs` reason wording).

### Ming verification after merge
Unchanged from attempt 1 (light/dark theme, 390 px width with the floating check-in button, typing timing, backtick on his keyboard layout; also confirm the mute controls look right over the terminal).
