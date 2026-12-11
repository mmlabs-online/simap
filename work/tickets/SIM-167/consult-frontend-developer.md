# Consult — frontend-developer (SIM-167)

## Findings

Current wiring (read from the SIM-167 worktree):
- `listen.ts` stores a boolean under `simap.music-listening` ("1" = on, key removed = off). `listenView({on, unlocked})` gives off / needs-gesture / on.
- `createListenStore` in `useMusicListening.ts` holds a `boolean`. The hook reads it with `useSyncExternalStore(..., () => false)`, so the server snapshot is off.
- `player.setListening(on)` calls `apply()`, which calls `release()` when not listening. That stops everything: no fetch, no audio, URL revoked. `setGain` clamps to 0..1, applies a 0.01 dead band and a ~10 Hz throttle. Gain 0 deliberately keeps playing, so volume 0 must go through `setListening(false)`, never through `setGain(0)`.
- `pushGain` reads `latest.current` and `gainFor(...)`, which wraps `listenGain`. `listenGain` returns 1 for a lounge (`spatial` false), `NO_CHARACTER_GAIN` 0.3 with no character, 0 for unknown or no jukebox rect, otherwise the falloff. The effect that calls `pushGain` depends on `[player, hearLounge, jukebox, source, roomId]`. Volume is not in that list yet.
- `gain-route.ts` `setGain` writes `el.volume` when there is no Web Audio route and a GainNode otherwise (iOS needs the node). The slider needs no change there.
- `MuteButton` is used only in `CheckinPage.tsx` (~line 665), inside `topRight`. That slot is a `flex-col items-end` container at `top-3 right-5 z-10`. `NowPlaying` and `LoungeQueueButton` sit under it.
- Existing tests to replace or adapt: `MuteButton.test.tsx` and `useMusicListening.test.ts` (`toggleListening`, `createListenStore`, `onFirstGesture` with `data-music-toggle`).
- `src/lib/icons.ts` has only `volume_off` and `volume_up`. `volume_down` must be added, and the icon set may be a closed list with a test, so check.
- `copy/music.ts` `listen` has `button`, `clickToListen`, `titleOn`, `titleOff` and `unavailable`. The toggle titles become obsolete.

## Recommendations

1. **`listen.ts`: volume store (AC1, AC4).**
   - Add `MUSIC_VOLUME_KEY` (e.g. `simap.music-volume`) and pure functions:
     - `readVolume(getStorage)` accepts only a strict `/^\d{1,3}$/`, clamps to 0..100 and returns 0 on bad, missing or blocked values.
     - `writeVolume`.
     - `listenOn(volume) = volume > 0`.
     - `volumeGain(v) = v / 100`.
   - **Migration order:** the new key wins if present. Only when it is absent does an old "1" read as 50. Do not rely on removing the old key on write alone, because storage can be blocked.
   - The one-off migration should write the new key and remove the old one at store init, not inside the read function. This is the cleanest way to stop the old "1" resurrecting after the user drags to 0.
   - Always write "0" explicitly (never remove the key). Otherwise a 0 choice cannot be told apart from "never chosen".
   - Keep `readListening`/`writeListening` only for the migration, or fold them into the migrate helper. Do not leave dead exports.
2. **`falloff.ts`: combine helper (AC3).**
   - Add `finalGain(volume01, base)`, clamped. In `gainFor`, pass `volume`: `listenGain(...)` already returns 1 for a lounge, so multiplying gives the volume alone. Test both the lounge case and the jukebox case (e.g. volume 0.5 times falloff 0.5 is 0.25, no-character 0.3 times volume).
   - I would not add a separate lounge branch. Multiplying by 1 is exactly the spec'd behaviour.
   - Keep the scale linear at steps of 5 (default open question 2). Perceived loudness is non-linear, so a square curve is a cheap later tweak confined to `volumeGain`.
3. **`useMusicListening.ts`.**
   - `createListenStore` holds a number. Use `useSyncExternalStore(subscribe, get, () => 0)`, and `on = volume > 0`.
   - Add `volume` to the `latest` ref and to the `pushGain` effect deps, so a slider move re-pushes the gain through the existing throttled `setGain`.
   - Replace `toggleListening` with `setVolume(next)`. It does `store.set(next)` and then `player.setListening(next>0)`. When going from 0 to above 0 it calls `unlock()` and `onUnlocked()` synchronously. When already above 0 it only changes the gain, because calling `unlock` per tick is wasteful.
   - The `needs-gesture` special case in the old toggle goes away. Moving the slider while waiting simply unlocks.
   - Return `{view, status, volume, setVolume, toggleMute, onListenerTile}`.
   - `toggleMute` (open question 4) restores the last level above 0. Keep that in a ref or in the store, not in storage, falling back to 50.
