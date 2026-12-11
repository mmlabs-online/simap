# SIM-151: Check-in map action row: emote and status dropdowns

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
| Created | 2026-12-08 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/360 |

## Goal
Keep the room map's controls in one compact row: the emote palette and the presence status picker become dropdown buttons beside Capture and Back to my seat, instead of a separate "Send an emote" row and a picker in the Who's here panel.

## Scope reference
`docs/spec-v1.md` PRE-11 (emote palette, D157), PRE-10 (status picker, D156), PRE-09 / OQ-122 (Back to my seat beside Capture, D169). Ming 2026-12-08 (screenshot review of SIM-090): "send emoji thành 1 nút dropdown cùng hàng với 2 button Capture và Back to my seat. Các button set trạng thái cũng là 1 dropdown nằm kế bên Back to my seat." → D171.

## Scope
- Row order under the map: Capture · Back to my seat (when shown) · Status dropdown · Emote dropdown.
- Status dropdown: a button showing the current status (icon + label, or "Set status") that opens a menu with Busy, In a meeting, At lunch, Focus and Clear; shown only when the status picker is shown today (`showStatusPicker`). Removed from the Who's here panel.
- Emote dropdown: a button ("Emote" with an icon) that opens a menu of the five emotes; picking one sends it and closes the menu; shown only while steering (checked in to the shown room). The separate "Send an emote" row is removed.
- Same rules, API calls, error messages and rate limits as today.

## Out of scope
- Any change to what statuses or emotes exist, the API, or the map drawing; the wave animation (SIM-090.2).

## Acceptance criteria
- [ ] Under the room map, Capture, Back to my seat (when shown), the Status dropdown and the Emote dropdown sit in one row on desktop and wrap cleanly at 390 px; there is no separate "Send an emote" row and no status picker in the Who's here panel.
- [ ] The Status dropdown shows the current status (icon and text, not colour alone) or "Set status"; choosing an item sets it, "Clear" clears it; visibility follows `showStatusPicker` as today.
- [ ] The Emote dropdown appears only while checked in to the shown room; choosing an emote sends it and closes the menu; busy and error states (incl. 429 `too_many_emotes`) are shown as today.
- [ ] Both dropdowns follow the menu-button pattern: `aria-haspopup`, `aria-expanded`, arrow keys, Enter/Space, Escape closes and returns focus, click outside closes; 44 px targets.
- [ ] Copy in `src/ui/copy/`; tests updated for the moved controls.

## Technical notes
- Files: `src/ui/checkin/CheckinPage.tsx`, `EmotePalette.tsx`, `PresenceStatusPicker.tsx` (or new `*Menu.tsx`), `src/ui/roomlayout/RoomMapSection.tsx` (`mapActions` slot), copy files; reuse an existing menu pattern if there is one (e.g. `NavGroup`, `NotificationBellView`).
- A screenshot of the row (desktop and 390 px, menus closed and open) goes with the PR for Ming's review.

## Test plan
- Unit/static markup: menu attributes, items, visibility rules.
- Manual / scratch browser: open each menu, keyboard only, 390 px.

## Notes / answers from Ming
- 2026-12-08 Ming: requested in chat with a screenshot of SIM-090 (see Scope reference); "làm ngay và screenshot cho tôi review".

## Handoff

### 2026-12-08 — claude — DONE
- Agent calls: 5 (planner×1 sonnet 34k, implementer×2 58k+31k, reviewer×2 62k+39k).
- Done: ActionMenu + emote/status dropdowns in the map action row (D171); REWORK once (menus ran off-screen downward → open upward); PASS attempt 2; PR #360; screenshots sent to Ming in chat.
- Next: Ming reviews and merges PR #360; then SIM-090.2.
- Gotchas: status picker unreachable while the map loads/fails (follows D171); a11y name context for the status button (follow-up).
