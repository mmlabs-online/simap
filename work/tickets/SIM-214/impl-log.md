## Attempt 1 — 2026-12-16

### Files touched
| File | Required because |
|---|---|
| src/lib/fake-terminal.ts | Pure generator: buildRound, formatKb, fileOfRound, revealPlan, lightsKeyAction (plan) |
| src/lib/fake-terminal.test.ts | Generator, format, loop, reveal plan, key guard tests |
| src/ui/copy/lights.ts | D36 copy and terminal data (prompt, templates, props, font files) |
| src/ui/roomlayout/LightsToggle.tsx | LightsButton (aria-pressed) and useLightsKey |
| src/ui/roomlayout/FakeTerminal.tsx | Animated terminal; timers cleared on unmount; reduced motion shows one full round, no loop |
| src/ui/roomlayout/LightsToggle.test.tsx, FakeTerminal.test.tsx | Plan tests |
| src/ui/roomlayout/RoomMap.tsx | `bottomRight` and `cover` slots; map stays mounted, scroll region gets `inert` while covered |
| src/ui/roomlayout/RoomMap.test.tsx | Slot tests |
| src/ui/roomlayout/RoomMapSection.tsx | `lights` prop, `off` state, useLightsKey; only a loaded, non-empty map gets the button |
| src/ui/roomlayout/RoomMapSection.test.tsx | Lights prop tests (spy on RoomMap props) |
| src/ui/checkin/CheckinView.tsx | `lights: true` in CHECKIN_MAP |
| docs/spec-v1.md | One PRE line (D210) |

### Tests added / changed
- src/lib/fake-terminal.test.ts: buildRound order; warnings per pool entry and pid; sizes and tones; rounds loop; formatKb; revealPlan reduced vs delays; lightsKeyAction (toggle, other keys, typing targets, modifiers/repeat)
- LightsToggle.test.tsx: both labels and aria-pressed states, type=button, icon aria-hidden
- FakeTerminal.test.tsx: reduced render shows full text with red/green spans; sr-only note and aria-hidden; non-reduced shows only the start
- RoomMap.test.tsx: bottomRight placement with stepper unchanged; cover placement and inert
- RoomMapSection.test.tsx: lights button passed only when asked; none on an empty map
- CheckinView.test.tsx: CHECKIN_MAP expectation gets `lights: true`

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: next typegen + tsc --noEmit, no errors
- check:layers: 2377 files, no violations
- test: Test Files 938 passed | 1 skipped (939); Tests 9759 passed | 7 skipped (9766)
- build: pnpm build exit 0
- Browser check: rendered FakeTerminal (reduced motion, static markup) with the built CSS in Chrome via Playwright harness in the scratchpad (not committed, screenshot /tmp/claude-0/s/411578401917/scratchpad/term.png): dark window with three dots, cyan prompt, command, wrapped node warning lines. This found a missing space between prompt and command, fixed. Not checked in a browser: the typing animation, the button on the live map, the backtick key (static render only; no signed-in dev server).

### Out-of-plan files
- src/lib/icons.ts: added "lightbulb" (Icon accepts only listed names; font subset).
- src/ui/checkin/CheckinView.test.tsx: existing `CHECKIN_MAP toEqual` assertion needed `lights: true`.
- scripts/check-tokens.mjs: allowlist entry for FakeTerminal.tsx (fixed hex colours so the window looks the same in both themes; the token guard otherwise fails).
- Note: scripts/check-tokens.test.ts lists files with `git ls-files`, so new files must be tracked. I ran `git add -N` on the new files (intent-to-add, no content staged, no commit).

### Follow-ups (noticed, not done)
- RoomMap needed no `div.contents` wrapper: `inert` is set on the existing scroll region div instead (an existing test pins the wrapper markup).
- Arrow-key walking still acts on the hidden map while lights are off (accepted in plan).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +420 lines including tests; 16 files.

## Attempt 2 — REWORK (review attempt 1)

### Files touched
- src/ui/roomlayout/RoomMap.tsx: with `cover`, the `topRight` wrapper is `z-30` (above the cover, music stays usable); the corner zoom stepper is not rendered while covered. Without `cover` classes are unchanged. Required by blocker 1.
- src/ui/roomlayout/FakeTerminal.tsx: body `p-3` -> `px-3 pt-3 pb-16` so the lightbulb button does not cover the last lines. Required by should-fix 2.
- src/ui/roomlayout/RoomMap.test.tsx: new case, covered: top-right `z-30`, stepper absent; uncovered: `z-10` and stepper present.

### Checks
- format:check, typecheck, check:layers: green (2377 files, no violations)
- test: Tests 9760 passed | 7 skipped (see final run); build: exit 0

### Out-of-plan files
None.

### Scope self-check
Only the two review issues fixed. Not committed.
