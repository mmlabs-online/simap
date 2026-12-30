Status: READY

# Plan — SIM-307: Quick lines in the xì dách sheets (GAM-16)

Nothing was run for this plan. Pixel sizes are estimates from class names and tokens; measure them in the browser.

## Scope summary
`docs/spec-v1.md:4404-4411`, GAM-16 *Quick lines* (D273, OQ-399 to OQ-401 at their defaults):
- "The waiting, play and result sheets, as panel and as dialog, show one row of six buttons that post a fixed line to the chat of the round's room, as an ordinary message of the member (PRE-08: stored, shown as a bubble, can be unsent, same access, checks and rate limit) […] "Hên quá!", "Xui ghê!", "Rút nữa đi!", "Dằn thôi!", "Nhanh lên nào!", "Ván nữa không?"."
- "After a press the row waits 3 s before the next one (OQ-401). A refused or lost line says so beside the row and is not sent again by itself; it never delays or blocks **Draw** and **Stand**. A member who may not post in the room sees no row."

Also PRE-08 *Security check* (`:2112-2124`, D272): every text post needs its own Turnstile token when the check is on.

No server, API or migration change.

## Facts from the code
| Fact | Where |
|---|---|
| One token source per page; `take` hands out each token once, in the order of asking; 10 s wait, 120 s while a challenge is open | `src/lib/chat/post-token.ts:18-102` |
| The only widget is mounted by `ChatComposer`, when the mode is `compose` and there is a site key. Without it `take` returns null at once | `ChatComposer.tsx:409-420`, `ChatCheckSlot.tsx:22-34`, `post-token.ts:75` |
| The composer is not mounted while the shown chat loads or has failed, nor on the welcome card and request-seat views. It stays mounted, hidden, under the Online tab | `RoomChat.tsx:279-290`, `CheckinPage.tsx:950-990`, `CheckinSidePanel.tsx:55-63` |
| "May post" means "has a member row": org-wide. The site key is server configuration: global. Only `room_disabled` is per room | `server/chat/chat.ts:309-310`, `app/api/rooms/[id]/chat/route.ts:28-29` |
| `useChatPanel.post` adds the answer to the shown list and to the own bubble, whichever room was posted to | `useChatPanel.ts:130-142` |
| A text post has no request id | `chat-api.ts:134-148` |

So `mode` and `siteKey` of the shown room's chat are also right for the round's room.

## Decisions
1. **Token.** The quick line uses the composer's source (`composer.check.source`). No second widget, no change to `post-token.ts`.
   - No post without a token when there is a site key (the server would answer `chat_check_required`).
   - `warm` only while the row is shown and usable and the side panel is on the Chat tab. A press calls `setTab("chat")`, so the widget is never run from a hidden tab and the line is on screen.
   - The row is disabled while the composer is sending (text or image). A message or image that is typed but not sent is not touched: if the quick line takes the warmed token, the row warms again after its wait, or Send gets a new one itself (about 1 s).
   - **Challenge.** While a line waits and `composer.check.open`, the row's status says what to do:

     | Where | Text |
     |---|---|
     | Panel | "Answer the security check under the message field." |
     | Dialog | "Close this, then answer the security check under the message field." |
     | Dialog, closing would cancel the round (`x.closeCancels`) | "The chat asks for a security check. Closing now cancels the round: answer it after someone has bet." |

     The pending line is sent once when the check is answered, also if the sheet was closed. No answer in 120 s, or a failed widget: "The security check did not finish. Your line was not sent."
2. **Room.** Post to `sheet.round.roomId`. In `useChatPanel.post`, apply the answer (scroll pin, list, own bubble, refresh) only if the posted room is still the shown one, read from a ref after the answer. The row exists only while `composer.mode === "compose"`: no row for a D86 account (`readOnly`), while the chat loads or has failed, or on the two views without a chat (those get no `quick` prop).
3. **Lost answer** (`unavailable`, `internal`): "No answer. It may have arrived: check the chat before you press again." Never re-sent. Other codes use `chatErrorMessage(code)`.
4. **Waiting.** A press locks the whole row for 3 s, whatever the answer; one post at a time; on 429 until `max(press + 3 s, now + Retry-After)`. The state is a small controller held by `XidachHost`, which stays mounted across panel and dialog and across waiting, play and result. A new round clears the text, not the lock. Nothing in Draw, Stand, Deal or Close reads this state.
5. **Place.** The host appends the row to the end of `parts.body`, for `waiting`, `play` and `result` only. The footer (Draw, Stand, Deal, Close) is fixed and unchanged, so the row cannot push it out of view. Folded, `body` is null, so there is no row (the spec lists only phase, countdown, Draw and Stand).
   - One line of status above one line of buttons. The status line always takes its height (idle: "Say it in the room chat"), so the buttons do not jump.
   - Buttons: `tonal`, `px-3`, `shrink-0`, 44 px high, in `flex gap-2 overflow-x-auto` with 4 px padding for the focus ring. The block needs `shrink-0` (a scrolling child of a flex column can otherwise be squeezed to nothing) and `tight:order-2` (`PlayView.tsx:119` moves the other players down on very short screens).
   - Widths, about: buttons 81, 79, 102, 86, 122, 124 px, 634 px with gaps. Room: 326 px in the 360 px panel, 300 px in the narrowest one, 302 px in the dialog at 390 px. So about three are visible and the rest scroll sideways. Wrapping would give three rows, about 148 px.
   - Height about 72 px. At 1366 × 641 the panel is 245 px and its body already scrolls: the row is reached by scrolling down.
