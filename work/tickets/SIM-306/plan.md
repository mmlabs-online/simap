Status: READY

# Plan — SIM-306: Play xì dách in a panel that leaves the chat usable (GAM-16)

Nothing was run for this plan. Sizes are computed from the class names and tokens and must be measured in the browser (step 8).

## Scope summary
`docs/spec-v1.md:4362-4377`, GAM-16 *Chatting while playing* (D273, OQ-398 default):
- "On a wide screen (from the `lg` width, 1024 px …) the waiting, play and result sheets are a panel in the lower right corner of the map area, not a modal dialog: the chat, the map, the zoom and the page's other controls stay usable, and nothing is dimmed. The open sheet and the bet sheet stay modal".
- "When it opens or changes by itself (the deal, the banker's turn, the result) the focus stays where it is; Enter, Space and other keys typed in the chat never press **Draw** or **Stand**. What changed is announced politely. The panel comes next to the map in the tab order, and Escape closes it only while the focus is inside it."
- "The panel keeps clear of the chat, the zoom control and the page's fixed buttons, and is at most 360 px wide […] folded to one line with the phase, the countdown and, while the viewer acts, **Draw** and **Stand**; folding is remembered until the round ends. **X** closes it to the chip, with the same rules as today".
- "Making the window narrower or wider during a round moves the same round between panel and dialog: nothing sent is lost or sent twice."

Also used: GAM-15 (:4303, :4312-4314), LAY *Room view* lights-off button (:1251) and D211. Quick lines (:4378) are SIM-307.

## Where the spec, the directions or the consults do not fit
| # | Point | This plan |
|---|---|---|
| D1 | **Narrowing the window while typing.** Below 1024 px the sheet is modal (spec), and a modal always takes the focus from the page. "The swap never moves the focus" cannot hold literally in this direction | The focus goes to the dialog's text body, never to a button or X, so Enter and Space do nothing. The chat draft stays. Widening gives the focus back |
| D2 | **"Folded to one line".** Phase, countdown, Draw, Stand, Unfold and X do not fit in 334 px | One line of text; on the viewer's turn Draw and Stand are a second row under it |
| D3 | **`loading` and `ended`** are not named in the spec | They follow the round: panel if the member's round was in the panel. An ended or loading *bet form* stays in the dialog it was already in |
| D4 | **Lights off.** consult-ui suggests hiding, the spec does not mention the panel | Spec :1251: "the map is covered" and only the lightbulb or backtick "brings the map back". The panel is in the map area, so it is hidden with it. The chip is hidden too from `lg`, else a press would show nothing. The round and its timers go on |
| D5 | **Folded at the result.** consult-ui: stays folded; consult-ux: the result folds itself later | GAM-15 :4313: when the reveal starts "the round is then finished for every other rule". So the fold ends there and the result shows in full. No automatic folding (not in the spec) |
| D6 | **Portal slot.** consult-ui: a slot after `{body}` in `CheckinView` | Not enough: the buttons under the map wrap to two rows on narrow maps, and a panel measured from the column would then cover the zoom. The slot is in `RoomMap`'s map box; the `CheckinView` slot is only the fallback while the map loads or fails |
| D7 | **Missed by both consults:** `CookieCelebrationProvider.tsx:135` waits only for `dialog[open]` | With a panel it would open a modal over the game. It must wait for the panel too |