4. **Gesture and touch pitfall (AC1/AC2).**
   - `onFirstGesture` skips targets inside `[data-music-toggle]` and listens only for `pointerdown` and `keydown`.
   - For a touch drag on a range input, Chrome grants user activation on `pointerup`, not `pointerdown`. The first `change` or `input` may therefore fire before activation, so `play()` rejects with `NotAllowedError`. The status goes to `needs-gesture`, and the skipped listener never unlocks.
   - Either stop skipping the slider and let the page-level listener also handle `pointerup` (simplest), or call `unlock()` again from the slider's `onPointerUp` and `onKeyUp`. Test this manually on touch.
   - Keep the `data-music-toggle` skip only if the slider unlocks itself on pointerup. Update the `onFirstGesture` tests either way.
5. **Slider component (replaces `MuteButton`, AC5).**
   - Use `<input type="range" min=0 max=100 step=5>`, `aria-label` "Music volume" and `aria-valuetext` of `${v}%` or "Off". A native range already gives arrows, Home/End and PageUp/PageDown. Do not add custom key handling.
   - The speaker icon beside it is `volume_off` at 0, `volume_down` at 1-50 and `volume_up` above 50. The icon is `aria-hidden` and stays a separate native button (mute toggle) with its own name, e.g. "Mute music" or "Unmute music" and `aria-pressed`. That button needs 44 px (`min-h-11 min-w-11`).
   - The range itself needs a 44 px tall hit area (`h-11`, with the track styled inside). Style it with Tailwind v4 arbitrary variants or a small global CSS rule, and keep the focus-visible outline.
   - The "Off" or percentage text and the "Click to listen" hint are shown in a visible label next to the slider, so the state is not conveyed by icon and thumb position alone. Keep the "unavailable" title.
   - Width is ~7rem plus the icon and about 8rem total, so it fits at 390 px. The `topRight` stack is `flex-col`, so check it does not overlap the map controls or `NowPlaying`. The existing `data-map-top-right` and zoom stepper layout tests stay valid.
6. **Copy** in `copy/music.ts`: `volumeLabel` "Music volume", `valueText(v)`, `off` "Off", `muteLabel`, `unmuteLabel`, and keep `clickToListen`. Remove `titleOn`, `titleOff` and `button`. Add `volume_down` to `src/lib/icons.ts`.
7. **Spec and decision.** Amend PRE-13 (lines ~1749-1756) and PRE-15 (the "one volume" wording, to mean no distance falloff). Add a decision row (the next free D after D174, check `work/decisions.md`). Also grep the spec for other "mute button" mentions (e.g. D173 text, PRE-11, any acceptance test lists) so nothing contradicts the amended text.
8. **Tests.**
   - `listen.test.ts`: parsing, clamping, blocked storage, migration, and a store that has both keys.
   - `falloff.test.ts`: the combine helper.
   - `useMusicListening.test.ts`: `setVolume` 0 to above 0 starts and unlocks, above 0 to 0 releases, and tick changes do not call `unlock`.
   - A gain test showing `gainFor` includes the volume.
   - A slider markup test via `renderToStaticMarkup` (label, `aria-valuetext`, icon name, `min-h-11`).
   - `player.test.ts` needs no change, because the player is unaware of volume. The ticket's "gain follows volume multiplied by falloff" is covered by the `gainFor` test.

## Risks

- **Throttle and dead band at drag.** At 10 Hz with a 0.01 dead band, a fast drag to 0 may leave the last `setGain` value pending, but `setListening(false)` releases the audio immediately, so there is no audible issue. A drag from 0 starts the player with the gain at its default of 1 until the first `pushGain` effect runs. `element()` applies the stored `gain`, so call `pushGain` before or together with `setListening(true)`, or the first audio may play at full volume (loud-blip risk). Since `latest.current` is updated during render, a safe order is: store set, render, effect `pushGain`, and player `setListening` in the same effect or after it. Verify by test or by manual inspection of the first frames.
- **Cross-tab or cross-version:** the old image reads only the old key, so after migration an old tab shows off. Acceptable (out of scope), but the old key must not be rewritten by the new code.
- **Hydration:** the server snapshot of 0 means the slider flashes 0 before reading storage, the same as today's off. Fine.
- **Rapid storage writes** per input tick are synchronous but cheap. Optionally write on commit (`onChange` is fine; do not debounce, because a reload must keep the last value).
- **iOS Safari:** `el.volume` is read-only, which is why the gain route exists. Manual check needed that the slider changes loudness there (the route is built only after the resume gesture).

## Open questions
- Is 50 the right migration level and 0 the right default (defaults stand unless Ming objects)?
- Should the speaker icon be a separate mute button (default per the ticket, a real second control and tab stop) or a purely decorative icon, with 0 as the only way to mute? The separate button adds a tab stop and may crowd the 390 px layout.
- Is volume text always visible next to the slider, or only on hover or focus? I recommend always visible, because of the "never by colour alone" rule and the need for a place for "Click to listen".
