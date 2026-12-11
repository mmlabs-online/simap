# Consult — ux-architect (SIM-167)

**Findings**

- **Current control.**
  - `src/ui/music/MuteButton.tsx` is a `button` with `aria-pressed`, `data-music-toggle` and `min-h-11 min-w-11`. Its visible text is "Music", or "Click to listen" when the view is `needs-gesture`. Icons are `volume_off` and `volume_up`.
  - It is passed as `topRight` from `CheckinPage.tsx:665`, followed by `NowPlaying` and `LoungeQueueButton`.
  - `RoomMap.tsx:698-704` places the slot at `absolute top-3 right-5 z-10 flex flex-col items-end gap-1`. The zoom stepper sits at the bottom left, so there is no collision. `NowPlaying` is `max-w-56 truncate`.
- **Hint dependency.** "Click to listen" exists only as the button's text, so the slider component needs its own visible hint element. `PlayerStatus` also has a `needs-gesture` value, separate from the `unlocked` flag.
- **Gesture skip.** `onFirstGesture` (`useMusicListening.ts:41-55`) ignores events inside `[data-music-toggle]`. If the slider keeps that attribute, a tap or key at an unchanged value never unlocks audio and the hint sticks. The skip existed because the old toggle handled its own click. A slider has no such conflict.
- **Gesture timing.** `onFirstGesture` listens to `pointerdown` and `keydown`. A mouse `pointerdown` is not a user activation; `pointerup` or `click` is. On the first drag from 0, `play()` can be rejected and set `needs-gesture`, and nothing retries on `pointerup`.
- **Tokens.**
  - The current button uses `border-border`, `bg-surface`, `text-label`, `text-text-primary`, `shadow-sm` and `focus-visible:outline-workspace-action`.
  - `globals.css:258-263` sets `accent-color: var(--color-workspace-action)` for checkbox and radio only, not range. `tokens.test.ts:302` asserts that exact string.
  - `christmas.css` already handles `input[type="range"]` for the season cursor, so it needs no change.
- **Icons.** `src/lib/icons.ts:60-61` has `volume_off` and `volume_up` only, so `volume_down` must be added.
- **Spec.** PRE-13 lines 1750-1756 name the "mute button" and put "Click to listen" on the button. Both must be rewritten.

**Recommendations**

1. **Layout (AC: 44 px, 390 px, never covers map controls).**
   - Use one pill container, `min-h-11`, with `bg-surface border border-border rounded-md shadow-sm px-2 gap-2`.
   - It holds the speaker icon button (`min-h-11 min-w-11`) and `<input type="range" min=0 max=100 step=5>` at `w-28` (7rem).
   - Total width is about 11 rem, which fits at 390 px. Keep the `items-end` stack so `NowPlaying` and the queue button sit below it.
   - Style the range with `accent-workspace-action` and `h-11` for a 44 px touch target.
   - Do not use a popover.
2. **Icon shape (AC: not by colour alone).**
   - Use `volume_off` at 0, `volume_down` at 1-49 and `volume_up` at 50 or more, with the icon `aria-hidden`.
   - Show the percentage or "Off" as visible text beside the slider, or at least in `aria-valuetext`.
3. **Accessibility.**
   - Name the input with `aria-label` "Music volume".
   - Set `aria-valuetext` to "Off" at 0, otherwise "50%".
   - Use native `min`, `max` and `step`. Arrows and Home/End work natively. Verify that Page Up/Down moves one step.
   - Give the icon button its own `aria-label`, "Mute music" or "Unmute music". Do not use `aria-pressed` plus a changing label.
4. **Hint.**
   - Render "Click to listen" as a visible small `text-label` line under the slider row, in the same stack. Show it only when `view === "needs-gesture"` and volume is above 0. Give it `role="status"` and `max-w-56`.
   - Put `data-music-toggle` only on the icon button, not on the slider, so any slider touch or key counts as the gesture.
   - Add `pointerup` (and `click`) to `onFirstGesture`, or call `player.unlock()` from the slider's `onChange` and `onPointerUp`. This avoids the drag-start autoplay rejection.
5. **State and logic.**
   - Replace `on` in `listenStore` with a numeric `volume`, with `on = volume > 0`.
   - `setListening(on)` and `setGain(volume/100 * falloff)` both flow from it. Put the combine helper in `falloff.ts` and have `gainFor` use it. In a lounge, steer is true and falloff is skipped, so the gain is the volume alone.
   - Keep slider state local and live, and write storage on commit or throttled, not on every `input` event.
   - Keep the last level above 0 for the icon toggle, defaulting to 50 if there is none.
6. **Copy** goes in `src/ui/copy/music.ts`, replacing `titleOn` and `titleOff`: `label` "Music volume", `off` "Off", `valueText(n)`, `mute`, `unmute`, and the existing `clickToListen`.
7. **Tests.**
   - Replace `MuteButton.test.tsx` with a slider test covering the label, `aria-valuetext` at 0 and at 50, the icon at three levels, the hint only when waiting, and `min-h-11`.
   - Update the `onFirstGesture` and `toggleListening` tests in `useMusicListening.test.ts`.
8. **Spec.** Amend PRE-13 lines 1750-1756 and PRE-15, and add the D-row. Keep "off by default" and "Off: nothing is fetched or played".

**Risks**

- Keeping `data-music-toggle` on the whole control would leave "Click to listen" stuck after a tap on the slider. This is the most likely bug.
- Browser activation on drag start may leave audio blocked until `pointerup`. Check this in the manual test.
- Rapid `input` events can flood storage writes and gain pushes. Gain goes through the throttled `setGain`, but storage writes do not.
- The pill is wider than the old button. At 390 px with `right-5` the stack is about 11 rem and fits, but a long hint line could wrap, hence the `max-w-56` cap.
- The old `simap.music-listening` key must be read before it is dropped. After migration, write the new key so the old one is read only once.
- The squared curve in open question 2 would change the "slider × falloff" semantics in tests. Stay linear, as the ticket's default says.

**Open questions**

- Does the icon button keep its role as an extra control with its own tab stop, or is it decorative with the slider alone? The ticket's default (open question 4) makes it a toggle, so this report assumes a button.
- Should the numeric percentage be visible beside the slider, or only in `aria-valuetext`? I suggest a visible value, width permitting.
- If the old key is "1" and the new key is also set, which wins? Recommended: the new key.

Files: /home/user/wt-SIM-167/src/ui/music/MuteButton.tsx, /home/user/wt-SIM-167/src/ui/music/useMusicListening.ts, /home/user/wt-SIM-167/src/ui/roomlayout/RoomMap.tsx, /home/user/wt-SIM-167/src/ui/checkin/CheckinPage.tsx, /home/user/wt-SIM-167/src/ui/copy/music.ts, /home/user/wt-SIM-167/src/lib/icons.ts, /home/user/wt-SIM-167/src/app/globals.css, /home/user/wt-SIM-167/docs/spec-v1.md.
