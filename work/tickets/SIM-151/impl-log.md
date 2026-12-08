
## Attempt 1

### Files touched
- `src/ui/checkin/ActionMenu.tsx` (new) and `ActionMenu.test.tsx` (new): generic menu button (no existing arrow-key menu).
- `src/ui/checkin/EmotePalette.tsx`, `PresenceStatusPicker.tsx` (+ their tests): rewritten as dropdowns on `ActionMenu`, same props.
- `src/ui/checkin/CheckinPage.tsx`: `mapActions` is now a fragment (Back to my seat, status, emote); picker removed from `whosHere`, emote palette removed from `notice` (mover error kept).
- `src/ui/roomlayout/RoomMap.tsx`: action row is `flex flex-row flex-wrap items-center gap-2` (items wrap side by side at 390 px). `RoomMap.test.tsx`: regex follows the class.
- `src/ui/copy/emotes.ts`, `presence.ts`: `trigger`/`menuLabel` replace `legend`; removed unused status `hint`.

### Tests added
ActionMenu (attributes, 44 px class, disabled, nextIndex, keyAction); EmotePalette (items/onSend, trigger, busy, too_many_emotes); PresenceStatusPicker (trigger text/icon, items, Clear only when set, busy, error). Static markup tests only, so close-on-select and outside click are verified in the browser run below.

### Checks
`pnpm typecheck`, `check:layers`, `format:check`, `build` pass; `pnpm test`: Test Files 685 passed | 1 skipped; Tests 7033 passed | 7 skipped. `check-tokens` flagged an arbitrary px max-width and shadow-lg at first; fixed (`max-w-[90vw]`, `shadow-dialog`).

### Scratch browser (Playwright, repo Tailwind CSS, real components)
Escape returns focus to the status trigger; ArrowDown moves from Wave to Thumbs up; outside click closes the menu. At 390 px the emote menu box is x=137..271, inside the viewport.
Screenshots (deviceScaleFactor 2) in /tmp/claude-0/s/530852725506/scratchpad/sim151/:
desktop-closed.png, desktop-status-open.png, desktop-emote-open.png, mobile-closed.png, mobile-status-open.png, mobile-emote-open.png (mobile = 390 px; plan said m390-*).

### Out-of-plan files
None.

### Follow-ups
- Menu items have no "selected" text mark other than bold and `aria-current`; the trigger carries icon and label, so status is not colour-only.

### Scope self-check
Within the plan file list; no API or hook changes.
