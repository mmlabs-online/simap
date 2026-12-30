Status: READY

# Plan — SIM-309.1: Mute vote in the chat: button, vote card and muted composer

## Scope summary
`docs/spec-v1.md` PRE-08 *Vote to mute* (D275), lines 2241-2259. This ticket implements the parts a person sees:
- "Any member can start a vote to mute the author of a message in a room's chat, never themselves. The starter counts as the
  first of 3. The vote belongs to that room, is open for 60 seconds and shows the person, the count out of 3 and an agree button.
  Each person counts once. One open vote per person and room; starting again there is an agreement."
- "They can read, unsend and use everything else in simap; they cannot start or agree to a vote. They see that they are muted
  and until when. The mute ends by itself."
- "A vote that does not reach 3 ends by itself."
- "Members see counts, never who started or agreed. The audit log keeps who started each vote and who agreed to each mute."

The server part (SIM-309) is on this branch and is not changed. Out of scope (ticket): "Ending a mute early (SIM-309.2); any
server or schema change; names of voters."

## Acceptance criteria → verification
"Demo" is `/dev/chat-mute` under `next dev` (states listed under *Demo page*).

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | "Every member sees a mute button on another person's messages, never on their own; starting asks to confirm first." | `mute-view.test.ts` › button state; `RoomChat.test.tsx` › mute button. Demo `state=button`: a press opens the dialog; no request is made until **Start vote**. |
| 2 | "An open vote shows in the chat with the person, "n of 3", the seconds left and Agree; it leaves by itself at the end." | `MuteVoteCards.test.tsx`; `mute-view.test.ts` › expiry. Demo `state=vote&left=10`: the card leaves after 10 s with no press. |
| 3 | "After agreeing, the button shows it; the person voted on sees the vote but cannot agree." | `MuteVoteCards.test.tsx` › agreed, own vote. Demo `state=vote`, press Agree: "You agreed", focus stays on it. Demo `state=target`: no Agree. |
| 4 | "While muted, text, image, emoji and paste cannot post, the composer says until when, the typed draft survives, and posting works again after 15 minutes without a reload." | `composer.test.ts` › muted mode; `ChatComposer.test.tsx` › muted; `useChatComposer.test.tsx` › muted. Demo `state=muted&left=20&draft=1`: Enter, paste and a dropped image do nothing; after 20 s the same draft can be sent. |
| 5 | "Everything works by keyboard, screen reader and on a phone at 320 px, in English copy." | Render tests for labels and status text; `no-literals.test.ts`; keyboard pass in the demo (Tab, Enter, Escape); 320 px screenshots with no sideways scroll. |

Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

## Ming verification after merge
- With three real accounts in one room: start, agree, agree. The third press mutes; the muted person's composer changes within
  a few seconds and opens again 15 minutes later without a reload.
