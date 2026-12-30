# UI consult: SIM-306

**SIM-306 consult: size stays M (upper end).** Line refs are under `/home/user/simap/src/`; `Host` = `ui/xidach/XidachHost.tsx`. Nothing was run.

## Findings
1. Do not use `<dialog>` or `dialog.show()`:
   - `Host:73,86` find `closest("dialog")`, so `Host:88` would pull focus into the panel on every render.
   - `show()` itself moves focus.
   - `dialog[open]` would still match at `ui/xidach/useXidach.ts:49` and `ui/points/CookieCelebrationProvider.tsx:135`.
2. `ui/gaming/LotteryDialog.tsx` is shared by lottery, pet battle and tug. It should not get a panel mode.
3. `ended` and `loading` are not in the spec's list. Choosing the shell by sheet kind would pop a modal over the chat when a waiting round is cancelled.
4. `Host` renders in three page returns (`ui/checkin/CheckinPage.tsx:954,980,1272`), and only one has a map.
5. Non-modal is newly risky for an empty banker round: a nav link now leaves the page, and `round-flow.ts:430` cancels the round without warning.

## Recommendations
**Shape**
- New `XidachPanel` (`<section aria-labelledby>`), fed the same `{title, body, footer}`.
- Panel when `useIsDesktop()` is true, a map slot exists, and `intent.kind === "round"` (expose this from `useXidach`). Otherwise the dialog. SSR starts closed, so no hydration mismatch.
- Portal into a slot after `{body}` in `ui/checkin/CheckinView.tsx:105`. That is outside the map frame and next in tab order.
- Keep one `Host` and swap only the shell. Never render both (duplicate ids and live regions). Flow and lock state live in `useXidach`, so nothing is re-sent.
- Unmounting `LotteryDialog` is safe because its async `close` sees a disconnected node (`dialog-close.ts:6`). Never call `close()` on a still-connected dialog: it would run `x.close` and could cancel the round.

**Focus**
- Opened or changed by itself: do not touch focus. In panel mode skip `Host:71-90`, `data-xidach-first` and `autofocus`.
- Opened by the member (table button, chip, accepted open/bet, Go to your round): focus the panel heading or container, not Draw. This needs a by-hand flag from `useXidach`.
- If the focused control disappears (Stand, Cancel, play to result): focus the panel container, only if focus was inside before.
- On close: restore to `XIDACH_FOCUS` only if focus was inside.
- Narrowing the window: the dialog's `showModal` would focus Draw or X. Move focus to the body instead, so a chat Enter cannot draw or cancel. `LotteryDialog`'s focus restore on widening must not steal from chat.

**Keys**
- Escape on the section's `onKeyDown`: ignore repeats, `preventDefault` and `stopPropagation`, then `x.close()`. This also stops the walk skip (`ui/roomlayout/useWalks.ts:133`) and the menu listeners.
- Enter and Space stay native on the buttons; keep `dropHeldKey`.
- Arrows walk only when the map frame is the target (`useKeySteer.ts:52`), so no change is needed. Clicking the map moves focus there.

**Busy and other modals**
- In panel mode, a typing field must no longer count as busy (`useXidach.ts:46-52,298`).
- An open modal can keep returning `tell`, as today. Dialog mode is unchanged.
- Pet battle, tug, lottery, music and image dialogs sit above the panel and make it inert. Timers run on and the server may play the hand. State this as accepted.

**Announcements**
- In panel mode keep `said`, `news` and arrival in always-mounted regions outside the panel. Regions inserted with text are often not read.
- In dialog mode they stay inside (`XidachHost.test.tsx:17`).
- Arrival stays in one place: `useXidachChair.ts:68` already suppresses the map line while a sheet is open.

**Position**
- Absolute lower right of column 2, width `min(360px, 100% - gutter)`, bottom about 5-6rem. That clears the lightbulb (`RoomMap.tsx:1617`), zoom stepper (`:1599`) and HelpFab (`HelpFab.tsx:68`).
- Header and footer fixed, body scrolls, with a `max-height`.
- At 1366x768 I estimate under 350px remains below the table, volume and music controls (`RoomMap.tsx:1604`). Play and result will scroll, and may need to overlap those controls.
- `sm:grid-cols-3` (`PlayView.tsx:109`) follows the viewport, so force two columns in the panel.

**Fold**
- Store the folded round id in `useXidach` (memory only), so it survives view and width switches.
- Factor Draw/Stand out of `playView` for the folded line.
- A refusal or timeout must unfold or show in that line.
- Folded banker waiting with X or Escape still cancels, so keep the `closingCancels` text (`WaitingView.tsx:119`).

## Risks
- The panel can hide the own chair and nearby map (`followOwn`, `RoomMap.tsx:1267`).
- The lights-off cover is z-20 (`RoomMap.tsx:1597`). A panel above it shows cards over the fake terminal.
- A wide splitter at 1024px can make the map column narrower than the panel plus controls.
- A panel in the welcome or request-card views falls back to a dialog, which can take focus.

## Tests
- Vitest is node-only. Test pure helpers (shell choice, busy rule, focus decision, key handler, fold state) and static markup (section, no dialog, folded line).
- Browser checks: focus, typing in chat through deal, turn and result, Escape, 1024px resize mid-request (one request in the network log), and 1024x768, 1366x768, 1440px and 390px. Screen reader check is manual.
- `app/dev/xidach/sheets` is a candidate demo page for screenshots; I did not open it.

## Open questions
1. Should leaving the check-in page with an empty round still cancel it silently?
2. With lights off, should the panel hide? I suggest yes.
3. May the panel cover the table list and music controls on short screens?
4. Should a folded panel unfold at the result? By the spec's wording, no.
5. Welcome and request-card views: is the dialog fallback acceptable?
