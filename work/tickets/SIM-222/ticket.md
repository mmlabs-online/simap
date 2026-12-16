# SIM-222: Lightbulb button on the check-in map: "lights off" covers the map with an animated fake package-install terminal

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-16 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/481 |

## Goal
A member can "turn off the lights" on the check-in map with one click: the map is hidden and replaced by an animated
terminal that looks like a package install running, and one click (or a shortcut) brings the map back.

## Scope reference
- Not in `docs/spec-v1.md`; Ming put it in scope on 2026-12-16 (D211): "nút bóng đèn ở góc dưới phải map: bấm thì tắt
  map và phủ một terminal giả đang chạy cài package (prompt zsh, warning của node, các dòng Subsetting … was/now KB);
  bấm lại thì bật map", with a keyboard shortcut. The plan adds a spec line under the check-in room view (PRE).
- Reference screenshot (not committed): a dark macOS-style terminal window; a zsh prompt (`→ static`) runs
  `glyphhanger --subset=Inter-Light.ttf`, then a stream of `(node:1077) Warning: Accessing non-existent property '<name>'
  of module exports inside circular dependency` lines (cat, cd, chmod, cp, …, which), then three lines `Subsetting
  Inter-Light.ttf to Inter-Light-subset.ttf (was 281.34 KB, now 255.1 KB)` (and `.zopfli.woff`, `.woff2`) with the
  "was" size in red and the "now" size in green, then a new prompt with a block cursor.

## Scope
- A lightbulb icon button at the bottom-right corner of the check-in map (the presence view), with an accessible
  label ("Turn off the lights" / "Turn on the lights", `aria-pressed`).
- Lights off: the map area is covered (map hidden, not unmounted unless the plan finds that simpler and safe) by a fake
  terminal of the same size that types the command, streams the warning lines, prints the subset result lines with
  red/green sizes, shows the prompt, and then loops (new fake file/command each round from a small fixed list).
- Lights on again: the lightbulb button (still visible over the terminal) or a keyboard shortcut (`` ` `` backtick,
  ignored while focus is in an input, textarea or contenteditable, e.g. the chat composer).
- Local to the browser tab: no API call, no stored state, nothing seen by other members; a reload shows the map.
- `prefers-reduced-motion`: show the full terminal text at once (no typing animation).
- All visible text (button labels, the fake lines) in `src/ui/copy/` (D36); the fake terminal lines are generated
  in a pure lib module so they can be unit-tested.

## Out of scope
- The layout editor map and any other map than the check-in view.
- Muting music, hiding chat or the side panels, or changing presence status.
- Persisting the state across reloads or tabs.

## Acceptance criteria
- [ ] The check-in map shows a lightbulb button at its bottom-right corner with an accessible label and `aria-pressed`.
- [ ] Pressing it hides the map and shows an animated terminal (prompt, command, node warning lines, "Subsetting … (was
  N KB, now M KB)" lines with the sizes coloured, then a new prompt) that keeps looping while the lights are off.
- [ ] Pressing the button again, or the backtick key outside text inputs, shows the map again; the backtick key does
  nothing while typing in the chat composer or any input.
- [ ] No network request or stored state is added; a reload shows the map.
- [ ] With `prefers-reduced-motion`, the terminal shows its text without the typing animation.
- [ ] Unit tests cover the fake-line generator and the toggle (button and shortcut, input guard); all checks pass.

## Technical notes
- Files (to confirm in the plan): `src/ui/roomlayout/` or `src/ui/checkin/` (button + overlay component),
  `src/lib/<new>/fake-terminal.ts` (pure line generator), `src/ui/copy/<feature>.ts`, tests beside them,
  `docs/spec-v1.md` (one PRE line).
- Risks / open questions: the map's existing bottom-right controls (zoom, Capture) may already sit there — the plan
  places the button without overlapping them; timers must stop when lights are turned on or the view unmounts.

## Test plan
- Unit: line generator (deterministic order, sizes formatted "281.34 KB", loop), toggle state, shortcut input guard.
- Manual: check-in map in light and dark theme; turn off/on by button and backtick; reduced motion.

## Notes / answers from Ming
- 2026-12-16: in scope (D211) with the defaults: loops continuously; check-in map only; not remembered across
  reloads; only the clicking member's screen; plus a keyboard shortcut to toggle.

## Handoff

### 2026-12-16 — claude — DONE
- Agent calls: planner×1 sonnet, implementer×2, reviewer×2 (default, sonnet) (token counts per call not reported to the orchestrator).
- Done: lightbulb button + fake terminal on the check-in map (D211); attempt 2 keeps the music group above the cover, hides the zoom stepper while covered, pads the terminal. PR https://github.com/mmlabs-online/simap/pull/481.
- In progress / next: Ming checks light/dark theme, 390 px, typing speed and the backtick key on his keyboard after merge.
- Gotchas: #480 merged before this finished, so the commits moved to their own branch from main. Arrow-key walking still acts on the hidden map (accepted, follow-up); backtick is a dead key on some layouts; the off state survives a room switch (nit).