- With the Turnstile check on in production: no security check appears while muted, and the first post after the mute passes.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/chat/mute-view.ts` (new) | Deadlines, answer ordering, button state, news (see *State*) | Pure logic, testable without a DOM | no |
| `src/lib/chat/mute-view.test.ts` (new) | Unit tests | R5 | no |
| `src/lib/chat/composer.ts` 73-87 | Mode `muted`; `composerMode` takes `muted` | AC 4 | no |
| `src/lib/chat/composer.test.ts` 91-101 | Precedence cases | R5 | no |
| `src/ui/checkin/useSecondsLeft.ts` (new) | `useRetryLeft` moved out of `ChatComposer.tsx` 78-90, unchanged, renamed | Card, note and 429 lock share one tick | no |
| `src/ui/checkin/useChatMute.ts` (new) | Dialog and agree state, expiry timer, announcements | Keeps `useChatPanel.ts` small | no |
| `src/ui/checkin/MuteVoteButton.tsx` (new) | Inline icon button | AC 1 | no |
| `src/ui/checkin/MuteVoteDialog.tsx` (new) | Confirm on `EntityFormDialog` | AC 1 | no |
| `src/ui/checkin/MuteVoteCards.tsx` (new) + `MuteVoteCards.test.tsx` (new) | Cards, muted lines, status region | AC 2, 3 | no |
| `src/ui/checkin/RoomChat.tsx` 68-96, 145-162, 224-277, 370-374 | Optional prop `mute`; button after Gift; cards between the status line and `hint`; dialog last | AC 1, 2 | no |
| `src/ui/checkin/RoomChat.test.tsx` | Button and card tests | R5 | no |
| `src/ui/checkin/ChatComposer.tsx` 52-90, 162-164, 193-208, 262-291, 339-345, 421-456 | Mode `muted`, prop `mutedUntil` | AC 4 | no |
| `src/ui/checkin/ChatComposer.test.tsx` | Muted cases | R5 | no |
| `src/ui/checkin/useChatComposer.ts` 24-47, 85-98, 141 | Param `muted`; no warm-up or send while muted; `chat_muted` refetches | AC 4 | no |
| `src/ui/checkin/useChatComposer.test.tsx` (new) | No token and no post while muted | R5 | no |
| `src/ui/checkin/useRoomChat.ts` 14-47, 73-98, 111-148, 202-213 | Holds the mute view from `initial` and `refresh`, never from `loadOlder` | AC 2, 4 | no |
| `src/ui/checkin/useChatPanel.ts` 163-172, 214-234 | Calls `useChatMute`; adds `mute` to `view`, `muted` and `mutedUntil` to `composer` | Wiring; `CheckinPage.tsx` needs no edit | no |
| `src/ui/checkin/useChatScroll.ts` 25-37, 86-89 | Param `layoutKey`; re-pins to the bottom when it changes | A card shrinks the list on desktop and would hide the newest message | no |
| `src/ui/checkin/chat-api.ts` 200-206 + `chat-api.test.ts` | `startMuteVote`, `agreeMuteVote` | Calls | no |
| `src/ui/copy/chat.ts` | Strings under *Copy* | D36 | no |
| `src/app/dev/chat-mute/page.tsx`, `ChatMuteDemo.tsx`, `page.test.tsx` (new) | Dev-only demo | Ticket; screenshots | no |
| `src/app/dev/xidach/map/XidachPanelDemo.tsx` 63, 182 | `chat=mute` shows the mute demo's chat instead of the made-up one | Screenshot of the chat beside the real game panel | no |
| `work/tickets/SIM-309.1/screenshots/*` | Screenshots | CLAUDE.md, UI PRs | no |

Not touched: `src/server/**`, `src/app/api/**`, `src/ui/copy/api.ts`, `CheckinPage.tsx`, `post-token.ts`, `ChatCheckSlot.tsx`, the spec.

## Data model / migration
None.

## API contract
No change. Used as it is:

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/rooms/[id]/chat` | as now | `mute?: ChatMuteState`, absent on `before` pages | as now | as now |
| POST | `/api/rooms/[id]/chat/mute-votes` | `{messageId}` | 200 `{mute: ChatMuteState}` | 400 `invalid_request`; 404 `not_found`; 409 `already_muted`, `mute_vote_recent`; 422 `not_allowed`, `room_disabled`, `chat_muted`; 429 `too_many_mute_requests`; 503 `unavailable` | member |
| POST | `/api/rooms/[id]/chat/mute-votes/[voteId]/agree` | none | 200 `{mute: ChatMuteState}` | 404 `not_found`; 409 `mute_vote_closed`; 422 and 429 as above; 503 | member |

A repeat of either call is safe: the server answers 200 with the current state and writes nothing.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `mute-view.test.ts` › deadline is receipt time plus `endsInS`, whatever the browser clock says | Clocks |
| › a later answer never moves a running deadline later; a passed deadline the server still reports open is replaced | Clocks, countdown does not jump |
| › a list answer that started before a vote answer does not overwrite it; one that started after does | Ordering |
| › expiry removes votes, muted lines and the own mute at their deadline, not 1 ms before | AC 2, 4 |
| › button state: hidden (own, super-admin, no mute state), ready, vote open, muted, self muted | AC 1 |
| › news: new vote, vote about me, muted, ended, own mute start and end; none for a second passing or a repeated answer | AC 5 |
| › `untilTime` rounds up to the next minute, UTC+7 | Never names a time before the real end |
| `composer.test.ts` › muted: after hidden and readOnly, before needsCheckin and compose | AC 4 |
| `ChatComposer.test.tsx` › muted: read-only, not disabled, field tied to the note; draft and image chip kept; Send disabled; no emoji button, no check slot, no check prompt even with a site key and `open: true` | AC 4 |
| › muted hides a `chat_muted` error, the 429 line and the Check in button | One message only |
| `useChatComposer.test.tsx` › muted: `send()` calls neither `tokens.take` nor `post`; not muted: both once | AC 4 |
| `MuteVoteCards.test.tsx` › "2 of 3 agree", seconds `aria-hidden`, Agree; "You agreed" stays a button; own vote and muted viewer have no Agree; error under its card; status region present with no card | AC 2, 3, 5 |
| `RoomChat.test.tsx` › button follows Thank and Gift on the first row of a run only; label names the person; reason in the label when unavailable; no `mute` prop = no button | AC 1 |
| `chat-api.test.ts` › both calls: encoded path, body, `mute` parsed, malformed body gives `internal`, 429 carries `retryAfterS` | Calls |
| `dev/chat-mute/page.test.tsx` › production and test mode call `notFound` and never load the demo | Dev only |

Existing `ChatComposer`, `RoomChat` and `useChatScroll` tests stay green unchanged.

## Approach

### 1. State (`mute-view.ts`, then `useRoomChat.ts`)
```ts
type MuteView = {
  votes: { id: string; target: { memberId: string; displayName: string }; count: number; voted: boolean; until: number }[];
  muted: { memberId: string; displayName: string; endsAt: string; until: number }[];
  mine: { endsAt: string; until: number } | null;
};
```
`createMuteStore(now = Date.now)` holds the view of one room: `reset()`, `listStarted()` (returns a ticket),
`listAnswered(ticket, state | undefined)`, `voteAnswered(state)`, `dropVote(id)`, `expire()`. Each returns the new view.

- **Two clocks.** `until = now() + endsInS * 1000`, taken when the answer arrives. Browser and server clocks are never compared.
  The server rounds up and the trip only adds time, so `until` is never before the real end: nothing opens early, a card can
  stay 1-2 s too long. `endsAt` is used only for the clock time shown, rounded up to a minute, in UTC+7 like the message times.
- **No jumping.** For the same vote id, or the same `endsAt`, keep the earlier of the old and new `until`. If the old one has
  passed and the server still reports time left (the computer's clock was changed), take the new one.
- **Order of answers.** `voteAnswered` and `dropVote` make every list request that started earlier stale for the mute part only;
  its messages still apply. `expire` does not. Each vote answer is followed by `poll.refreshNow()`, which runs one more load if
  one is under way (`src/lib/presence/poll.ts` 108-114), so nothing dropped is lost.
- `useRoomChat` keeps the store in a ref and commits its view as `mute: MuteView | null`, in `initial` and in each page of
  `refresh`. An answer without `mute` gives null: no button, no card, composer as today.

### 2. `useChatMute.ts`
Input: api, roomId, the room chat's mute functions, `refreshNow`, `ownId`, `chatOpen`, the list element. It does:
- One `setTimeout` to the earliest `until`, then `expire()`. It calls `refreshNow()` only when the own mute ended, so a lapsed vote
  does not make every open browser refetch in the same second. The hook has **no** one-second tick: that would render the whole
  check-in page each second. Only the card and the muted note tick, with `useSecondsLeft`.
- One send guard (`createSendGuard`) for start and agree. An answer for another room is dropped. A room change closes the dialog.
- Announcements through `muteNews(prev, next, ownId)`, set only while the Chat tab is open.

Polling and signals need nothing new: a start, an agreement and a mute send the `chat` signal, which already refetches the
list; without the stream the 4 s poll does.

### 3. Button
- In the name line of the first row of a run, after Thank and Gift, `volume_off` at 16 px, the inline style of `GiftButton`
  (32 x 44 px touch target). Always visible, so touch and keyboard users find it. The name truncates first.
- **Unsend.** `canDelete` allows the author and Admins, not Managers, so only an Admin sees both on another person's message.
  Unsend stays beside the bubble and appears on hover, focus or tap; the mute button is in the line above.

| State | Shown | Press |
|---|---|---|
| Own message, super-admin, identity unknown, no mute state | not rendered | |
| Ready | "Start a vote to mute Lan" | opens the confirm |
| Vote about them open | dimmed, `aria-disabled`, "A vote to mute Lan is open" | nothing |
| They are muted (known here) | dimmed, `aria-disabled`, "Lan is muted in chat" | nothing |
| Viewer is muted | dimmed, `aria-disabled`, "You cannot start a vote while you are muted" | nothing |

It is `aria-disabled` and not hidden (the SIM-309 outline hid it), because AC 1 says every member sees it, the line does not
jump, and focus can return to it when the dialog closes. The reason is also the `title`.

### 4. Confirm (`MuteVoteDialog` on `EntityFormDialog`)
- No field, so the browser focuses **Cancel**. Escape, Cancel and the scrim close it; focus returns to the button.
- While sending: "Starting", `dismissible={false}`. On 200: close, then the card and its announcement appear.
- If someone else starts a vote about the same person meanwhile, **Start vote** counts as an agreement; the text is true then too.

### 5. Card (`MuteVoteCards`), between the messages and the composer, outside the scroll region
- Order: votes as the server sends them, then one line per muted person ("Lan is muted in chat until 14:33"), without the
  viewer. An Admin gets the org's mutes from the server, so also people muted in other rooms.
- The box is at most two cards tall and then scrolls (`tabIndex={0}`, labelled region).
- `<bdi>` and `[overflow-wrap:anywhere]` for the name; an empty name uses `presenceCopy.unnamed`.

| Viewer | Card |
|---|---|
| Can agree | "Vote to mute **Lan** for 15 minutes", "2 of 3 agree", "42 s left", **Agree** |
| Sending | same button, `aria-busy`, `aria-disabled` |
| Agreed, or started it | same button element, `aria-disabled`, "You agreed" |
| The person voted on | "People are voting to mute you in chat", count, seconds, no button |
| Muted | count, seconds, "You cannot agree while you are muted", no button |
| Super-admin | count and seconds, no button |

- **Focus.** Agree is one button element in every state, so focus stays. If a card with focus inside disappears, focus moves to
  the message list with `preventScroll`, as after Unsend.
- `useChatScroll` gets `layoutKey` = number of cards and lines, and re-pins only a list that was at the bottom.

### 6. Refusals
Texts come from `apiErrorMessage`, except `not_found` (below). The dialog and the card show them in `role="alert"`.

| Code | Dialog (start) | Card (agree) |
|---|---|---|
| `chat_muted` | text, Start vote off, refetch | refetch; the composer turns muted |
| `already_muted` | text, Start vote off, refetch | not sent by the server |
| `mute_vote_recent` | text, Start vote off | not sent |
| `mute_vote_closed` | text, refetch | card dropped at once, "This vote has ended." announced, refetch |
| `not_found` | "This message is no longer available.", Start vote off, refetch | as `mute_vote_closed` |
| `not_allowed`, `room_disabled` | text, Start vote off, refetch | text, refetch |
| `too_many_mute_requests` | text, can press again | text, can press again |
| `unavailable`, `internal`, `invalid_request`, `unauthenticated` | text, can press again | text, can press again |

- The 429 gets no countdown: a further early press is only refused again.
- **Pause rule still open with Ming** (security review #1: everyone waits, or only those who agreed to the failed vote). The
  current text, "A vote about this person just ended. Wait 10 minutes before starting another.", speaks only to the person who was
  refused, so it is true under both rules. Keep it. No other text, label or button state may mention the pause: the server sends
  no pause state, and the button stays ready during it.

### 7. Composer
- **Precedence** in `composerMode`: `hidden`, `readOnly`, `muted`, then `needsCheckin` or `compose`. Muted comes before
  `needsCheckin` because checking in would not help.
- **Muted wins over the security check.** `ChatCheckSlot` and its prompt are rendered only in `compose` (line 409). When a mute
  lands they unmount: the widget and an open challenge go, the cached token is cleared and a waiting `take()` resolves to null.
  `useChatComposer` also skips `tokens.warm()` and returns from `send()` while `muted`, so nothing asks Turnstile for a token.
  A post already under way reaches the server without a token and gets `chat_muted`, which the server checks first.
  When the mute ends the slot mounts again and the warm-up effect (`muted` in its dependencies) runs for the kept draft.
- **Field:** `readOnly`, not `disabled`: focus and caret stay, the draft can be read and copied. `aria-describedby` = the note.
  Background `bg-disabled-bg`, text at full contrast. Mention list and emoji panel close; no emoji button.
- **Kept:** draft, picks and image. The image chip shows in `compose` and `muted`, and Remove works. Paste returns early and
  the drop zone turns off, both because the mode is not `compose`; a dropped file still does not open in the tab.
- **Note** above the field: "You are muted in chat until 14:33. You can still read and unsend messages." and, `aria-hidden`,
  "12 min left" (seconds in the last minute).
- **`chat_muted` on a post:** draft and image stay, and it calls the same refetch as `not_checked_in_here`. Until that answers the
  normal error line shows; in `muted` mode it is hidden, and it is cleared when `muted` changes, so it does not come back later.
  The 429 line is hidden while muted; its lock keeps running.
- **End:** at `until` the mode returns to `compose` without a reload, "You can post in chat again." is announced, focus is not
  moved, and the list is refetched. If the server still says muted, the note returns for the seconds it reports.

### 8. Screen reader, motion, small screens, game
- One extra `role="status"` line, always mounted in `MuteVoteCards`. It speaks on: a new vote (with the seconds left), a vote about
  you, your own agreement (with the count), a vote that ended, a person muted by a vote seen here, your mute's start and end.
  Never on a second passing or on another person's agreement. "Muted" is announced only for a person whose vote was on screen,
  so an Admin does not hear mutes from other rooms. Seconds are `aria-hidden`.
- No new motion. The dialog's `popin` is already off under reduced motion (`globals.css` 384).
- 320 px: the card is one column, text first, Agree full width below; from `sm` one row. Dialog buttons fit in one row.
- Beside the game: the xì dách panel covers part of the map, not the chat column, so cards and composer stay usable. The confirm
  is a modal and blocks the game until it is closed; Escape there closes only the dialog. On a phone the game sheet covers the
  chat, so a player misses a vote; this is the spec's known limit (line 2259).

### 9. Copy (`chatCopy.mute`)
| Key | Text |
|---|---|
| `start(name)` / `voteOpen(name)` / `isMuted(name)` / `selfMuted` | as in the button table |
| `dialogTitle` | "Start a vote to mute?" (the name is the first line of the body, in `<bdi>`) |
| `dialogBody` | "If 3 people agree within 60 seconds, this person cannot post in the chat of any room for 15 minutes. Your vote counts as one of the 3." |
| `dialogPrivacy` | "Members do not see who voted. The audit log keeps a record." |
| `confirm` / `starting` | "Start vote" / "Starting" |
| card, note and announcement texts | as quoted above |

The numbers 3, 60 and 15 come from `MUTE_LIMITS`.

### 10. Demo page
`/dev/chat-mute` follows `src/app/dev/chat-check/page.tsx` (development only, else `notFound()`), with `data-demo-fixture`. It
renders the real `useChatPanel`, `RoomChat` and `ChatComposer` over a made-up `ApiFetch` that answers `/api/me`, the list, posts
and both vote calls. Query: `state=button|vote|agreed|target|muted`, `left=<seconds>`, `draft=1`, `image=1`, `long=1` (very long
name), `admin=1` (Unsend beside other people's messages), `refuse=<code>`, `check=1` (Cloudflare's published test key).

### 11. Screenshots
Under `work/tickets/SIM-309.1/screenshots/`, light theme unless named:

| File | URL and size |
|---|---|
| `button-1280.png` | `state=button&admin=1`, 1280 x 800, a message hovered so Unsend shows |
| `confirm-1280.png` | the same, dialog open |
| `vote-1280.png` | `state=vote` |
| `agreed-1280.png` | `state=agreed` |
| `target-1280.png` | `state=target` |
| `muted-draft-1280.png` | `state=muted&draft=1&image=1` |
| `muted-dark-1280.png` | the same, dark theme |
| `recent-390.png` | `state=button&refuse=mute_vote_recent`, 390 x 844, after Start vote |
| `vote-390.png`, `muted-390.png` | 390 x 844 |
| `button-320.png`, `confirm-320.png`, `vote-320.png`, `muted-320.png` | `long=1`, 320 x 568 |
| `beside-game-1280.png` | `/dev/xidach/map?panel=1&chat=mute`, vote open |

### 12. Order of work
Pure module and tests; `composer.ts`; `chat-api.ts` and `useRoomChat`; composer; button, dialog, cards; wiring; demo; screenshots.

Rules: R1 (ui imports only lib; the pure module is in `src/lib/chat`; nothing from `src/server`), R4 (server gaps go to
follow-ups), R5 (tests above), R7 (unchanged). A client check never replaces the server's.

## Specialist input used
None. The coordinator asked for ui and ux to be covered in this plan. `work/tickets/SIM-309/security-review.md` #1 is used for the
pause copy.

## Assumptions
- **SIM-307 (PLANNING, quick lines)** posts through `chat-api.ts` and `useChatPanel.ts`, the files it shares with this ticket.
  Its plan is on another branch and was not read. Do not build both at once. To keep the overlap small, the mute logic is in
  `useChatMute.ts`, `chat-api.ts` only gains two methods at the end, and the `post` functions in `useChatPanel.ts` are not
  edited. Whichever is second hides the quick lines while `composer.mode === "muted"`; the own mute covers every room, so this is
  right for a round in another room too. Without that, a press is only refused with `chat_muted`.
- SIM-308 (DONE, not merged) is not expected to share a file: this ticket leaves `CheckinPage.tsx` alone.
- The button is on the first row of each run of messages, like Thank and Gift, not on every bubble.
- A person muted from another room is not in a member's list, so the button looks ready and Start vote answers "This person is
  already muted."
- If the mute ends between a refused post and the refetch, the refusal text stays until the next Send.
- No spec change: D275 already covers this behaviour. `work/decisions.md` in this checkout has no D275 row, although the spec
  cites it; the orchestrator should check that it is recorded.

## Blocking questions
None.

## Split proposal
Estimate: about 550-600 changed lines of product code, plus about 130 for the demo and 350 of tests. That is above the guide of
about 400. This plan still covers the whole ticket, because half of it is new, separate files, there is no server change, and
neither half can be released alone: votes without the muted composer leave a muted person with no explanation.

If one review is too much, cut it into two PRs that are released together:
1. State, muted composer, `chat_muted` handling (sections 1, 7 and the matching demo states).
2. Button, confirm, cards, announcements (sections 3 to 6 and 8).
