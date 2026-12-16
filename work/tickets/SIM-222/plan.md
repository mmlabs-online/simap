Status: READY

# Plan — SIM-222: Lightbulb button on the check-in map: "lights off" covers the map with an animated fake package-install terminal

## Scope summary
Not in `docs/spec-v1.md`; Ming put it in scope on 2026-12-16 as D211 (`work/decisions.md` line 217): "a lightbulb button at the
bottom-right of the check-in map hides the map behind an animated fake package-install terminal; the button or the backtick key
(outside text inputs) brings it back. Client-only, no API or stored state."

Ticket Scope (quoted): "Lights off: the map area is covered (map hidden, not unmounted unless the plan finds that simpler and
safe) by a fake terminal of the same size that types the command, streams the warning lines, prints the subset result lines with
red/green sizes, shows the prompt, and then loops"; "`prefers-reduced-motion`: show the full terminal text at once";
"All visible text ... in `src/ui/copy/` (D36); the fake terminal lines are generated in a pure lib module".
Out of scope: layout editor map, muting music / hiding chat, persistence.

Where the controls sit today (checked): in `src/ui/roomlayout/RoomMap.tsx` lines 740-756 the map is wrapped in a `relative` div
with the zoom stepper at `absolute bottom-3 left-3 z-10` (line 744) and the `topRight` slot (volume, now playing, queue) at
`absolute top-3 right-5 z-10` (line 751). The bottom-right corner of the map is free. The Capture button and `mapActions`
(Back to my seat, status picker, emotes) are NOT overlays: they are an in-flow row below the map (`exportControl`, lines 704-725,
rendered after the wrapper at line 760). So the lightbulb goes at `absolute bottom-3 right-3` in that same relative wrapper,
clear of the stepper (left), the top-right group and the Capture row. The check-in button slot (`CheckinView.tsx:31`,
`fixed right-4 bottom-20`) is below `lg` only and sits outside the map card; Ming verifies no visual clash at 390 px.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Lightbulb button at the map's bottom-right with accessible label and `aria-pressed` | `LightsToggle.test.tsx › renders aria-pressed=false and "Turn off the lights"` / `aria-pressed=true and "Turn on the lights"`; `RoomMap.test.tsx › bottomRight slot is placed at "absolute bottom-3 right-3"` and the stepper class `absolute bottom-3 left-3` is unchanged; local run: button visible bottom-right on `/checkin?room=<code>`, not overlapping stepper or top-right group |
| 2 | Pressing it hides the map, animated terminal loops: prompt, command, node warnings, "Subsetting ... (was N KB, now M KB)" with coloured sizes, new prompt | `fake-terminal.test.ts` (generator order, formatting, looping); `FakeTerminal.test.tsx › full text with red was / green now spans`; local run: press button, map covered by terminal of the same size, round repeats with a different file |
| 3 | Button again, or backtick outside text inputs, shows the map; backtick ignored in chat composer/any input | `lights-key.test.ts › backtick toggles`, `› ignored in input, textarea, select, contenteditable`, `› ignored with ctrl/meta/alt and on repeat`; local run: type a backtick in the chat composer, nothing happens |
| 4 | No network request or stored state; reload shows the map | Code review: no `fetch`/`apiFetch`/`localStorage`/`sessionStorage`/cookie use in the new files (`Grep`); state is a `useState` only; local run: reload shows the map |
| 5 | `prefers-reduced-motion`: text shown without typing animation | `FakeTerminal.test.tsx › reduced motion renders the whole round at once and starts no timer`; the "reduced" decision is a pure function `revealPlan(lines, reduced)` in lib, tested |
| 6 | Unit tests cover generator and toggle (button + shortcut + input guard); all checks pass | `pnpm format:check && pnpm typecheck && pnpm check:layers && pnpm test && pnpm build` green |

