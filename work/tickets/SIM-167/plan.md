Status: READY

# Plan — SIM-167: Listening: volume slider replaces the mute button (0 = off)

## Scope summary
- Change request (Ming, 2026-12-09, quoted in ticket.md › Scope reference): "thay đổi chỗ bật tắt âm thanh của user thành
  thanh thay đổi âm lượng, nếu âm lượng = 0 thì đồng nghĩa với tắt âm". This means the user's sound on/off control becomes a
  volume slider, and volume 0 means sound off.
- This amends `docs/spec-v1.md` PRE-13 *Listening* (lines 1749-1756). Today it reads: "Audio is **off by default**. A **mute
  button in the top-right corner of the map** … turns listening on or off with one click: a speaker icon with a text
  label or tooltip, `aria-pressed`, never by colour alone (D98), a 44 px touch target at 390 px, and it never covers
  the map's own controls. The choice is one global mute **remembered per browser** … when listening is on but the page
  has had no user gesture yet, the mute button reads "Click to listen" and the first click or key on the page starts
  audio. Off: nothing is fetched or played."
- It also amends PRE-15 *One source per room* (line 1803-1804). Today it reads: "the lounge plays room-wide at one volume
  for every listener, with no distance falloff."
- PRE-14 *Who hears* (line 1788-1793) is kept unchanged: falloff from 2 to 12 tiles, a fixed 30 % with no character.
  SIM-165 already built this as `listenGain` in `src/lib/music/falloff.ts:47-56`.
- D174 (`work/decisions.md:181`) said "a mute button in the top-right corner of the map". The new decision row D175
  supersedes that part. D174 itself is not edited, because the decisions log is append-only.
- No server, API or DB change (ticket › Technical notes).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | On first visit the slider is at 0 and nothing is fetched or played. Raising it starts the shown room's music at that level, and the level survives a reload in the same browser. | **Unit tests:** `listen.test.ts › loadVolume › empty storage reads 0 and writes nothing`; `useMusicListening.test.ts › createListenStore › first visit is 0 and writes nothing` and `› set writes the number, notifies and survives a reload`; `› changeVolume › 0 to 30 sets gain first, then listens and unlocks`. **Local run** (`pnpm dev`, check-in view, room with a playing jukebox): the slider starts at "Off" and the DevTools Network tab shows no audio fetch. Raising it plays the music. Reload and the slider still shows the same value. |
| 2 | Moving the slider to 0 stops and releases the audio, the same as today's "off". Raising it again resumes in sync. | **Unit test:** `useMusicListening.test.ts › changeVolume › 40 to 0 stores 0 and stops listening without unlocking`. The player's release on `setListening(false)` is already covered by the existing `player.test.ts` cases, which stay unchanged. **Local run:** drag to 0 and audio stops; raise it again and playback resumes at the room's current position. |
| 3 | The heard level is the slider value multiplied by the jukebox distance falloff; in a lounge it is the slider value alone. Both are unit-tested in `src/lib`. | `falloff.test.ts › finalGain` covers volume × falloff, the lounge case (base 1), clamping and NaN. `useMusicListening.test.ts › gainFor` gets volume cases. **Local run:** walking toward the jukebox at 50 % sounds about half as loud as at 100 %. In a lounge the level does not change with position. |
| 4 | A browser that had listening on under the old mute key starts at the default level, not at 0. | `listen.test.ts › loadVolume`: an old "1" with no new key reads 50, writes the new key "50" and removes the old one. When both keys are present the new key wins. An old key that is not "1" reads 0. If writing is blocked, the old "1" still reads 50. |
| 5 | The slider is keyboard-operable and labelled, with the value as text ("Off" at 0) and the state shown by icon shape, never by colour alone. It has a 44 px target at 390 px and never covers the map's own controls. | `VolumeControl.test.tsx` checks: a native `type="range"` with min 0, max 100 and step 5; `aria-label="Music volume"`; `aria-valuetext` "Off" at 0 and "50%" at 50, and the same visible text; icon shape `volume_off`, `volume_down` or `volume_up`; the mute button is named "Unmute music" at 0 and "Mute music" above 0; `min-h-11`, `min-w-11` and `h-11`; no custom key handler. `listen.test.ts › volumeIcon` checks the bands. **Local run:** at a 390 px viewport (DevTools), Tab reaches the mute button and then the slider. Arrows, Home/End and PageUp/PageDown move the slider. The control stays inside the top-right of the map and does not overlap the zoom stepper (bottom left), `NowPlaying` or the queue button. |
| 6 | Spec PRE-13 and PRE-15 are amended and a decision row is added. Copy is in `src/ui/copy/music.ts`. | Diff of `docs/spec-v1.md` (PRE-13, PRE-15, the Music OQ intro paragraph) and `work/decisions.md` (a new D175 row). `grep -n "mute button" docs/spec-v1.md` returns only historical mentions labelled as superseded by D175. The `VolumeControl.tsx` diff has no string literals outside `musicCopy`. |

