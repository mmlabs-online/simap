# SIM-309.1 implementation log

## Attempt 1 — 2026-12-30

Pause rule: settled (B, D275). The `mute_vote_recent` text is unchanged and nothing else mentions the pause.

### Files touched
| File | Required because |
|---|---|
| `src/lib/chat/mute-view.ts` (new) | Deadlines, answer ordering, button state, news, shown time |
| `src/lib/chat/composer.ts` | Mode `muted` (AC 4) |
| `src/ui/checkin/useSecondsLeft.ts` (new) | `useRetryLeft` moved out of `ChatComposer.tsx`, shared by card, note and 429 lock |
| `src/ui/checkin/useChatMute.ts` (new) | Dialog, agree, expiry timer, announcements |
| `src/ui/checkin/MuteVoteButton.tsx`, `MuteVoteDialog.tsx`, `MuteVoteCards.tsx` (new) | AC 1 to 3 |
| `src/ui/checkin/RoomChat.tsx` | Button, cards, dialog |
| `src/ui/checkin/ChatComposer.tsx`, `useChatComposer.ts` | Muted composer; no token and no post while muted |
| `src/ui/checkin/useRoomChat.ts`, `useChatPanel.ts` | Mute state from the list answers; wiring |
| `src/ui/checkin/useChatScroll.ts` | Re-pin when cards, lines or the muted note change the list height |
| `src/ui/checkin/chat-api.ts` | `startMuteVote`, `agreeMuteVote` |
| `src/ui/copy/chat.ts` | Strings (D36) |
| `src/app/dev/chat-mute/*` (new) | Demo and its dev-only test |
| `src/app/dev/xidach/map/XidachPanelDemo.tsx` | `chat=mute` beside the game panel |
| `work/tickets/SIM-309.1/screenshots/*` | UI PR |

### Tests added / changed
- `mute-view.test.ts` (new): deadlines, no later deadline, answer ordering, expiry, button state, news, `untilTime`
- `composer.test.ts` › muted precedence
- `ChatComposer.test.tsx` › ChatComposer muted
- `useChatComposer.test.tsx` (new) › no token and no post while muted
- `MuteVoteCards.test.tsx` (new)
- `RoomChat.test.tsx` › RoomChat mute button
- `chat-api.test.ts` › chat-api mute votes
- `quick-chat.test.ts` › no quick-line row while muted (SIM-307)
- `dev/chat-mute/page.test.tsx` (new)

### Checks (actual output summary)
- typecheck + check:layers: exit 0; `check-layers: 3095 files, no violations`
- format:check: exit 0; all matched files use the correct format
- test: exit 0; 1218 files passed, 1 skipped; 13604 tests passed, 7 skipped
- build: exit 0; compiled successfully
- test:db: not run (no server, schema or API change)
- Earlier run, fixed or not repeated: `check-tokens` failed on two hex colours in the demo and one new `RoomChat` test
  matched the button label instead of the muted line (both fixed). `src/server/identity/verify.test.ts` › "no org" failed
  once with `exp` off by one second (timing, file not touched); it passed in the later runs.

### Demo drive (Playwright, Chromium, `/dev/chat-mute`, fake clock)
- Keyboard: Tab to the button, Enter opens with focus on Cancel and no request; Escape returns focus; Start vote shows
  "Starting" with Cancel off; focus returns to the now unavailable button; the vote is announced.
- Agree: focus stays, "You agreed", a second Enter sends nothing.
- Expiry and third agreement: card leaves, focus goes to the message list, "ended" / "muted" announced, list at bottom.
- Mute while typing with an image: focus, caret, draft and image kept; field read-only; Enter, typing, paste and drop send
  nothing; at the end the field opens without a reload, focus unmoved, Send works. Also checked over a full 15 minutes.
- Refusals in dialog and card: text shown, Start vote off where final, focus on Cancel, then back on the button.
- Screenshots re-taken with the Next.js dev badge hidden; no sideways scroll at 320 px.

### Choices where the plan was silent or differed
- Announcement texts that the plan did not quote are in `chatCopy.mute.news*`.
- `useChatScroll`'s `layoutKey` also covers the own mute (the muted note shrinks the list), not only cards and lines.
- After a refused start the dialog puts focus back on Cancel.
- Card box: `max-h-60`, `sm:max-h-44`.
- SIM-307 quick lines: `quickChat` already returns null outside `compose`, so only a test was needed.
- Demo extras: `count=2`, `demoMuteMe(seconds)`, `demoCalls`, the sprite atlas for avatars.

