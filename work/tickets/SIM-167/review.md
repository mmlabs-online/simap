# Review — SIM-167

## Attempt 1 — 2026-12-09
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1839 files, no violations".
- `pnpm test` — exit 0; Test Files 731 passed | 1 skipped (732); Tests 7541 passed | 7 skipped (7548). Matches impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db` — not run: no SQL, server or API change in the diff (orchestrator instruction).

### Acceptance criteria
- [x] First visit is 0 and nothing is fetched or played; raising starts at that level; level survives reload — evidence:
  `listen.test.ts › loadVolume › empty storage reads 0 and writes nothing`; `useMusicListening.test.ts › createListenStore`
  (first visit 0, set survives a reload, set(0) stores "0"); `changeVolume › 0 to 30` order
  `store:30, gain:0.3, listen:true, unlock, unlocked`. `useMusicListening.ts` hook: `on = volume > 0` drives the existing
  `player?.setListening(on)` effect, so off means `release()` and no fetch (`player.ts:237-238`).
- [x] Moving to 0 stops and releases; raising again resumes — evidence: `changeVolume › 40 to 0` gives
  `store:0, gain:0, listen:false` (no unlock); `setListening(false)` → `apply()` → `release()` (`player.ts:297-301`,
  `237-238`) aborts the fetch, clears the element and revokes the URL. Gain 0 alone is not used as "off".
- [x] Heard level = slider × jukebox falloff, lounge = slider alone, unit-tested in `src/lib` — evidence:
  `falloff.test.ts › finalGain` (0.5×0.5, 0.5×0.3, lounge base 1, clamps, NaN); `listen.test.ts › volumeGain`;
  `useMusicListening.test.ts › gainFor with a volume` (lounge at 40 = 0.4, jukebox 7 tiles at 50 = 0.25). `pushGain`
  and `setVolume`'s `gainAt` both use `finalGain(volumeGain(v), baseGain())` through the throttled `setGain`.
- [x] Old mute key "1" starts at 50, not 0 — evidence: `listen.test.ts › loadVolume` (old "1" reads 50, writes "50",
  removes the old key, second read 50; new key wins even when bad; old key not "1" reads 0 with no write; blocked write
  still reads 50); `createListenStore › an old 1 migrates to 50 on the first get`.
- [x] Keyboard-operable, labelled, value text ("Off" at 0), icon shape, 44 px, no overlap — evidence:
  `VolumeControl.test.tsx` (native `type="range"` 0..100 step 5, `aria-label="Music volume"`, `aria-valuetext`
  "Off"/"50%" plus visible text, `volume_off`/`volume_down`/`volume_up`, native mute button "Mute music"/"Unmute music"
  without `aria-pressed`, `min-h-11 min-w-11`, `h-11`, no `role="slider"`); `listen.test.ts › volumeIcon`. Rendered in
  the same `topRight` slot (`CheckinPage.tsx:665-671`); width about 214 px fits at 390 px. Layout at 390 px and keyboard
  feel are local-run items not exercised here (no browser in review); the markup evidence is sufficient for PASS.
- [x] Spec PRE-13 and PRE-15 amended, decision row added, copy in `src/ui/copy/music.ts` — evidence:
  `docs/spec-v1.md:1750-1761` (PRE-13), `:1809` (PRE-15), `:2776-2778` (Music intro); `work/decisions.md` D175 row;
  `VolumeControl.tsx` has no string literals outside `musicCopy.listen`. Remaining "mute button" mentions in the spec
  are historical (D174 intro sentence, change-log row) or describe the former key.

### Focus points checked
- **Gain before listening (no full-volume blip):** `changeVolume` calls `player.setGain` before `setListening`
  (`useMusicListening.ts:83-85`), and the order is pinned by the `0 to 30` test. `player.setGain` stores `gain`
  synchronously before the throttle (`player.ts:319`) and `element()` applies it on creation (`player.ts:144`). On the
  reload path the gain effect is declared before the `setListening(on)` effect, so on the render that sets `player`
  the gain lands first; the `volume` dep was added to the gain effect. A re-raise after a mute reuses the existing
  element, but playback then waits for a new audio fetch, longer than the 100 ms throttle, so the pending gain lands
  before sound.
- **Volume 0 releases audio:** see criterion 2; both `changeVolume` and the `on` effect call `setListening(false)`.
- **Old-key migration:** see criterion 4; runs once in `loadVolume` via `createListenStore.get`'s `??=`.
- **Gesture unlock with pointerup:** `onFirstGesture` now registers `pointerup` + `keydown` in capture phase and
  removes both on the first event (test updated). The range input has no `data-music-toggle` (tested), so a
  pointerup on the slider unlocks; the icon button is skipped and unlocks in its own click handler via
  `changeVolume` (prev 0). Mouse keeps working because `mousedown` activation is still valid at `pointerup`. Real touch
  devices are on the plan's Ming-verification list.
- **Spec and D175 vs code:** range 0-100 step 5 (`VOLUME_STEP`), linear (`volumeGain`), default 0, 0 = off, mute
  restores last level above 0 with fallback 50 (`toggledVolume`, `lastOn` ref), old "on" → 50 (`RESUME_VOLUME`), heard
  level = volume × falloff / lounge volume alone (`finalGain`, `listenGain` returns 1 for a lounge), "Click to listen"
  under the slider and moving it counts (`changeVolume` unlocks on 0→>0 or while waiting). All match.

### Ming verification after merge (from plan.md, carry into the PR)
- Real touch devices (Android Chrome, iOS Safari): a first drag from 0 starts audio and "Click to listen" does not stick.
- iOS Safari: the slider changes loudness through the GainNode route.
- Perceived loudness of the linear scale is acceptable.

### Scope
All changed files are in the plan's file list; `RoomMap.tsx` and `player.ts` unchanged, as the plan says. No High path
touched. Out-of-plan files: none.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `listen.ts` imports only `@/lib/icons` (lib → lib); `VolumeControl.tsx` imports lib, `../Icon`,
copy and a type from `./player` (ui). R3: no env or config. R2/R6/R7: not applicable. R4: in plan. R5: new logic tested.
D36: copy in `copy/music.ts`. D98: icon shape plus text.

### Blockers from review agents
None.

### Nits (do not block)
- `src/ui/roomlayout/RoomMap.tsx:172` and `src/ui/roomlayout/RoomMapSection.tsx:42` doc comments still say "the mute
  button" for the top-right slot; a later touch could say "the volume control".
- `VolumeControl.tsx` mute button: `hover:text-text-primary` is a no-op (same as the base colour).
- `docs/spec-v1.md` §12 Change log has no D175 row (D172 has none either, so this follows current practice).
- The "last level above 0" for the mute toggle is memory-only; after a reload at 0 the icon restores 50 (documented in
  plan Assumptions).

### Follow-ups (out of scope)
- If the linear scale sounds uneven, switch `volumeGain` to a squared curve (plan, Ming verification).
