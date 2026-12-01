Status: READY

# Plan — SIM-082.1: Room chat composer and delete on the check-in view

Slice B of SIM-082 (see `work/tickets/SIM-082/plan.md` → `## Split proposal`). Slice A (panel, list, polling,
unread, read marking) is merged. This ticket adds the composer, the disabled / read-only states, the in-panel Check in
button and delete with an inline confirm. No server, API or schema change.

## Scope summary
`docs/spec-v1.md` PRE-08:
- *Channel and access* (L839-844): "Only a member with an **active check-in in that room** (PRE-03) can post;
  otherwise the server refuses with 422 `not_checked_in_here`." / "A message can be deleted by its author or by an
  Admin; a Manager cannot delete other members' messages (422 `not_allowed`). A deleted message keeps its row and
  position but its body is cleared; everyone sees "Message deleted" with no content. Deleting an already deleted
  message returns 200".
- L847-848: "A D86 super-admin account (Admin with no member row) reads and deletes as Admin; it cannot post (it has no
  check-in)".
- *Message body and rate limit* (L851-856): "Plain text, 1–500 characters counted in code points after NFC
  normalisation and trimming; an empty or too long body is refused with 422 … Newlines are kept. … No markdown, no link
  rendering" / "at most 1 message per second and 20 per minute; above that the server refuses with 429
  `too_many_messages`".
- *Side panel* (L884-887): "Composer: Enter sends, Shift+Enter adds a newline. A member not checked in to the shown
  room sees the composer disabled with "Check in to this room to chat" and a "Check in" button (PRE-03 for this room;
  refusals as PRE-03). The author and Admin see a delete action on deletable messages." / "Switching room switches the
  channel (history, unread count and composer state follow the shown room)."