## Ming verification after merge
- **Real touch device** (Android Chrome and iOS Safari): from 0, a first drag of the slider starts audio, and "Click to
  listen" does not stay stuck. Activation is granted on `pointerup` for touch, which is why the gesture listener moves
  to `pointerup` (see Approach step 3).
- **iOS Safari:** the slider changes loudness. `el.volume` is read-only there, so the gain goes through the existing
  GainNode route. That route is built only after the resume gesture.
- **Perceived loudness:** a linear scale (open question 2) feels acceptable. If it does not, a squared curve is a
  one-line change in `volumeGain`, done as a follow-up.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/music/listen.ts` | Replace `readListening`/`writeListening` with the volume API. **Constants:** `MUSIC_VOLUME_KEY = "simap.music-volume"`, `LEGACY_LISTEN_KEY = "simap.music-listening"` (rename of `MUSIC_LISTEN_KEY`), `VOLUME_STEP = 5`, `RESUME_VOLUME = 50`. **Functions:** `clampVolume`, `parseVolume`, `loadVolume` (read plus one-off migration), `writeVolume`, `volumeGain`, `volumeIcon`, `toggledVolume`. Keep `listenView` unchanged. | Stored volume, migration, icon bands (AC1, AC4, AC5) | No |
| `src/lib/music/listen.test.ts` | Rewrite for the new API. | R5 | No |
| `src/lib/music/falloff.ts` | Add `finalGain(volume01, base)`. | AC3 combine helper | No |
| `src/lib/music/falloff.test.ts` | Add the `finalGain` cases. | R5, AC3 | No |
| `src/ui/music/useMusicListening.ts` | **Store:** `createListenStore` holds a number. **Gesture listener:** `onFirstGesture` listens to `pointerup` and `keydown`. **Replace** `toggleListening` with an exported pure `changeVolume`. **Hook:** uses `volume`; `pushGain` multiplies in the volume; `volume` is added to the gain effect deps. It returns `{ view, status, volume, setVolume, toggleMute, onListenerTile }`. | Listening logic and gain (AC1-AC3) | No |
| `src/ui/music/useMusicListening.test.ts` | Adapt `createListenStore` and `onFirstGesture`. Replace the `toggleListening` tests with `changeVolume` tests. Add volume cases to `gainFor`. | R5 | No |
| `src/ui/music/VolumeControl.tsx` | **New.** The pill holds the mute icon button, the range input and the visible value, with the "Click to listen" hint under it. | Replaces the mute button (AC5) | No |
| `src/ui/music/VolumeControl.test.tsx` | **New.** Markup test via `renderToStaticMarkup`. | R5, AC5 | No |
| `src/ui/music/MuteButton.tsx` | **Delete.** | Replaced by `VolumeControl`; no dead code | No |
| `src/ui/music/MuteButton.test.tsx` | **Delete.** | Its component is gone | No |
| `src/ui/checkin/CheckinPage.tsx` | Line 95: the import becomes `VolumeControl`. Lines 665-669: render `<VolumeControl volume view status onVolume onToggleMute />` in the same `topRight` slot. | Wiring | No |
| `src/ui/copy/music.ts` | In `listen` (lines 13-21), remove `button`, `titleOn` and `titleOff`. Add `volumeLabel`, `valueText(v)`, `mute` and `unmute`. Keep `clickToListen`, `unavailable` and `nowPlaying`. | D36, AC6 | No |
| `src/lib/icons.ts` | Add `"volume_down"` before `"volume_off"` (line 60). The list is alphabetical, and `icons.test.ts:7` checks that. | Three icon shapes (AC5) | No |
| `docs/spec-v1.md` | Amend PRE-13 (lines 1750-1756), PRE-15 (lines 1803-1804) and the Music intro paragraph (lines 2766-2772). | AC6; the spec stays the source of truth | No |
| `work/decisions.md` | Append the D175 row after line 181. | AC6 | No |

`RoomMap.tsx` is not changed. The `data-map-top-right` slot (`RoomMap.tsx:698-704`, `absolute top-3 right-5 z-10 flex flex-col items-end gap-1`) already fits the control.

## Data model / migration
None. The only stored state is browser `localStorage`: the new key `simap.music-volume` holds "0" to "100". The old key `simap.music-listening` is read once, migrated and removed.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/music/listen.test.ts › clampVolume` rounds, clamps to 0..100, NaN and ±Infinity give 0 | Bounds |
| `› parseVolume` accepts "0", "5", "100" and "007" (gives 7); clamps "250" to 100; rejects null, "", "-5", "5.5", " 5", "1e2", "abc" and "1000" (more than 3 digits) | Bad values (ticket › Scope) |
| `› loadVolume` empty storage reads 0 and writes nothing | AC1 default 0 |
| `› loadVolume` new key "35" reads 35; a bad new key reads 0 even when the old key is "1" (the new key wins) | AC1, migration order |
| `› loadVolume` old "1" with no new key reads 50, sets the new key to "50" and removes the old key; a second load reads 50 from the new key | AC4 |
| `› loadVolume` an old key other than "1" (e.g. "0", "true") reads 0 and writes nothing | AC4 edge |
| `› loadVolume` `getStorage` or `getItem` throws: reads 0. `setItem` throws during migration: still reads 50 | Blocked storage |
| `› writeVolume` writes "0" explicitly (never removes the key); clamps 140 to "100"; a throwing storage is ignored | Ticket › Scope |
| `› volumeGain` 0 gives 0, 50 gives 0.5, 100 gives 1, and an out-of-range value is clamped | AC3, linear scale |
| `› volumeIcon` 0 gives `volume_off`, 5 and 45 give `volume_down`, 50 and 100 give `volume_up` | AC5 shape |
| `› toggledVolume` a volume above 0 gives 0; at 0 with last 35 gives 35; at 0 with last 0 or no last gives 50 | Open question 4 |
| `› listenView` the existing three cases stay | Hint |
| `src/lib/music/falloff.test.ts › finalGain` 0.5 × 0.5 gives 0.25; jukebox with no character 0.5 × 0.3 gives 0.15; lounge base 1 gives the volume (0.4); volume 0 gives 0; clamps a product above 1 and a negative input; NaN gives 0 | AC3 |
| `src/ui/music/useMusicListening.test.ts › gainFor` the existing cases stay; new volume cases go through `finalGain(volumeGain(v), gainFor(…))` as `pushGain` uses it: lounge at 40 gives 0.4, jukebox 7 tiles away at 50 gives 0.25 | AC3 wiring |
| `› createListenStore` first visit is 0 and writes nothing; set writes the number, notifies and survives a reload; set(0) stores "0"; old "1" migrates to 50 on first get | AC1, AC4 |
| `› changeVolume` 0 to 30: the call order is `store:30`, `gain:0.3×base`, `listen:true`, `unlock`, `unlocked`. The gain comes before `setListening`, so the first audio plays at the right level | AC1, loud-blip risk |
| `› changeVolume` 40 to 0: `store:0`, `gain:0`, `listen:false`, no unlock | AC2 |
| `› changeVolume` 40 to 60 while not waiting: `store:60` and `gain` only (no `setListening`, no unlock) | No per-tick unlock |
| `› changeVolume` 40 to 60 while waiting (needs gesture): also `unlock` and `unlocked`, with no `setListening` | "Changing the slider counts as the user gesture" |
| `› changeVolume` works with `player: null` | Before a player exists |
| `› onFirstGesture` registers `pointerup` and `keydown`; the first event fires once and removes both; an event inside `[data-music-toggle]` is skipped; the returned stop removes the listeners without firing | Gesture (adapted) |
| `src/ui/music/VolumeControl.test.tsx` native range with `type="range"`, `min="0"`, `max="100"`, `step="5"` and `aria-label="Music volume"` | AC5 |
| `› aria-valuetext` and visible text: "Off" at 0, "50%" at 50 | AC5 |
| `› icon shape` `>volume_off<` at 0, `>volume_down<` at 25, `>volume_up<` at 75 | AC5, D98 |
| `› mute button` native `<button type="button">` with `data-music-toggle`; named "Unmute music" at 0 and "Mute music" at 50; no `aria-pressed` | Open question 4 |
| `› the hint` "Click to listen" (with `role="status"`) shows only for view `needs-gesture`; the range input has no `data-music-toggle` | Hint; gesture skip bug |
| `› 44 px` the button has `min-h-11 min-w-11`, the range has `h-11` and the pill has `min-h-11`; no `onKeyDown` or `role="slider"` (native keys) | AC5 |
| `› unavailable` with volume above 0 and status `unavailable`, `title="Music unavailable"` is present | Kept behaviour |