## Ming verification after merge
- Look and feel in a real browser: light and dark theme, 390 px width (button not hidden by the floating check-in button),
  timing of the typing animation, and that the backtick key works on his keyboard layout.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/fake-terminal.ts` | New. Pure: `buildRound(round, data): TerminalLine[]`, `formatKb(n)` ("281.34 KB"), `revealPlan(lines, reduced)`, `lightsKeyAction(e)` (toggle / ignore) | Pure logic first (rule 6); R1 lib | no |
| `src/lib/fake-terminal.test.ts` | New. Unit tests (see below) | R5 | no |
| `src/ui/copy/lights.ts` | New. `lightsCopy`: button labels, prompt (`→ static`), the command template, warning template (`(node:1077) Warning: Accessing non-existent property '<name>' of module exports inside circular dependency`), `Subsetting <in> to <out> (was <a>, now <b>)`, the property pool (cat, cd, chmod, cp ... which), the fixed font-file list | D36; new file avoids a hotspot on `copy/roomlayout.ts` | no |
| `src/ui/roomlayout/LightsToggle.tsx` | New. `LightsButton` (icon button, `aria-pressed`, `aria-label`), `useLightsKey(onToggle)` (window `keydown`, uses `lightsKeyAction`, cleaned up on unmount) | UI; R1 ui | no |
| `src/ui/roomlayout/FakeTerminal.tsx` | New. macOS-style dark window; steps through a round with timers (type command, stream warnings, subset lines, prompt with block cursor), then next round; `useReducedMotion` shows the full round; all timers cleared on unmount | UI | no |
| `src/ui/roomlayout/LightsToggle.test.tsx`, `src/ui/roomlayout/FakeTerminal.test.tsx` | New. `renderToStaticMarkup` tests, same style as `RoomMap.test.tsx` | R5 | no |
| `src/ui/roomlayout/RoomMap.tsx` | Modify (~15 lines): new optional props `bottomRight?: ReactNode` and `cover?: ReactNode`; the relative wrapper condition (line 740) also true when either is set; render `bottomRight` in `absolute bottom-3 right-3 z-30`, `cover` in `absolute inset-0 z-20`; wrap `{scroll}` in a `div.contents` that gets `inert` while `cover` is set so the hidden map cannot be tabbed into. Map stays mounted (keeps fit zoom, scroll, realtime state) | Overlay must sit inside the map's relative box and not move the stepper/top-right | no |
| `src/ui/roomlayout/RoomMap.test.tsx` | Modify: add tests for the new slots; existing stepper assertions (line 387/394) stay | R5 | no |
| `src/ui/roomlayout/RoomMapSection.tsx` | Modify (~15 lines): new prop `lights?: boolean`; when true holds `useState(false)` for "off", calls `useLightsKey`, passes `bottomRight={<LightsButton/>}` and `cover={off ? <FakeTerminal/> : undefined}` to `RoomMap`. Only the loaded map (not loading/empty/error) gets the button | The section owns map-level state | no |
| `src/ui/checkin/CheckinPage.tsx` | Modify (1 line, near line 680): pass `lights` to `RoomMapSection`. Alternatively add `lights: true` to `CHECKIN_MAP` in `CheckinView.tsx:19` (spread at line 680), which keeps `CheckinPage.tsx` untouched; prefer this | Only the check-in view gets it; the room page and editor do not | no |
| `src/ui/checkin/CheckinView.tsx` | Modify (1 line): `lights: true` in `CHECKIN_MAP` | see above | no |
| `docs/spec-v1.md` | Modify: add one PRE line (new checklist item next to the check-in map item at ~line 1071) describing the lights-off button, backtick shortcut, local-only, reduced motion (D211) | Ticket: "The plan adds a spec line" | no |

No file under a High path is touched.

## Data model / migration
None.

## API contract
None. No network request is added.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/fake-terminal.test.ts › buildRound order` | Line kinds in order: prompt+command, N warning lines, three subset lines (`.ttf` -> subset `.ttf`, `.zopfli.woff`, `.woff2`), final prompt with cursor |
| `› warnings are one per pool entry, in pool order, with the fixed pid` | Deterministic output for the same input |
| `› formatKb` | `281.34` -> "281.34 KB", `255.1` -> "255.1 KB" (trailing zeros trimmed), 0 and large values |
| `› subset sizes: now < was, both formatted, tagged tone red (was) / green (now)` | Coloured sizes data |
| `› rounds loop: round k and k+n use the same file, consecutive rounds use different files` | Loop over the small fixed list, wraps around, negative/huge round numbers safe |
| `› revealPlan(reduced=true) reveals all lines in one step; false gives increasing delays` | Reduced motion without the typing animation |
| `› lightsKeyAction` | Backtick -> toggle; other keys, ctrl/meta/alt combos and `repeat` -> ignore; target input, textarea, select, contenteditable (reusing `isTypingTarget` from `src/lib/sprites/move-input.ts`) -> ignore; null target -> toggle |
| `src/ui/roomlayout/LightsToggle.test.tsx` | Both label/`aria-pressed` states; button is `type="button"`; icon is `aria-hidden` |
| `src/ui/roomlayout/FakeTerminal.test.tsx` | Reduced-motion render shows the full text, red `was` and green `now` spans; terminal has `role="img"` or `aria-hidden` plus an sr-only note so screen readers are not flooded |
| `src/ui/roomlayout/RoomMap.test.tsx › bottomRight / cover slots` | Class placement, `inert` on the map while covered, wrapper present with only these props, stepper unchanged |
| `src/ui/roomlayout/RoomMapSection` toggle state | A pure helper `nextLights(off)` or the `lightsKeyAction` result drives `setOff((v) => !v)`; button click and key both flip (covered via the lib tests plus a markup test with initial state) |