### Out-of-plan files
`src/ui/checkin/quick-chat.test.ts` — the task asks for a test that quick lines are unavailable while muted.

### Follow-ups (noticed, not done)
- When a mute lands while a quick-line button has focus in the game panel, the row leaves and focus falls to the page body.
- A quick line refused with `chat_muted` does not refetch by itself; the signal or poll brings the mute.
- Attaching an image does not re-pin the message list (as before); visible in the muted screenshots, where the demo
  attaches after the mute is loaded.

### Not verified
- Real server with three accounts; the real Turnstile widget (its host is blocked here, so only its removal was seen).
- A screen reader (only the status region's text), a real phone, browsers other than Chromium.
- Two or more cards at once (the scrolling box), and the Admin view of other rooms' mutes.

### Scope self-check
- Could the diff be smaller? no
- Diff size: about +1650 / -39 lines (tests and demo included, screenshots not)

## Attempt 2 — 2026-12-30 (rework of review attempt 1)

### Files touched
| File | Required because |
|---|---|
| `src/lib/chat/mute-view.ts` | Issue 1: list tickets are numbered, an older answer is not applied after a newer one. Nit: a vote ended here is not brought back by a request made before its end. Nit: `ended` carries the name |
| `src/ui/checkin/ChatComposer.tsx` | Issue 2: focus on Send, the emoji button or panel goes to the field when a mute lands. It is read while rendering, because a layout effect of the composer runs after those elements have left |
| `src/ui/checkin/MuteVoteCards.tsx` | Issue 3: other Agree buttons unavailable and dimmed while one is sending; `aria-describedby` to the card's line |
| `src/ui/checkin/quick-chat.ts`, `useChatPanel.ts` | Issue 4: `postToRoom` calls `refreshNow` on `chat_muted`, whatever the room |
| `src/ui/checkin/useChatMute.ts`, `src/ui/copy/chat.ts` | Nit: "The vote to mute Lan has ended." / "The vote to mute you has ended." replaces "This vote has ended." in the announcement (the refusal text is unchanged) |

### Tests added / changed
- `mute-view.test.ts` › older answer after a newer one; ended vote not brought back; `ended` with name
- `MuteVoteCards.test.tsx` › other buttons unavailable while sending; each Agree described by its own line
- `quick-chat.test.ts` › `chat_muted` asks for the list again, also for another room
- Issue 2 has no unit test (the node tests have no DOM); checked in the demo

### Demo, before and after (Chromium, temporary demo hooks, removed afterwards)
| Case | Before | After |
|---|---|---|
| 1: held poll answered after the refetch | field opens, "You can post in chat again." | stays read-only, "muted until" only |
| 2: mute lands with focus on Send / emoji button / emoji panel | body | message field (all three) |
| 2: focus on the message list | stays | stays |
| 3: second Agree while the first is sending | looks normal, no description | `aria-disabled`, dimmed, no `aria-busy`; usable again after; 1 POST |
| Nit: held answer released after a vote's end | card back, vote announced again | no card |
| Nit: two votes end together | "This vote has ended." twice | each named |

### Checks (actual output summary)
- typecheck + check:layers: exit 0; no violations
- format:check: exit 0
- test: exit 0; 1218 files passed, 1 skipped; 13610 tests passed, 7 skipped
- build: exit 0
- test:db: not run (no server, schema or API change)

Screenshots: none retaken; no captured state changes (the only visual change is the dimmed button while sending).

### Out-of-plan files
`src/ui/checkin/quick-chat.ts` — Issue 4; `postToRoom` is where a test can see the call.

### Follow-ups (noticed, not done)
- Attempt 1 follow-ups 1 and 3 stay.

### Not verified
- Issue 4 in the running page (unit test of `postToRoom` only; the wiring line in `useChatPanel` has none).
- Issue 2 in browsers other than Chromium, and with a screen reader.

### Scope self-check
- Could the diff be smaller? no
- Diff size: +125 / -14 lines, plus this log