## Approach
1. **`src/lib/music/listen.ts`** (pure, R1 lib layer).
   - **`clampVolume(n)`:** non-finite gives 0, otherwise `Math.round` clamped to 0..100.
   - **`parseVolume(raw)`:** `/^\d{1,3}$/` then `clampVolume(Number(raw))`, otherwise null.
   - **`loadVolume(getStorage: () => Pick<Storage,"getItem"|"setItem"|"removeItem">)`**, inside try/catch (an error gives 0):
     - If the new key is not null, return `parseVolume(raw) ?? 0`. The new key wins even when its value is bad.
     - Else, if the old key is `"1"`, try to `setItem(new, "50")` and then `removeItem(old)`. Use an inner try/catch so a blocked write still returns 50. Return `RESUME_VOLUME`.
     - Else return 0, with no write on first visit.
   - **`writeVolume(getStorage, v)`:** `setItem(MUSIC_VOLUME_KEY, String(clampVolume(v)))` in a try/catch. "0" is written explicitly.
   - **`volumeGain(v) = clampVolume(v) / 100`.** This is linear (open question 2).
   - **`volumeIcon(v)`:** returns `"volume_off"` at 0, `"volume_down"` below 50 and `"volume_up"` otherwise. Its type is `IconName` from `@/lib/icons` (lib to lib, R1 OK).
   - **`toggledVolume(volume, last)`:** returns 0 when `volume > 0`, else `last > 0 ? last : RESUME_VOLUME`.
   - **Doc comment:** update it to cite PRE-13 and D175.