## Approach
1. Lib: write `src/lib/fake-terminal.ts` and its tests first. Generator returns structured lines
   (`{kind: "prompt"|"command"|"warning"|"subset"|"cursor", parts: [{text, tone?}]}`) from a data object supplied by the UI
   (copy cannot be imported from lib), so no visible English lives in lib (D36) and the output is still testable.
   Reuse `isTypingTarget` from `src/lib/sprites/move-input.ts` (lib -> lib, allowed).
2. Copy: `src/ui/copy/lights.ts` with all strings and the data the generator needs.
3. UI components: `LightsButton` (reuse the existing `Button`/icon style used by `VolumeControl`; check `src/ui/music` for the icon
   convention), `FakeTerminal` (dark background fixed in the component, not theme tokens, so it looks the same in light and dark;
   monospace; `overflow-hidden`, auto-scroll to the bottom as lines stream; `setTimeout` chain in one `useEffect` keyed on
   round, cleared in cleanup; `matchMedia("(prefers-reduced-motion: reduce)")` read in an effect, first render matches the
   server).
4. `RoomMap` slots and `RoomMapSection` state as listed. Keep the map mounted (no remount, fit zoom and presence animation
   survive); cover it with the opaque terminal and mark it `inert`.
5. Enable via `CHECKIN_MAP.lights` so the room page and layout editor are unchanged.
6. Add the spec line. Run all checks.

Rules: R1 (lib generator, ui components, copy under `src/ui/copy`, imports via `@/`; `pnpm check:layers`), D36 copy, R3/R6/R7 not
affected (no env, no org data, no route), R4 (nothing beyond this list).

## Specialist input used
None (fast lane, no consult).

## Assumptions
- Hotspots: `RoomMap.tsx`, `RoomMapSection.tsx` and `CheckinView.tsx` may be edited by other open tickets; I did not check the
  board for overlaps, so the orchestrator should expect a rebase there. Changes are small and additive.
- The overlay covers the scroll area only (the in-flow Capture / actions row under the map stays usable); Ming's wording is "the
  map", and the ticket says "a fake terminal of the same size".
- While lights are off, the map's walking keys (arrows) on the check-in page still act on the hidden map; this is accepted for v1
  and not changed here (out of scope, R4). Noted as a follow-up if Ming dislikes it.
- Backtick is matched by `event.key === "`"` (layout independent); `event.code` is not used.
- Dark terminal colours are fixed hex values inside the component (a fake window, like a screenshot), not new theme tokens; if
  `src/ui/screen-tokens.test.ts` forbids raw colours, use existing tokens or add an allowed exception there and record why.
- The terminal loop uses a fixed list of about 3-4 font files and fixed fake sizes; no randomness (deterministic and testable).

## Blocking questions
None.

## Split proposal
None. Estimated diff about 350 lines including tests.