6. **Seen as sent.** The status says "Sent to the chat: {line}" until the row is ready again, also on a phone where the chat is covered. Errors stay until the next press or a new round.

**Keyboard and screen reader:** `role="group"` named "Quick lines to the room chat"; each line in `lang="vi"`; native buttons, Tab scrolls the focused one into view; `aria-disabled`, never `disabled`, so the focus stays; `dropHeldKey` (`PlayView.tsx:43`) stops key repeat; the status is `role="status"`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | One press posts exactly that line once to the round's room, also with another room shown; in the chat and as a bubble | `quick-lines.test.ts` › one post, the round's room. `quick-chat.test.ts` › Chat tab. Demo: two quick presses give one `quick` call with the room and line, and one chat line. Read the guard in `useChatPanel.post` |
| 2 | The row waits 3 s; the server limit still applies | `quick-lines.test.ts` › 3 s, 429 longer and shorter than 3 s. Demo across panel ↔ dialog and waiting → play |
| 3 | Refused or lost is said beside the row, not re-sent, never delays Draw or Stand | `quick-lines.test.ts` › refused, lost, no token. Demo `lost` and `slow`: one call; Draw works while it is pending |
| 4 | No row for a member who may not post | `quick-chat.test.ts` › `readOnly`, `hidden`, `needsCheckin` give null. `XidachHost.test.tsx` › no prop, no row |
| 5 | Fits at 390 px; Draw and Stand stay in view | Browser at 390 × 844 and 390 × 640, panel 1440 × 900 and 1366 × 641, seven players: page has no sideways scroll; `getBoundingClientRect` of Draw and Stand inside the viewport |
| 6 | With the check on, the same check as a typed message | `quick-lines.test.ts` › takes one token and sends it; null token posts nothing. Demo `challenge`: the three texts, then one post |