2. **`src/lib/music/falloff.ts`.**
   - Add `finalGain(volume01: number, base: number): number`. It returns the product clamped to 0..1, and 0 when either input is NaN.
   - Update the `listenGain` doc comment: a lounge returns 1, so the final gain is the listener's own volume (PRE-15 as amended). `listenGain` keeps returning 1 for a lounge, so no separate lounge branch is needed.
3. **`src/ui/music/useMusicListening.ts`.**
   - **`createListenStore`:** holds a `number | null`. `get()` does `value ??= loadVolume(getStorage)`. `set(v)` does `value = clampVolume(v)`, then `writeVolume`, then notifies. A write on every `input` tick is fine: at most 21 distinct values, synchronous and cheap. The frontend consult says not to debounce, so that a reload keeps the last value.
   - **`onFirstGesture`:** listen to `pointerup` and `keydown` (capture) instead of `pointerdown`. Touch browsers grant user activation on `pointerup`, not `pointerdown`. For a mouse, activation from `mousedown` is still active at `pointerup`. Keep the `[data-music-toggle]` skip, which now applies only to the mute icon button. Its own click handler starts or stops audio. Update the doc comment.
   - **`changeVolume(i: { prev; next; waiting; store: Pick<…,"set">; player: Pick<MusicPlayer,"setGain"|"setListening"|"unlock"> | null; gainAt: (v: number) => number; onUnlocked })`:**
     - `v = clampVolume(next)`, then `store.set(v)`, then `player?.setGain(gainAt(v))`.
     - When `(v > 0) !== (prev > 0)`, call `player?.setListening(v > 0)`.
     - When `v > 0 && (prev === 0 || waiting)`, call `player?.unlock()` and then `onUnlocked()`.
     - `setGain` comes first because `player.setGain` stores `gain` immediately (`player.ts:319`, before the throttle) and `element()` applies it on creation (`player.ts:144`). This avoids a full-volume blip on the first frame.
     - Going to 0 also calls `setListening(false)`, which releases (`player.ts:297-301`, `apply` to `release`). Gain 0 alone keeps playing, by design.
   - **Hook:**
     - `volume = useSyncExternalStore(listenStore.subscribe, listenStore.get, () => 0)` and `on = volume > 0`.
     - Add `volume` to `latest.current`.
     - Extract `baseGain()` (the current `gainFor({...})` from `latest`). `pushGain` sends `finalGain(volumeGain(l.volume), baseGain())`.
     - Add `volume` to the deps of the gain effect (line 123-125).
     - The `player?.setListening(on)` effect (lines 150-152) stays, so a reload with a stored volume above 0 starts. It is declared after the gain effect, so the gain lands first.
     - `lastOn` is a `useRef(RESUME_VOLUME)`, updated in an effect whenever `volume > 0`.
     - `setVolume(next)` is `useCallback`. It calls `changeVolume({ prev: latest.current.volume, next, waiting, store: listenStore, player: latest.current.player, gainAt: (v) => finalGain(volumeGain(v), baseGain()), onUnlocked: () => setUnlocked(true) })`.
     - `toggleMute()` is `setVolume(toggledVolume(volume, lastOn.current))`. It runs in the button click, so `unlock` is allowed.
     - Return `{ view, status, volume, setVolume, toggleMute, onListenerTile }`. Update the hook's doc comment.