## Choices for Ming
| # | Question | Default | Alternative |
|---|---|---|---|
| 1 | After a round, how long does the result stay on screen? | Until you close it, as today | It shrinks to one line by itself when the table is free again |
| 2 | You folded the panel to chat and the round ends. What do you see? | The panel opens in full with the result; your typing is not interrupted | It stays folded and shows only "You won 10 cookies" |
| 3 | You opened a round, nobody has bet, and you go to another page of simap. Now that the menu is clickable, this happens more easily | The round is cancelled and your cookies come back, as today; the panel says so beforehand | The round stays open until its 60 s are over |
| 4 | On a low browser window there is not enough height for everything | The panel may cover the music buttons at the top right of the map; folding it uncovers them. Never the chat, the zoom, the light or the help button | On a low window the panel starts folded |

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | From 1024 px, with the play sheet open, a member can type and send a chat message, scroll the chat and click the map | Demo `?panel=1&state=flow`: send a line, scroll, click a tile, zoom. `XidachPanel.test.tsx` › a section, no `<dialog>` |
| 2 | Deal, banker's turn and result do not move the focus; chat keys never draw or stand | `panel-rules.test.ts` › focus, busy rule. Demo: type through deal, turn and result; `document.activeElement` stays the chat field, the text is complete, `window.xidachCalls` has no `draw` or `stand` |
| 3 | Covers neither chat, zoom nor fixed buttons; folded: phase, countdown, on the turn Draw and Stand | Demo: `getBoundingClientRect` of the panel against chat, zoom, lightbulb, help button and table button at the sizes of step 8. `XidachPanel.test.tsx` › folded. Limits: see *Layout* |
| 4 | Closing keeps today's rules and warns beforehand | `XidachPanel.test.tsx` › X's name; `WaitingView.test.tsx` › warning, also folded. Demo: X before a bet logs one `cancel`; X with a bet logs none and shows the chip |
| 5 | Below 1024 px and for the open and bet sheets nothing changes | `panel-rules.test.ts` › shell; existing sheet tests unchanged; `git diff` shows `LotteryDialog.tsx` untouched; 390 px before and after |
| 6 | Changing the width loses nothing and sends nothing twice | Demo with `slow=3000`: press Draw, resize 1100 → 900 → 1100 before the answer; one `draw` in `window.xidachCalls`, the card arrives. The same with a pending Cancel. With a local sign-in: one request in the network log |
| 7 | Keyboard and screen reader can reach the panel, act and leave | Demo: Tab from the map through zoom, map controls, panel, then the buttons below the map; Escape inside closes, Escape in the chat does not. `XidachPanel.test.tsx` › named region |

## Ming verification after merge
- Two browsers in one round on production, one chatting while playing.
- A screen reader: deal, turn and result are heard once while the focus is in the chat.
- A real 1366 × 768 laptop.

## Layout (the one proposal)
The panel is absolute in `RoomMap`'s map box (:1595, the `relative` wrapper round frame, zoom and lightbulb):
- `right-3 bottom-18` (12 / 72 px). Zoom ends 66 px and the lightbulb 60 px above the box's lower edge. The help button (44 px, `md:bottom-6 md:right-6`) and the pet battle chip lie below the box, over the row of buttons under the map.
- Width `min(360px, 100% - 24px)`.
- Height at most `max(196px, min(440px, 100% - 72px - top))`, `top` = 144 px (table button 44, volume 44, now playing 28, gaps, margin) and 192 px when the queue button shows: `[body:has([data-map-lounge-queue])_&]`, the idiom of `HelpFab.tsx:68`. No script measures anything.
- Header (44 px) and footer fixed, body scrolls. Header plus the largest usual footer is about 170 px, so Draw and Stand are visible even at 196 px.
- `z-10`: above the map, below the lights-off cover (20), snow (25), help menu and chat pickers (30), room switcher (40).

| Window (viewport) | Map box, about | Panel width | Panel height, no lounge / lounge |
|---|---|---|---|
| 1440 × 900 | 826 × 720 | 360 | 440 / 440 |
| 1366 × 768 | 752 × 588 | 360 | 372 / 324 |
| 1366 × 641 (that laptop with browser bars) | 752 × 461 | 360 | 245 / 197, body scrolls |
| 1024 × 768 | 570 × 588 | 360 | 372 / 324 |
| 1024 × 768, menu expanded | 426 × 588 | 360 | same |
| 1024 × 768, chat dragged to its maximum | 358 × 588 | 334 | same |

When the buttons under the map wrap to a second row, subtract 52 px of height.

