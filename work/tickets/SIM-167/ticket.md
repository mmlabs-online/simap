# SIM-167: Listening: volume slider replaces the mute button (0 = off)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-165 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-09 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/378 |

## Goal
Each listener chooses how loud the room's music is, not only on or off. A volume slider in the map's top-right corner replaces the mute button; volume 0 means listening is off.

## Scope reference
- `docs/spec-v1.md` PRE-13 *Listening* (lines 1749-1756): "A **mute button in the top-right corner of the map** … turns listening on or off with one click … remembered per browser … Off: nothing is fetched or played."
- PRE-14 distance falloff (SIM-165) and PRE-15 *One source per room* ("the lounge plays room-wide at one volume for every listener").
- D173 and D174.
- **Change request (Ming, 2026-12-09):** "thay đổi chỗ bật tắt âm thanh của user thành thanh thay đổi âm lượng, nếu âm lượng = 0 thì đồng nghĩa với tắt âm". English: replace the user's sound on/off control with a volume slider; volume 0 means sound off.
- This amends PRE-13. The ticket updates the spec text and adds a decision row (next free D number) in the same PR, so the spec stays the source of truth.

## Scope
- **Spec and decision.**
  - Amend PRE-13 *Listening*: a volume slider replaces the mute button. The volume is remembered per browser, 0 = off and default 0, and the same rules apply (44 px target, label, never by colour alone, does not cover map controls, 390 px).
  - Amend PRE-15 *One source per room*: each listener's own volume still applies in a lounge. The lounge's "one volume" means there is no distance falloff.
  - Add a decision row to `work/decisions.md`.
- **Stored volume** (`src/lib/music/listen.ts`):
  - The volume is a whole number 0–100, stored per browser.
  - Reading and writing are pure functions with tests. A bad, missing or blocked value reads as 0.
  - The old on/off key (`simap.music-listening` = "1") reads as on at the default level once; that level is open question 3.
- **Slider control** (replaces `src/ui/music/MuteButton.tsx`, in the same top-right slot of `RoomMap`):
  - A native range input with a visible speaker icon whose shape shows off or on.
  - It has an accessible name ("Music volume") and an `aria-valuetext` with the percentage, or "Off" at 0.
  - It is operable by keyboard: arrows, Home/End and Page Up/Down.
- **Listening logic** (`useMusicListening.ts`, `player.ts`):
  - Listening is on exactly when volume > 0. Going to 0 stops and releases the audio, as "off" does today: nothing is fetched or played. Going back above 0 starts it again and syncs as before.
  - Changing the slider counts as the user gesture that unlocks audio, so with volume > 0 the "Click to listen" hint still shows until any click or key.
- **Gain:**
  - The final gain is the user volume (0..1) multiplied by the distance falloff (jukebox, SIM-165).
  - In a lounge the final gain is the user volume alone.
  - It still goes through the existing throttled `setGain` path.
- **Copy:** in `src/ui/copy/music.ts`.

## Out of scope
- A server-side or per-org, per-room volume setting. The volume stays per browser, as the mute choice does today.
- Volume for anything except room music. Other sounds stay silent (PRE-11).
- Syncing the volume across open tabs. That follow-up already exists.

## Acceptance criteria
- [ ] On first visit the slider is at 0 and nothing is fetched or played. Raising it starts the shown room's music at that level, and the level survives a reload in the same browser.
- [ ] Moving the slider to 0 stops audio and releases it, the same as today's "off". Raising it again resumes in sync.
- [ ] The heard level is the slider value multiplied by the jukebox distance falloff; in a lounge it is the slider value alone. Both are unit-tested in `src/lib`.
- [ ] A browser that had listening on under the old mute key starts at the default level, not at 0.
- [ ] The slider is keyboard-operable and labelled, with the value as text ("Off" at 0) and the state shown by icon shape, never by colour alone. It has a 44 px target at 390 px and never covers the map's own controls.
- [ ] Spec PRE-13 and PRE-15 are amended and a decision row is added. Copy is in `src/ui/copy/music.ts`.

## Technical notes
- Files:
  - `src/lib/music/listen.ts` (+ test), `src/lib/music/falloff.ts` (combine helper, + test)
  - `src/ui/music/MuteButton.tsx` (replaced by a slider component), `useMusicListening.ts`, `player.ts`
  - `src/ui/roomlayout/RoomMap.tsx` (slot only, if needed), `src/ui/checkin/CheckinPage.tsx`
  - `src/ui/copy/music.ts`, `src/lib/icons.ts` (e.g. `volume_down`)
  - `docs/spec-v1.md`, `work/decisions.md`
- No server, API or DB change.
- Risks / open questions (each has a default):
  1. **Default on first visit:** 0, keeping opt-in (PRE-13).
  2. **Scale:** 0–100 in steps of 5, mapped linearly to gain. Alternative: a squared curve that sounds more even.
  3. **Migration from the old "on" key:** start at 50.
  4. **Speaker icon click:** the icon also toggles mute (0 ↔ last level above 0). This keeps the old one-click off.
  5. **Layout at 390 px:** the slider stays visible and is about 7rem wide; it does not collapse into a popover.

## Test plan
- Unit:
  - `listen.test.ts`: read/write volume, clamping, bad values, blocked storage, the old-key migration.
  - Combine helper with the falloff and lounge cases.
  - `useMusicListening.test.ts`: framework-free pieces, covering on exactly when volume > 0, going to 0 releases audio, and changing the slider unlocks.
  - `player.test.ts`: gain follows volume multiplied by falloff.
  - Slider markup test: label, `aria-valuetext`, icon shape, 44 px.
- Manual, in `pnpm dev`:
  - Move the slider and hear the change; drag it to 0 and audio stops.
  - Reload and the level is kept.
  - Keyboard only.
  - Check the layout at 390 px.
  - In a lounge, check the volume and that there is no falloff.

## Notes / answers from Ming
Ming, 2026-12-09: change request quoted under Scope reference.

## Handoff

### 2026-12-09 — claude — DONE
- Agent calls: 5. frontend-developer×1 (42k), ux-architect×1 (45k), planner×1 (78k), implementer×1 (63k), reviewer×1 (71k).
- Done: volume slider (VolumeControl) replaces MuteButton; per-browser volume with old-key migration; finalGain = volume × falloff; pointerup gesture; spec PRE-13/PRE-15 + D175. Review PASS on attempt 1; checks green (7541 tests). PR #378.
- In progress / next: Ming reviews and merges #378; manual touch, iOS Safari and 390 px checks.
- Gotchas: the ticket defaults were taken as assumptions (Ming ran /run without answering them).