4. **`src/ui/music/VolumeControl.tsx`** (ui layer: imports only lib, `../Icon` and `../copy/music`, R1).
   - **Props:** `{ volume, view, status?, onVolume(v), onToggleMute }`.
   - **Outer wrapper:** `div.flex.flex-col.items-end.gap-1`.
   - **Pill:** `inline-flex min-h-11 items-center gap-1 rounded-md border border-border bg-surface pr-2 shadow-sm`, with `title={copy.unavailable}` only when `volume > 0 && status === "unavailable"`. The pill holds:
     - **Mute button:** `<button type="button" data-music-toggle aria-label={volume > 0 ? copy.mute : copy.unmute} title={same} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-text-primary hover:… focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-workspace-action">`. Its child is `<Icon name={volumeIcon(volume)} />`, which is decorative by default.
     - **Range input:** `<input type="range" min={0} max={100} step={VOLUME_STEP} value={volume} aria-label={copy.volumeLabel} aria-valuetext={copy.valueText(volume)} onChange={(e) => onVolume(Number(e.currentTarget.value))} className="h-11 w-28 cursor-pointer accent-workspace-action focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-workspace-action" />`. There is no `data-music-toggle` and no custom key handling: a native range gives arrows, Home/End and PageUp/PageDown.
     - **Visible value:** `<span aria-hidden className="w-10 text-right text-label font-semibold tabular-nums text-text-primary">{copy.valueText(volume)}</span>`. It is hidden from screen readers to avoid a double read, because `aria-valuetext` carries it.
   - **Hint:** under the pill, `{view === "needs-gesture" && <p role="status" className="max-w-56 text-label font-semibold text-text-primary">{copy.clickToListen}</p>}`.
   - **Width:** about 44 + 112 + 40 + padding, roughly 13rem. That fits at 390 px under `right-5`. No popover (open question 5).
   - **Doc comment:** cites PRE-13, D175 and D98.