**Where "keeps clear" cannot be met:**
- Below about 592 px of window height (640 with the lounge queue; 52 more with two rows under the map) the 196 px minimum covers the lowest of the music controls. Folding uncovers them. Chat, zoom, lightbulb and help button stay clear at every size.
- If the member opens the **Xì dách table** list, the list (up to 60 % of the window) and the volume control it pushes down run behind the panel. The list's own button stays free to close it.
- The panel hides that corner of the map, possibly the own character. At 1024 px with a wide chat it covers the whole width of the map's lower part. Folding uncovers it; the map is not moved.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/xidach/panel-rules.ts` (new) | Pure: shell choice, focus decision, busy rule, Escape handler | AC2, 5, 6 | No |
| `src/ui/xidach/XidachPanel.tsx` (new) | The `<section>`: header (phase, countdown, fold, X), scrolling body, footer; portal into the slot | AC1, 3, 7 | No |
| `src/ui/xidach/XidachHost.tsx` (:35-90, :227-283) | One host; panel or dialog round the same `view()`; focus by the rules; live regions outside the panel; chip hidden with the lights off from `lg` | AC1, 2, 6, D4 | No |
| `src/ui/xidach/useXidach.ts` (:45-52, :62-79, :291-307, :368-374, :395) | Option `panel`; busy rule; `asPanel`, `folded`, `setFolded`, `byHand` | AC2, 3, 6 | No |
| `src/ui/xidach/PlayView.tsx` (:57-200) | Option `panel: "open" \| "folded"`: phase row moves to the header, two columns, folded footer | AC3 | No |
| `src/ui/xidach/WaitingView.tsx` (:13-123) | Option `folded`: alert and closing line only; the "leaving the page" text | AC3, 4 | No |
| `src/ui/xidach/sheet-parts.tsx` (:78) | `endedView`: no own `role="status"` in the panel, as the host says it | AC2 | No |
| `src/ui/copy/xidach.ts` | "Your xì dách round", "Your turn", "Fold the panel", "Unfold the panel", "Cancel round and close", "Closing this or leaving the page cancels the round." | AC3, 4 | No |
| `src/ui/roomlayout/RoomMap.tsx` (:306, :1595-1618) | Prop `panelSlot` after `bottomRight`, in a `<div hidden={!!cover}>` | AC3, 7, D4 | No |
| `src/ui/roomlayout/RoomMapSection.tsx` (:45, :119-140) | Passes `panelSlot` on | AC3 | No |
| `src/ui/checkin/CheckinView.tsx` (:40-51, :105) | Optional `panelSlot` after `{body}` (fallback) | No modal while the map loads | No |
| `src/ui/checkin/CheckinPage.tsx` (:681-717, :1009, :1096) | `useIsDesktop`, the two slot refs, `panelIn` to the host, `panel` to the hook | AC1, 5 | No |
| `src/ui/points/CookieCelebrationProvider.tsx` (:135) | Selector `dialog[open], [data-xidach-panel]` | D7 | No |
| `src/app/dev/xidach/map/XidachPanelDemo.tsx` (new), `page.tsx` | `?panel=1&state=…&slow=ms&music=1` | Checks, screenshots | No |
| `src/app/dev/xidach/sheets/SheetsDemo.tsx` | Export `demoApi`; optional delay before a write is answered | Demo | No |
| `docs/spec-v1.md` (:4362-4377, change log) | D1 to D5 and the low-window limit in a few words | Spec is the source of truth | No |
| `work/tickets/SIM-306/screenshots/*` (new) | Step 8 | UI PR rule | No |

Not changed: `LotteryDialog.tsx`, `round-flow.ts`, `round-play.ts`, `RevealView.tsx`, everything under `src/server/`, `src/app/api/` and `src/lib/xidach/`. No new dependency, no new icon (`expand_more`, turned for Unfold).

**Predicted risk tier: medium** (no High path; `src/**` is not in `low`).

## Data model / migration
None.

## API contract
None.

## Tests to write
Vitest runs in node, without a DOM: rules are pure functions, markup is static.

