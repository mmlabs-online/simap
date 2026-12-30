# UX consult: SIM-306

**Findings** (from code and screenshots; panel sizes are estimates, not rendered)
- `useXidach.isBusyHere()` counts a focused chat field, so the deal only shows the chip (breaks AC2).
- `XidachHost` focus effects pull focus into the sheet. Live regions sit inside the body, so folding would mute them.
- `PlayView` `sm:grid-cols-3` follows the viewport, giving three cramped columns in 360 px.
- Lower right also holds the lights button, the help button sits nearby, and music/queue/table stack above.

**Recommendations**
- **Frame:** `<section>`, not `<dialog>`, outside the map frame (keys, drag, wheel), still shown if the map is loading. Width `min(360px, area − 24px)`, above the lights button, and above zoom if the area is under about 540 px. Stay below the help menu (AC3).
- **Height:** `min(440px, space below the top-right stack)`. Header and footer are fixed, the middle scrolls, so Draw/Stand always show (about 240 px minimum).
- **Order:** header is phase, countdown, fold, X. Then:
  - Waiting: banker sees bets, bank, then Deal/Cancel and close note; player sees own bet, banker, others.
  - Playing: own cards and total; others in two columns, one line each; footer alert, reason, Draw/Stand. Drop the auto-draw caption if short.
  - Result: title, own hand, others; table timer, Join/Open, Close.
- **Folded:** "Players 2 of 6 · 45 s" (banker); "Waiting for the deal · 45 s"; "Your turn · 14 points · 32 s" + Draw/Stand; "Lan is drawing · 20 s"; result title. Keep failures and "Closing this cancels the round." visible. No Deal when folded. Fold is kept per round.
- **Noticing:** filled header for "Your turn", one motion-safe pulse; last 10 s in warning style with text "Hurry". Keep polite announcements, mounted outside the foldable body. No blinking, sound or focus move.
- **Focus:** by-itself changes never focus. Chip, table button or own bet submit focus the panel. If a focused control vanishes, focus the section, only if focus was inside. Typing must not block the panel; keep `dropHeldKey`; no shortcuts.
- **Keyboard:** DOM right after the map; region "Your xì dách round"; Tab: fold, X, content, actions. Escape equals X, inside only.
- **Close:** fold never cancels. X keeps today's rules, no confirm; its name becomes "Cancel round and close" when it would cancel.
- **Cover:** do not pan or zoom the map; folding reveals the table and people.
- **Copy:** "Your turn", "Hurry", "Fold the panel", "Unfold the panel", "Cancel round and close", "Your xì dách round", "Players {n} of {max}", "{name} is drawing", "Players are drawing".

**Risks**
- Width swap: unmounting the dialog may fire `onClose` and cancel the round. Keep one host and draft state, swap only the container, and test it (AC6).
- A panel using `dialog[open]` would make `isBusyHere` block other sheets.
- At 1024 px, or with a wide chat, the panel covers most of the map.
- Check the help button and top-right stack at 1366×768 and 1024 px.

**Open questions** (for Ming)
1. Result: how long? Default: fold to its line when the table is free (not while focus is inside); stays until X. Alternative: stays open until closed.
2. Turn cue near the chat too? Default: no, panel only.

Relevant files:
- /home/user/simap/src/ui/xidach/XidachHost.tsx
- /home/user/simap/src/ui/xidach/useXidach.ts
- /home/user/simap/src/ui/xidach/PlayView.tsx
- /home/user/simap/src/ui/roomlayout/RoomMap.tsx
- /home/user/simap/src/ui/HelpFab.tsx