5. **`CheckinPage.tsx`:** swap the import (line 95) and the element (lines 665-669). `NowPlaying` and `LoungeQueueButton` stay below it in the stack.
6. **Copy** (`src/ui/copy/music.ts` › `listen`):
   - `volumeLabel: "Music volume"`
   - `valueText: (v: number) => (v === 0 ? "Off" : \`${v}%\`)`
   - `mute: "Mute music"`
   - `unmute: "Unmute music"`
   - Remove `button`, `titleOn` and `titleOff`. They are used only by `MuteButton.tsx`, per a grep.
7. **Icons:** add `"volume_down"` to `src/lib/icons.ts`, keeping the alphabetical order.
8. **Spec** (`docs/spec-v1.md`):
   - **PRE-13 (lines 1750-1756).** Replace the bullet with the same structure, saying:
     - Audio is off by default.
     - A volume slider (range 0-100 % in steps of 5; Ming, 2026-12-08 position; slider Ming, 2026-12-09, D175) sits in the top-right corner of the map, drawn over the map frame on the check-in view and always shown there.
     - 0 means off.
     - The speaker icon beside it shows off or on by its shape. It is a button that mutes, or restores the last level above 0, with one click.
     - The slider is named "Music volume". Its value shows as a percentage or "Off" in visible text and to screen readers, never by colour alone (D98).
     - It has a 44 px touch target at 390 px and never covers the map's own controls.
     - There is one global volume, remembered per browser (local storage; not a server setting, not per org or room), default 0.
     - A browser that had listening on under the former mute button starts at 50 %.
     - The heard level is the volume times the source's level: PRE-14 falloff for a jukebox; a lounge has no falloff (PRE-15).
     - Autoplay: with the volume above 0 and no gesture yet, "Click to listen" shows under the slider. The first click or key on the page starts audio, and moving the slider counts.
     - Off (volume 0): nothing is fetched or played, and going to 0 stops and releases audio at once.
   - **PRE-15 (lines 1803-1804).** "the lounge plays room-wide with no distance falloff: every listener hears it at their own volume (PRE-13), the same anywhere in the room (D175)."
   - **Music intro paragraph (lines 2769-2771).** Append "D175 (Ming, 2026-12-09) replaces the mute button with a per-browser volume slider (0 = off)." The D174 mention there stays as history.
   - **PRE-14 "with listening on" (line 1788)** still holds (volume above 0), so it is unchanged.
9. **Decision** (`work/decisions.md`, append after line 181):
   - `| D175 | 2026-12-09 | Listening: a per-browser volume slider replaces the PRE-13 mute button in the map's top-right corner (supersedes that part of D174).`
   - `Range 0–100 in steps of 5, linear gain, 0 = off (nothing fetched or played), default 0; the speaker icon beside it mutes and restores the last level above 0 (fallback 50); a browser with the old "on" choice starts at 50.`
   - `Heard level = volume × jukebox falloff (PRE-14); in a lounge the volume alone (PRE-15 "one volume" = no falloff).`
   - `SIM-167 open questions 1–5 taken at their defaults (Ming ran /run without answering). | Ming's change request 2026-12-09: "thay đổi chỗ bật tắt âm thanh của user thành thanh thay đổi âm lượng, nếu âm lượng = 0 thì đồng nghĩa với tắt âm" (Ming) |`
   - Match the existing row format: `| ID | Date | Decision | Why |`.