| Test (file › name) | Covers |
|---|---|
| `src/ui/xidach/panel-rules.test.ts` (new) › shell: round intent on a wide screen with a slot is a panel for waiting, play, result, loading and ended; open, bet, and a loading or ended bet form are dialogs; narrow, unknown width or no slot is a dialog | AC1, 5, D3 |
| same › focus: opened or changed by itself with the focus outside → nothing; by the member → the section; focused control gone → the section; closed with the focus inside → `XIDACH_FOCUS`, outside → nothing; panel to dialog → the body, never a control; dialog to panel → the section, or nothing if the dialog had taken the focus from outside | AC2, 6, 7, D1 |
| same › busy: a focused field blocks the dialog and not the panel; an open modal blocks both | AC2, 5 |
| same › Escape: closes once, not on a repeat, stops the event; other keys pass | AC7 |
| `src/ui/xidach/XidachPanel.test.tsx` (new) › named `<section tabindex="-1">`, no `<dialog>`, no `autofocus`; fold button with `aria-expanded`; X is "Cancel round and close" only when it cancels | AC1, 4, 7 |
| same › folded: phase, countdown and points; Draw and Stand only on the turn; a failure and the closing line stay; loading and ended ignore the fold | AC3, 4 |
| `XidachHost.test.tsx` › the arrival is inside the dialog in dialog mode (existing) and in the outer region in panel mode, once each; panel mode without a slot renders no dialog; `ended` in the panel is said once | AC2, 6 |
| `PlayView.test.tsx`, `WaitingView.test.tsx` › without the new option the markup is as before; with it as above; one `role="timer"` in panel plus view | AC3, 4, 5 |
| `RoomMap.test.tsx`, `RoomMapSection.test.tsx` › the slot comes after the lightbulb; hidden while the cover shows; absent without the prop | AC3, 7, D4 |
| `CheckinView.test.tsx` › the slot comes after the map and before the chat section | AC7 |
| `map/page.test.tsx` › `panel=1` never loads in production | Demo |

`copy/no-literals.test.ts` and `screen-tokens.test.ts` must stay green.

## Approach
1. **Shell choice.** `CheckinPage` keeps two slots as state (`ref={setMapSlot}`, `ref={setColumnSlot}`). `panelIn = desktop === true ? (mapSlot ?? columnSlot) : null`; only the main return has slots, so the welcome and request-card views keep the dialog (they have no chat). `useXidach` gets `panel: panelIn !== null` and returns `asPanel`: `panel`, and the intent is a round or the sheet is waiting, play or result. The host renders exactly one shell.
2. **State stays put.** Requests, locks and drafts live in `useXidach` and the host, which do not unmount at a resize. `LotteryDialog` only unmounts. Its late `close` event finds a disconnected node (`dialog-close.ts:6`), so `x.close` does not run. Never call `close()` on it.
3. **Focus, one mechanism in the host.**
   - A ref `inside`: set by the section's `onFocus`; on `onBlur` it becomes `section.contains(document.activeElement)`. React sends no blur for a control it removes, so `inside` stays true exactly when a focused control disappears.
   - After each render: if `inside` and the focus fell to `body`, focus the section (or `XIDACH_FOCUS` if the panel closed).
   - `byHand`, a counter raised in `show()` (chip, table button, "Go to your round", last result), focuses the section, never a button.
   - An accepted open or bet: its modal held the focus, so the "dialog to panel" rule gives it to the section.
   - The existing effects (:71-89) run only in dialog mode. After a swap from the panel the body gets `autofocus` and the focus instead of `[data-xidach-first]`. The host's effect runs after `LotteryDialog`'s in the same task, so no key reaches X or a button in between.
   - Clear `said` and `news` at a swap, so old lines are not read again.