## Ming verification after merge
- Production, phone and laptop: press a line during a round; it appears once in the room chat and as a bubble for another member.
- The same while looking at another room.
- A real Turnstile run: a quick line right after typing a message without sending it, then Send.
- If Cloudflare ever shows a challenge on a phone: the row says where to answer it.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/xidach/quick-lines.ts` (new) | Pure controller: one post at a time, lock, 429, token, notice; type `QuickChat` (`post`, `takeToken` or null, `warm`, `challenge`, `busy`) | AC1, 2, 3, 6 | No |
| `src/ui/xidach/QuickLines.tsx` (new) | The status line and the row | AC5 | No |
| `src/ui/xidach/XidachHost.tsx` (:38-48, :274, :353, :383) | Prop `quick?: QuickChat \| null`, holds the controller, appends the row, warm effect | AC1, 2, 4 | No |
| `src/ui/checkin/quick-chat.ts` (new) | Builds `QuickChat` or null from the composer, `post`, tab and `setTab` | AC1, 4, 6 | No |
| `src/ui/checkin/useChatPanel.ts` (:130-161, :204) | Apply a post only to the room still shown; return `post` | AC1 | No |
| `src/ui/checkin/CheckinPage.tsx` (:725, :1282) | The main return passes `quick`; the two views without chat do not | AC1, 4 | No |
| `src/ui/copy/xidach.ts` | `xidachSheetCopy.quick`: the six lines (exactly the spec's), group name, caption, sent, lost, check texts | AC1, 3 | No |
| `src/app/dev/xidach/sheets/SheetsDemo.tsx` | Export a stub `QuickChat`: real `createPostTokenSource` with a made-up widget; `window.xidachQuick` = `lost`, `429`, `refused`, `slow`, `challenge`; `window.xidachAnswer()` answers the challenge; calls go to `window.xidachCalls` | Browser checks | No |
| `src/app/dev/xidach/map/XidachPanelDemo.tsx` (:63-92, :183) | Passes the stub; the demo chat shows the posted line | Browser checks | No |
| `src/ui/xidach/quick-lines.test.ts`, `QuickLines.test.tsx`, `src/ui/checkin/quick-chat.test.ts` (new), `XidachHost.test.tsx` | Tests | R5 | No |
| `work/tickets/SIM-307/screenshots/` | UI PR rule | CLAUDE.md | No |

`PlayView`, `WaitingView`, `RevealView`, `XidachPanel`, `useXidach` and `ChatComposer` are not changed.

## Data model / migration
None.

## API contract
None. `POST /api/rooms/[id]/chat` is used as it is.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `quick-lines.test.ts` › one post per press, round's room; second press ignored while in flight and for 3 s | AC1, 2 |
| `quick-lines.test.ts` › 429 waits for Retry-After, never under 3 s; a refusal also waits 3 s | AC2 |
| `quick-lines.test.ts` › refused and lost notices; no second call after any time | AC3 |
| `quick-lines.test.ts` › token taken once and sent; null token sends nothing; no check, no token | AC6 |
| `quick-lines.test.ts` › composer sending blocks a press; the latest `post` is used after the token wait | AC1, 6 |
| `quick-chat.test.ts` › null unless `compose`; `takeToken` null without a site key; warm only on the Chat tab; post switches to it | AC1, 4, 6 |
| `QuickLines.test.tsx` › six exact lines in order with `lang="vi"`, group name, status, `aria-disabled`, challenge text per place | AC3, 5 |
| `XidachHost.test.tsx` › row in waiting, play, result; none without `quick`, in open and bet, or with a null body (folded) | AC4, 5 |

Fake timers, static markup; no DOM library is in the project.

## Approach
1. Copy, then the controller and its tests.
2. `QuickLines`, then the host (`body && <>{parts.body}<QuickLines/></>`, so the row keeps its place across views and the focus stays).
3. `quick-chat.ts`, the guard in `useChatPanel.post`, `CheckinPage`.
4. Demo stub.
5. Browser checks on `/dev/xidach/map?panel=1&state=flow` and `/dev/xidach/sheets?state=waiting|play|win`: press, double press, held Enter, Tab through the six, focus after a press and at the deal, each `window.xidachQuick` mode, resize across 1024 px during a lock, fold.
6. Screenshots: panel waiting and play (1366 wide), dialog play and result at 390, the sideways scroll, "Sent" and the challenge text.

R1: all in `ui`. R7 unchanged. R4: nothing else.

**Size:** S, about 200 lines of product code plus tests and demo. **Risk tier:** Medium (default in `.github/risk-tiers.yml`; no High path). No plan gate from the path rule.

## Choices for Ming
| # | Question | Default | Alternative |
|---|---|---|---|
| 1 | Sometimes the chat asks you to prove you are a person. On a phone that box is hidden behind the game window. What happens? | The game window tells you to close it and answer in the chat; your line is then sent | The box appears inside the game window too (more work) |
| 2 | The six lines are too wide for one line. | One line that you swipe sideways; about three show at once | All six show on three lines, which takes more room from the cards |
| 3 | On a low laptop window there is no room for everything. | The lines sit under the cards; you scroll down to reach them | The lines stay always visible above Draw and Stand, leaving less room for the cards |

## Spec text to correct
- GAM-16 *Quick lines*: the row may scroll sideways; a folded panel has none; none while the chat is not on the page (loading, failed, welcome and request-seat views).
- Same place: a lost line "may have arrived"; a line waiting for a security check is sent once when the check is answered.
- Ticket *Technical notes* "with a request id per press": text posts have no request id and none is added.

## Specialist input used
None (no consult files; fast lane, size S).

## Assumptions
- A press may switch the side panel from Online to Chat. The spec does not say.
- A typed message sent within 1 s of a quick line can get the server's "too fast" refusal; the text stays in the field. This is the existing limit.
- Switching the shown room while a line waits for its token ends the wait (the widget is remounted): "not sent".
- Hotspots: `CheckinPage.tsx` and `XidachHost.tsx` are widely shared; check open tickets on the board before starting. SIM-305 and SIM-306 are already in the code read here.

## Blocking questions
None.

## Split proposal
None.

## Ming's answers (2026-12-30, "Duyệt theo đề xuất")
These replace what the plan says above where they differ.
1. Security check: the default (the sheet says where to answer; no second widget).
2. **All six lines are visible and wrap over as many rows as they need (about three); no sideways scroll.** Decision 5 changes: `flex flex-wrap gap-2`, no `overflow-x-auto`. The block is about 175 px high at the end of the scrolling body. The spec text "one row of six buttons" becomes a group of six buttons that wraps, and "The row may scroll sideways" is dropped from the corrections.
3. Low windows: the default (below the cards, reached by scrolling).