10. **Checks:** run `pnpm format`, then `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test` and `pnpm build`.

**Rules:**
- R1 is met: lib stays pure, ui imports only lib, ui and copy, and nothing touches `src/server`.
- R3 is met: no env or config.
- R2, R6 and R7 do not apply: no schema, no org data, no route.
- R4 is met: only the files above.
- R5 is met: the tests above.
- D36 is met: all copy is in `copy/music.ts`.
- D98 is met: icon shape and text, never colour alone.

**Size:** about 350 changed lines including tests and spec, so this is one cycle.

## Specialist input used
- **frontend-developer, adopted:**
  - A strict `/^\d{1,3}$/` parse, and the new key wins over the old.
  - Always write "0" explicitly.
  - The migration writes the new key and removes the old one at store init (in `loadVolume`, which `createListenStore.get` calls once).
  - `finalGain` with no separate lounge branch.
  - A linear scale.
  - `setVolume` and `toggleMute` returned from the hook.
  - Unlock only on the 0 to above-0 transition, and not per tick.
  - Volume added to the `latest` ref and the gain effect deps.
  - A separate native mute button with its own name.
  - `h-11` on the range.
  - Write on every change, with no debounce.
  - The loud-blip risk, solved by calling `setGain` before `setListening` in `changeVolume`.
  - Copy keys.
  - `volume_down`.
  - The spec grep for other "mute button" mentions.
  - `player.test.ts` unchanged.
- **frontend-developer, adapted:**
  - Icon bands follow ux-architect (`volume_down` for 1-49, `volume_up` from 50), so the migrated 50 shows the familiar "on" icon.
  - Unlock also runs when moving the slider while `waiting`, to cover the case where the one-shot gesture listener was already consumed and `play()` was then rejected.
- **ux-architect, adopted:**
  - The pill layout and `w-28` range.
  - The hint as a separate `role="status"` line, capped at `max-w-56`.
  - `data-music-toggle` only on the icon button, not the slider (the most likely bug, per both consults).
  - `aria-label` "Mute music" or "Unmute music" without `aria-pressed`.
  - `accent-workspace-action`.
  - Visible value text.
  - No change to `globals.css` or `christmas.css`.
- **ux-architect, rejected:** "write storage on commit or throttled".
  - A reload must keep the last value, and at most 21 values make per-tick writes cheap (the frontend view).
  - The gesture fix uses `pointerup` in `onFirstGesture` rather than adding `click` as well. On a mouse, `pointerdown` *is* activation-triggering, but `pointerup` works for both mouse and touch, so one event type suffices.

## Assumptions
- Ming ran `/run` without answering the ticket's five open questions, so each default is recorded in D175 and taken here:
  1. The first-visit default is 0 (opt-in kept).
  2. The scale is 0-100 in steps of 5, linear.
  3. The old "on" key migrates to 50.
  4. The speaker icon is a button that toggles 0 and the last level above 0 (fallback 50).
  5. At 390 px the slider stays visible at about 7rem, with no popover.
- The last level above 0, used by the mute toggle, is kept in memory only. After a reload at 0 the icon restores 50.
- The visible value text is `aria-hidden` because `aria-valuetext` already announces it.
- Changing `onFirstGesture` from `pointerdown` to `pointerup` affects only the music unlock listener. It is used nowhere else, per a grep.
- An old-image tab still reads only the old key. After migration removes that key, such a tab shows off. Cross-tab sync is out of scope (ticket › Out of scope).
- **Hotspots:** none. The only other open tickets are SIM-145 to SIM-149 (points, PLANNING), and none of them edits these files. The dependency SIM-165 is in place: `gainFor` and `listenGain` already exist.

## Blocking questions
None.

## Split proposal
None.