4. **Busy rule.** `isBusyHere` ignores a focused field when `panel` is on. An open modal still gives the chip with its `missed` line. The 500 ms guard of `round-play.ts:14` also covers a map click that lands on a new Draw button.
5. **Announcements.** `said`, `news`, arrival and the ended line go to regions in the host that are always mounted, outside the portal and the fold; in dialog mode they stay inside the dialog. The map's own line is for spectators only (`XidachBoard.tsx:135`), so nothing is said twice.
6. **Panel content.** Header: phase, or "Your turn" on a tinted background; countdown (`role="timer"`); fold; X. Folded adds the points ("Your turn · 14 points"). Folded id is kept in `useXidach`, in memory, and counts only for the waiting and play sheet of that round. Others in two columns, not `sm:grid-cols-3`. Keep `dropHeldKey`. Draw and Stand may wrap below about 230 px of panel width.
7. **Lights off.** `hidden` takes the panel out of view, tab order and screen reader; the outer regions still speak. Chip: `lg:[body:has([data-map-top-right][data-covered])_&]:hidden`. Do not unmount the slot, or the panel would jump to the fallback slot above the terminal.
8. **Demo and browser checks.** The demo renders `AppShellView` (rail, header, help button), `CheckinView`, the real `RoomMapSection` with `CHECKIN_MAP`, `XidachTableList` and the volume control, a plain chat list with a field that sends on Enter, and `XidachHost` over `demoApi`. Check with Playwright:
   - Type in the chat through deal, turn and result (`state=flow`, and `banker-turn` for the banker), with Enter and Space among the keys.
   - Resize during a slow Draw and a slow Cancel; then with the focus in the chat, press Enter right after narrowing: nothing is sent.
   - Rectangles at 1440 × 900, 1366 × 768, 1366 × 641, 1024 × 768 (also menu expanded, chat at its maximum, `music=1`); 390 × 844 unchanged.
   - Fold, close and return by the chip; lights off and on during a turn; help menu open over the panel; room map loading.
   - **Screenshots:** waiting (banker, no bet), play on the turn, folded on the turn, result with seven people, at 1440; play at 1024 × 768 and 1366 × 768; lights off; the 390 px dialog; a GIF of typing through the deal.

Rules: R1 (`ui` imports only `lib`; `CheckinPage` wires), R3, R6 and R7 untouched, R4, R5; copy in `src/ui/copy/`.

## Specialist input used
- **consult-ui adopted:** own `<section>`, one host, unmount without `close()`, portal, focus by who acted, Escape handling, regions outside, fold by round id, two columns. **Rejected:** slot only in `CheckinView` (D6); fold kept at the result (D5).
- **consult-ux adopted:** header order, folded content, X's name, the panel above lightbulb and zoom, fold never cancels, no confirm. **Rejected:** result folds itself (D5, choice 1); pulse, "Hurry" and last-seconds style (not in the spec; "10 seconds left." is already said).
- **Checked in the code:** `isBusyHere` counts fields (`useXidach.ts:46-52`); `LotteryDialog` is shared by lottery, pet battle and tug; `dispose()` cancels an empty round (`round-flow.ts:425-430`); only one of three returns has a map (`CheckinPage.tsx:955, 980, 1272`). All correct.

## Assumptions
- Modals of other features (seat details, pet battle, tug-of-war, lottery, music, an image) still open over the panel and block it; the round's time runs on, as today.
- With the lights off a member can miss their turn; the server then plays the hand (GAM-15).
- A cookie celebration that waited for the panel shows at the next focus change or page change after it closes, not at once.
- Going to another room keeps the panel, as the sheet of an own round stays today.
- Hotspots: SIM-307 (BACKLOG) edits the same sheet views and starts after this ticket. SIM-305 (PR #630) changes chat posting and may touch `CheckinPage.tsx`; not checked, expect a rebase there and in the spec change log.

## Blocking questions
None. The four choices have defaults; 1, 2 and 4 can change later in a few lines.

## Split proposal
None. Estimate: about 350 to 400 product lines in 13 files, plus about 150 for the demo and 300 for tests. This is the upper end of M. If product code passes 450 lines, stop and split: **SIM-306** without folding, **SIM-306.1** folding (AC3, second half). Do not release the first part alone, because on low windows folding is what uncovers the map.