`work/decisions.md`: D92 (room chat, every PRE-08 point agreed), D86 (super-admin is Admin in the token's org only),
D36 (UI copy in `src/ui/copy/`). CLAUDE.md R1, R4, R5, R7.

Server facts the client mirrors (read, not changed):
- POST `src/app/api/rooms/[id]/chat/route.ts:29-50`: 400 `invalid_request`, 422 `invalid_message` (L38), 422
  `not_checked_in_here` / 429 `too_many_messages` with `Retry-After: <int s>` (L43-44), 404, 503; 201 `{ message }`.
- DELETE `src/app/api/rooms/[id]/chat/[messageId]/route.ts:12-23`: 200 `{ message }`; 404 `not_found`, 422
  `not_allowed` (`src/server/chat/chat.ts:325`: `!own && !atLeast(tier, "admin")`).
- Copy already in `src/ui/copy/api.ts:85-87`: `not_checked_in_here`, `too_many_messages`, `invalid_message`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A checked-in member sends with Enter (Shift+Enter adds a newline); 422 and 429 show the copy from `src/ui/copy/`; the draft is kept on failure and a double Enter posts once. | `composer.test.ts` › `composerKeyAction` table (Enter → send; Shift/Alt/Ctrl/Meta+Enter → not send; other keys → none); `sender.test.ts` › "two runs before the first resolves call post once", "draftAfterSend keeps the draft on failure / when edited, clears only when unchanged"; `chat-api.test.ts` › post 422 → `{code:"invalid_message"}`, 429 → `{code:"too_many_messages", retryAfterS: 7}`, `calls.length === 1`; `ChatComposer.test.tsx` › "error code renders `apiErrorMessage(code)` in role=alert" for `invalid_message`, `not_checked_in_here`, `too_many_messages`; "locked shows Try again in N s and Send disabled; draft value kept in the textarea". Manual: two browsers, A sends with Enter, B sees it within ~4 s; 21 quick messages show the 429 copy and Send unlocks after the countdown. |
| 2 | A member not checked in sees the disabled composer with "Check in to this room to chat" and a Check in button; after checking in the composer enables. | `composer.test.ts` › `composerMode` cases; `ChatComposer.test.tsx` › "needsCheckin: disabled textarea + note tied by aria-describedby + Check in button when `checkIn` given; no button without it"; "readOnly: super-admin note, no textarea, no button"; "compose: enabled textarea and Send". Manual: user with a seat in the shown room, not checked in: note + in-panel Check in; press it → composer enables without waiting for a poll, focus moves to the textarea. |
| 3 | The author and Admin can delete a message after confirming; it then shows "Message deleted"; a Manager sees no delete on others' messages. | `delete.test.ts` › `canDelete` (author yes, Admin yes, super-admin (tier admin, own id null) yes, Manager/User on others no, Manager on own yes, already deleted no) and `deleteReducer` transitions; `RoomChat.test.tsx` › "Delete shown only where `canDelete`", "confirming row shows Delete this message?, Delete, Cancel", "failed row keeps confirm with role=alert", "deleted row shows Message deleted and no Delete"; `chat-api.test.ts` › remove sends DELETE with both ids encoded, parses `{message}`, 422 → `not_allowed`. Manual: author deletes own message → "Message deleted" in both browsers within one poll; Manager account sees Delete only on own rows. |
| 4 | Bodies stay plain text; nothing is sent while an IME composition is active. | `composer.test.ts` › `composerKeyAction` returns not-send for `isComposing: true`, for `keyCode: 229`, and for the post-`compositionend` flag; `chat-api.test.ts` › post sends the raw draft as `{ body }` JSON (no client trim / markup); existing `RoomChat.test.tsx` escaped-body case stays green. Manual: Vietnamese Telex / Japanese IME in Chrome and Safari, Enter that commits the composition does not send. |

Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

## Ming verification after merge
- 390 px on a real phone: composer above the on-screen keyboard, Send not covered by the floating Check in button,
  the two Check in buttons (floating + in-panel) do not read as a bug.
- Safari / iOS IME (Vietnamese Telex) Enter-to-commit does not send.
- Super-admin account (D86): read-only note, Delete on every message, no POST possible.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/validate/chat.ts` | Extract `prepareChatBody(v)` (CRLF/CR → LF, NFC, trim; today L33) and use it in `normalizeChatBody`. Behaviour unchanged; existing validator tests cover it. | Counter must count exactly what the server counts, without a second copy of the rule. | No |
| `src/lib/chat/composer.ts` (new) | `composerKeyAction`, `chatBodyCount(draft)` (`[...prepareChatBody(d)].length`), `composerCheck(draft)` (`{ count, showCount, over, canSend, hint }` via `normalizeChatBody` and `CHAT_LIMITS.maxBodyCodePoints`), `parseRetryAfter`, `retryLeftS(lockedUntil, now)`, `composerMode`. | Pure logic of AC1, AC2, AC4 (rule 6). | No |
| `src/lib/chat/sender.ts` (new) | `createSendGuard()` (one run at a time, synchronous busy flag) and `draftAfterSend({ current, sent, ok })`. | Double Enter posts once; draft kept on failure; testable without a DOM. | No |
| `src/lib/chat/delete.ts` (new) | `canDelete({ message, ownMemberId, tier })`, `deleteReducer` + `DeleteState`. | AC3 logic and confirm state, testable. | No |
| `src/ui/checkin/chat-api.ts` | Failure type gets `retryAfterS?: number` (read in `failure(res)` only on 429 via `parseRetryAfter`); add `post(roomId, body)` (POST JSON `{ body }`, parse `{ message }` with string `id`) and `remove(roomId, messageId)` (DELETE, same parse); update the doc comment L36-39 for R7. | Client for POST/DELETE. | No |
| `src/ui/checkin/useRoomChat.ts` | Add `applyMessage(m)`: `commit({ ...ref.current, messages: mergeMessages(ref.current.messages, [m]) })` only when `ref.current.roomId === roomId`; never touches `arrival`, `deletedCursor`, `unread`. Return it (L198). | Show own post / delete at once without faking a poll arrival. | No |
| `src/ui/checkin/useChatScroll.ts` | Add `pinNext()` to `ChatScroll` (L9-17): sets a ref so the next `newest` change (L71-73) scrolls to bottom and pins even when scrolled up. | Own post is always visible; others' messages still never yank the scroll. | No |
| `src/ui/checkin/useChatComposer.ts` (new) | Draft, `sending`, `errorCode`, `lockedUntil` per room (reset on `roomId` change); `send()` through `createSendGuard`; drops a result whose room is no longer shown. | Composer state outside the view; survives mode switches (draft kept when `canPost` turns false). | No |
| `src/ui/checkin/useChatPanel.ts` | New arg `tier: Tier \| null`; wires `useChatComposer` (post → `scroll.pinNext()` → `chat.applyMessage` → `poll.refreshNow()`; on `not_checked_in_here` → `chat.refresh()`), delete (`useReducer(deleteReducer)`, a second `createSendGuard`, on success `applyMessage`, `announce` = `chatCopy.deleted`, focus the list region; `not_found` → reset + `chat.refresh()`; reset on room switch), `composerMode`. Returns `composer` props and `actions` for `RoomChat`. | Wiring. | No |
| `src/ui/checkin/ChatComposer.tsx` (new) | The composer view: form, label, textarea, Send, counter, sr-only over-limit status, error alert, 429 countdown (own 1 s interval only while locked), disabled note + optional Check in button, super-admin note, focus-after-check-in effect. Pure apart from the tick and the focus effect. | AC1/AC2/AC4 view. | No |
| `src/ui/checkin/MessageActions.tsx` (new) | Delete button / inline confirm group / inline error for one row. Props only. | Keeps `RoomChat.tsx` (185 lines) readable. | No |
| `src/ui/checkin/RoomChat.tsx` | Two optional props: `composer?: ReactNode` (rendered last in the ready branch, outside the scroll region, `shrink-0`) and `actions?: RoomChatActions` (`canDelete(m)`, `state`, `onAsk`, `onCancel`, `onConfirm`). `MessageRow` (L23-64) renders `<MessageActions>` in the meta line after `<time>` when `actions?.canDelete(m)`. Nothing changes when both are absent. | Host composer and delete. | No |
| `src/ui/checkin/CheckinPage.tsx` | `const tier = useSession()?.tier ?? null` → `useChatPanel(apiFetch, roomId, tab === "chat", tier)` (L113); `chatPanel.refreshNow()` next to `poll.refreshNow()` in the `mySeatId` effect (L118-126); pass `composer={<ChatComposer {...chatPanel.composer} checkIn={…} />}` to `RoomChat` (L233), where `checkIn` = `{ onPress: flow.button.onPress, busy: flow.button.busy, errorCode: flow.button.errorCode }` only when `flow.button.action.kind === "checkin"`, else `null`. | Wiring; one check-in code path (`useCheckinFlow.ts:91-102`). | No |
| `src/ui/copy/chat.ts` | New strings (Approach step 8). | D36; `no-literals.test.ts`. | No |
| Tests | See `## Tests to write`; `RoomChat.test.tsx` `scroll()` helper gets `pinNext: () => {}`. | R5. | No |

No file matches a High path in `loop.config.md`. Gate stays `none`.

## Data model / migration
None.

## API contract
None (no endpoint change). The client uses the merged routes as they are:
- `POST /api/rooms/{id}/chat` `{ body }` → 201 `{ message: ChatMessageDto }`; 400, 422 `invalid_message` /
  `not_checked_in_here`, 429 `too_many_messages` + `Retry-After`, 404, 503.
- `DELETE /api/rooms/{id}/chat/{messageId}` → 200 `{ message }` (`deleted: true`); 404 `not_found`, 422 `not_allowed`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/chat.test.ts` › add `prepareChatBody` cases (CRLF/CR → LF, NFD "Nguyễn" → NFC, trim); existing `normalizeChatBody` cases unchanged | extraction |
| `src/lib/chat/composer.test.ts` › `composerKeyAction` table: Enter → "send"; Shift+Enter → "newline"; Alt/Ctrl/Meta+Enter → "none"; `isComposing` → "none"; `keyCode 229` → "none"; `composing` flag (post-`compositionend`) → "none"; "a" → "none" | AC1, AC4 |
| `composer.test.ts` › `chatBodyCount` / `composerCheck`: "" and "   \n" → canSend false (empty); 500 code points → ok; 501 → over, canSend false; 499 emoji (surrogate pairs) + 1 counts 500 not 999+; NFD Vietnamese counted after NFC (same as server); CRLF counts as one; leading/trailing spaces not counted; control char → canSend false + hint `invalid_message`; `showCount` false below 400, true from 400 and when over | counter = server count |
| `composer.test.ts` › `parseRetryAfter`: "3" → 3; "0" → 1; "120" → 60 (cap); "abc", "-1", "1.5", HTTP-date, null → 5 (default); `retryLeftS` rounds up and hits 0 at `lockedUntil` | 429 lock |
| `composer.test.ts` › `composerMode`: loading / error → hidden; `access` null → hidden; `canPost` → compose; `super_admin` → readOnly (even if `canPost` were true); member not `canPost` → needsCheckin | AC2 |
| `src/lib/chat/sender.test.ts` › `createSendGuard`: two `run` calls before the first resolves call `fn` once, the second returns `null`; after it settles (ok or throw) a new run works; `draftAfterSend`: ok + unchanged → ""; ok + edited → current; failure → current | double Enter, draft kept |
| `src/lib/chat/delete.test.ts` › `canDelete`: author (own id match) yes; Admin on others yes; tier admin + `ownMemberId` null (super-admin) yes; Manager / User on others no; Manager on own yes; deleted message no; `tier` null and not own no. `deleteReducer`: idle →ask→ confirming(id); ask another id moves confirm; cancel → idle with `focusId`; start only from confirming/failed of the same id; done → idle; fail → failed(id, code); `gone` resets when the id is deleted or missing | AC3 |
| `src/ui/checkin/chat-api.test.ts` › post: POST to `/api/rooms/r%2F1/chat` with `content-type: application/json` and exactly `{ body: "  hi\r\n" }` (raw, untrimmed); 201 parsed; malformed 201 → `internal`; 422 → `invalid_message`; 429 with `Retry-After: 7` → `{ code: "too_many_messages", retryAfterS: 7 }`; 429 without header → `retryAfterS: 5`; network throw → `unavailable`; `calls.length === 1` in every case (no retry). remove: DELETE `/api/rooms/r1/chat/9%2F9`; ok parsed; 422 → `not_allowed`; 404 → `not_found` | client |
| `src/ui/checkin/ChatComposer.test.tsx` (new, `renderToStaticMarkup`) › compose: textarea with `aria-label`/label, `enterKeyHint="send"`, `text-base`, no `maxlength`, Send button; counter hidden below 400, shown as "450 / 500" at 450, danger + sr-only over-limit text at 501 and Send disabled; error alert shows `apiErrorMessage("invalid_message")`, `…("not_checked_in_here")`, `…("too_many_messages")`; locked: "Try again in 7 s", Send disabled, draft still the textarea value; sending: Send disabled, textarea enabled. needsCheckin: textarea `disabled`, note text `chatCopy.notCheckedIn` with id referenced by `aria-describedby`, Check in button only when `checkIn` prop given, its `errorCode` shown via `apiErrorMessage`. readOnly: super-admin note, no `<textarea`, no Check in button. hidden: renders nothing | AC1, AC2 |
| `src/ui/checkin/RoomChat.test.tsx` › (helper: add `pinNext`) without `actions`/`composer` the markup has no Delete (existing cases unchanged); with `actions`: Delete only on rows where `canDelete` is true, `aria-label` from `chatCopy.deleteLabel(name, time)`; confirming row: "Delete this message?", danger Delete, Cancel; deleting row: both disabled + `aria-busy`; failed row: `role="alert"` with `apiErrorMessage(code)`; deleted row: "Message deleted", no Delete; `composer` slot rendered after the scroll region and not inside `role="region"` | AC3, layout |

The repo has no DOM test environment (`vitest.config.ts:16`, `environment: "node"`), so key handling, focus moves,
the countdown tick and `pinNext` scrolling are covered by the pure helpers plus the manual two-browser test.

## Approach
1. **Pure helpers** (R1: lib → lib only).
   - `prepareChatBody` extracted in `src/lib/validate/chat.ts`; `normalizeChatBody` calls it first.
   - `composer.ts`:
     - `composerKeyAction({ key, shiftKey, altKey, ctrlKey, metaKey, isComposing, keyCode, composing })` returns
       `"send" | "newline" | "none"`. It is `"send"` only for `key === "Enter"` with no modifier, `!isComposing`,
       `keyCode !== 229` and `!composing` (the flag the view sets on `compositionstart` and clears with
       `setTimeout(0)` after `compositionend`, for Safari).
     - `composerCheck(draft)`: `count` = `chatBodyCount`; `over` = count > `CHAT_LIMITS.maxBodyCodePoints`;
       `canSend` = `normalizeChatBody(draft).ok`; `hint` = `"invalid_message"` only for `invalid_char`; `showCount`
       = count >= max - 100 (400).
     - `parseRetryAfter(h)`: `/^\d+$/`, clamp 1..60, default 5. `retryLeftS(lockedUntil, now)` = `ceil` seconds, min 0.
     - `composerMode({ status, canPost, access })`: `"hidden" | "compose" | "needsCheckin" | "readOnly"`.
   - `sender.ts`: `createSendGuard()` with `run(fn)` that returns `null` when busy (flag set synchronously before the
     first `await`); `draftAfterSend`.
   - `delete.ts`: `canDelete` and `deleteReducer` as in the tests. `tier` uses the `Tier` type of `src/lib/tier.ts`
     (the type of `Session.tier`).
2. **chat-api**: `failure(res)` adds `retryAfterS: parseRetryAfter(res.headers.get("retry-after"))` when
   `res.status === 429`. `post` sends the raw draft (no client trim/normalise; the server normalises).
   `encodeURIComponent` on both path parts. No retry. New doc comment: POST/DELETE are not idempotent, and the single
   `apiFetch` re-send on 401/403 is safe only because chat routes return auth codes from `withAuth` before any side
   effect and domain refusals as 404/422/429 (R7).
3. **useRoomChat.applyMessage** as in the file table. A racing poll is harmless: `mergeMessages` dedupes by id and
   never un-deletes. Since the posted id is already known, the poll's `fresh` filter (L124-125) leaves it out of
   `arrival`, so no "1 new message" announcement and no SIM-083 bubble for one's own post.
4. **useChatScroll.pinNext**: a `forceNext` ref; in the layout effect's `newest !== p.newest` branch, when
   `forceNext.current` is set, call `toBottom(); pin(true)` and clear it.
5. **useChatComposer({ roomId, post, onNotCheckedIn })**:
   - State: `draft`, `sending`, `errorCode`, `lockedUntil`. All of it resets when `roomId` changes (the draft is
     dropped on room switch).
   - `send()`:
     - Return at once when `composerCheck(draft).canSend` is false or `Date.now() < lockedUntil`.
     - Otherwise `guard.run`. Clear `errorCode`, set `sending`, and `await post(roomIdAtStart, draft)`.
     - Drop the result if the room changed. On success set the draft with `draftAfterSend`.
     - On failure keep the draft and set `errorCode`. On 429 also set `lockedUntil = now + retryAfterS * 1000`. On
       `not_checked_in_here` also call `onNotCheckedIn()`.
   - The alert is cleared on the next send attempt or on success, not on typing.
6. **useChatPanel**:
   - Add the `tier` arg. `post(roomId, body)` does `api.post`, then on ok `scroll.pinNext()`,
     `chat.applyMessage(r.value.message)` and `void poll.refreshNow()`.
   - `composer` = `{ mode: composerMode(...), ...useChatComposer(...) }`.
   - Delete:
     - `actions` = `{ canDelete: (m) => canDelete({ message: m, ownMemberId: ownId, tier }), state, onAsk, onCancel,
       onConfirm }`.
     - `onConfirm(id)` goes through its own `createSendGuard`. On ok: `applyMessage`, dispatch `done`, `setAnnounce
       (chatCopy.deleted)`, `scroll.ref.current?.focus()`.
     - On `not_found`: dispatch `cancel`, then `chat.refresh()`. Any other failure dispatches `fail(code)`.
     - An effect dispatches `gone` when the confirming id is deleted or missing after a poll, and resets on `roomId`.
7. **Views**:
   - `ChatComposer`:
     - A `<form onSubmit>` with `border-t border-border pt-2 flex flex-col gap-2 shrink-0`, and an sr-only `<label>`
       ("Message").
     - `<textarea rows={2}>` with `text-base` (16 px, no iOS zoom), `resize-none`, `field-sizing-content`,
       `max-h-[6lh]`, `min-w-0 w-full`, `enterKeyHint="send"`, and no `maxLength`.
     - `onKeyDown` calls `composerKeyAction`. On "send" it calls `preventDefault` and `send()`; when Send is disabled,
       Enter only prevents the newline. On "newline" or "none" the browser handles the key.
     - The error alert (`role="alert"`, `text-label font-semibold text-danger`, `apiErrorMessage(code)`) sits between
       the field and the row.
     - Below it, one row: Send (`filled`, `sm`) first (left, away from the floating button) and the counter at the end
       (`ml-auto`, `text-caption`, `aria-hidden`).
     - An sr-only `role="status"` says `overLimitSr` only while over the limit. The countdown "Try again in N s" is
       `aria-hidden`; the static alert already says why.
     - The textarea stays enabled while sending.
     - needsCheckin:
       - Note `<p id>` "Check in to this room to chat" above a `disabled` textarea that has `aria-describedby`, plus
         a disabled Send.
       - When `checkIn` is given, a `tonal` `sm` "Check in" button (`checkinPopupCopy.button.checkIn`, `disabled`/
         `aria-busy` from `busy`) and its `errorCode` alert.
       - A ref remembers that the in-panel button was pressed. When the mode then becomes compose, the textarea gets
         focus.
     - readOnly: only the note `chatCopy.superAdminReadOnly`, with no textarea.
   - `MessageActions` in the meta line after `<time>`:
     - Idle: a `text` `sm` Delete button with `aria-label` `chatCopy.deleteLabel(name, time)`. It is always visible
       (not hover-only) and 44 px high.
     - Confirming: `<span role="group" className="flex flex-wrap items-center gap-2">` with "Delete this message?",
       a `danger` Delete and a `text` Cancel. Cancel gets `autoFocus`, and Escape on the group cancels.
     - Deleting: both buttons disabled with `aria-busy`.
     - Failed: the confirm group stays, plus a `role="alert"` with `apiErrorMessage(code)`.
     - After cancel, the row's Delete gets `autoFocus` when `state.focusId === id`.
8. **Copy** in `src/ui/copy/chat.ts`, with no em dashes and in NFC:
   - `composerLabel` "Message", `composerPlaceholder` "Write a message", `send` "Send", `sending` "Sending".
   - `counter(n, max)` "n / max", `overLimitSr(max)` "Message is over {max} characters", `retryIn(s)` "Try again in
     {s} s".
   - `notCheckedIn` "Check in to this room to chat", `superAdminReadOnly` "You can read and delete messages as an
     admin, but you cannot post without a check-in."
   - `delete` "Delete", `deleteLabel(name, time)` "Delete message from {name} at {time}", `deleteConfirm` "Delete this
     message?", `deleteCancel` "Cancel".

   Error texts come only from `apiErrorMessage`. "Check in" reuses `checkinPopupCopy.button.checkIn`.
9. **CheckinPage** wiring as in the file table.
10. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules:
- R1: lib helpers import only lib. `chat-api` and the hooks import `@/lib/*`. `useSession` comes from
  `src/ui/session.tsx`. No `src/server` import.
- R3: no env.
- R4: slice B only; speech bubbles stay with SIM-083.
- R5: tests above.
- R6: no server change. The UI role check is cosmetic; the server decides (`chat.ts:325`).
- R7: the client never retries a write (see step 2).
- D36: copy file.

## Specialist input used
frontend-developer (`consult-frontend-developer.md`):
- Adopted:
  - `post`/`remove` with `retryAfterS` on the failure type (rec. 1), raw draft sent, no retry, R7 doc comment.
  - Pure `composerKeyAction` with `isComposing` + `keyCode 229` + post-`compositionend` flag (rec. 2).
  - Counter from the shared lib rule (risk "counter and server disagreement"). This goes via an extracted
    `prepareChatBody`, because `normalizeChatBody` returns no count.
  - No `maxLength`, 16 px font.
  - Synchronous in-flight guard (rec. 3) as a pure `createSendGuard`. Draft cleared only when unchanged; dropped on
    room switch; `not_checked_in_here` → refresh.
  - `applyMessage` that never touches `arrival` (rec. 4), then `poll.refreshNow()`.
  - `composerMode` (rec. 5), with no prompt while `access` is unknown. Check in button reuses `flow.button.onPress`;
    chat refresh in the `mySeatId` effect; focus to the textarea.
  - `canDelete` + confirm keyed by id, reset when gone, focus to Cancel, then to the list region after delete (rec. 6).
  - Separate `ChatComposer` / `MessageActions` components.
- Adopted with change:
  - Scroll after own post via a `pinNext()` hook method instead of `jumpToNew` + rAF (deterministic, no flash of
    "New messages").
  - Retry-After cap 60 s (UX) instead of 120 s.
- Rejected:
  - Showing the Check in button for `openPopup`. The spec says "PRE-03 for this room", and `openPopup` means no seat
    in the shown room (`src/lib/checkin-popup.ts:126-127`), so the popup could only check in elsewhere.
  - A new route test that the POST never returns 401/403 after a write. That is a server-side test, out of scope (no
    server change). The guarantee is structural (`withAuth` runs before the handler body).

ux-architect (`consult-ux-architect.md`):
- Corrected: there is a 422 body code, `invalid_message` (`src/ui/copy/api.ts:87`). `not_checked_in_here` is 422,
  not 409. Limit 500 code points after NFC + trim (`src/lib/chat/rate.ts:3`, `src/lib/validate/chat.ts:31-39`).
  `Retry-After` is integer seconds (route L44).
- Adopted:
  - Composer footer layout, 2 rows growing to about 6, Send left of the counter (away from the floating button),
    composer in flow (not sticky).
  - Visible reason with `aria-describedby`; in-panel Check in at all widths.
  - Super-admin note with no textarea.
  - Delete in the meta line, always visible, contextual `aria-label`; inline confirm with focus to Cancel, Escape
    cancels, confirm state held above the rows; inline alert on failure.
  - Error alert not cleared on typing; countdown not announced per second; 5 s default.
  - No announcement of own messages; "Message deleted" via the polite region.
- Rejected:
  - `aria-disabled` instead of `disabled` on the needsCheckin textarea. A real `disabled` keeps it out of the tab
    order, as UX rec. 8 wants.
  - Threshold announcements at 90 %. Only the over-limit state is announced, which is quieter.
  - A `deleteFailed` / `sendFailed` string. `apiErrorMessage(code)` already covers every code, with a generic
    fallback.

## Assumptions
For Ming to review in the PR. None of these blocks the work.
- **Admin role source**: `useSession()?.tier` (`src/ui/session.tsx:32`). Its value comes from `/api/me` `tier`
  (`src/app/api/me/route.ts:14`), which is `admin` for a D86 super-admin. `chat-api.me()` is not widened. A Manager or
  User sees Delete only on their own messages. The UI check is cosmetic; the server enforces it with 422
  `not_allowed`.
- **In-panel Check in button** shows only when `flow.button.action.kind === "checkin"` (the viewer has a seat in the
  shown room and is not checked in anywhere). For the other actions there is no button and only the note:
  - `checkout`: checked in elsewhere, and the floating button already offers Check out.
  - `openPopup`: no seat in this room.
  - `retry` and `hidden`.

  A failed in-panel check-in shows `flow.button.errorCode` under the button (PRE-03 refusals). The floating button
  stays as it is, so below lg there can be two "Check in" buttons; both run the same handler.
- **Draft on room switch**: dropped (the composer state follows the shown room, spec L887). It is kept on any send
  failure, including when `not_checked_in_here` flips the composer to disabled.
- **Scroll after own post**: always to the bottom (`pinNext`), even when scrolled up. Others' messages keep the
  "New messages" behaviour.
- **Counter visibility**: hidden below 400 code points, shown from 400, danger style and Send disabled above 500.
  Over-limit is announced once through a status region; the count itself is not live.
- **Send disabled** for an empty, too long or invalid-character draft (same verdict as the server's
  `normalizeChatBody`). An invalid character shows the `invalid_message` copy as a hint.
- **Modifier + Enter** (Ctrl, Meta, Alt) does nothing special; only plain Enter sends. On mobile, Enter also sends
  (`enterKeyHint="send"`), and the visible Send button stays.
- **429 lock**: `Retry-After` seconds, clamped to 1..60, default 5 when missing. Send is disabled during the lock;
  typing is allowed.
- **Duplicate-post risk (accepted)**: a network failure after the server stored the message reads as `unavailable`.
  The draft is kept, and pressing Send again creates a second copy. There is no idempotency key, and server changes are
  out of scope. The user can delete the duplicate. Follow-up candidate: an idempotency key on POST.
- **`prepareChatBody` extraction** in `src/lib/validate/chat.ts` is a no-behaviour-change refactor of shared lib code
  that the server also imports. It is not a server or API change, and existing validator and route tests guard it.
- **Delete errors**: `not_found` closes the confirm and refreshes (the message or room is gone). Other codes keep the
  confirm open with the error. Deleting an already deleted message (200) simply shows "Message deleted".
- **Own posts and SIM-083**: `applyMessage` keeps one's own post out of `arrival`, so the sender gets no speech bubble
  for their own message from the poll path. SIM-083 decides whether to bubble own posts.
- **Hotspots**: no other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` on the board. SIM-083 (BACKLOG) will touch
  `useRoomChat` / `useChatPanel` later.
- **Size**: about 550 product lines plus about 500 test lines. This is already the split slice, so it is not split
  again. If review needs it, delete (`delete.ts`, `MessageActions.tsx`, the `actions` prop) can move to its own ticket.

## Blocking questions
None.

## Split proposal
None. This is slice B of SIM-082. A fallback split is noted under Assumptions → Size.
