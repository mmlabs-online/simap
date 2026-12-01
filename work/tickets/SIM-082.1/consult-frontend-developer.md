# SIM-082.1 consult — frontend-developer

## Findings

- chat-api (`src/ui/checkin/chat-api.ts`): `failure(res)` reads only `error.code`, and `ChatResult` has no room for headers. The file's doc comment says "only reads and the idempotent /read are sent". That is no longer true once `post` and `remove` exist.
- Server contract, which chat-api should mirror:
  - POST `/api/rooms/:id/chat` takes `{ body }` and returns 201 `{ message }`.
  - Its errors are 400 `invalid_request`, 422 `invalid_message`, 422 `not_checked_in_here`, 429 `too_many_messages` plus a `Retry-After` header holding integer seconds (`retryAfterS ?? 1`), 404 `not_found`, and 503.
  - `/api/me` (the existing `me()` call) tells a super-admin from a member via `access`.
  - DELETE `/api/rooms/:id/chat/:messageId` returns `{ message }` with `deleted: true`. Its refusals are 404 `not_found` and 422 `not_allowed`.
  - The server runs `normalizeChatBody`: CRLF to LF, NFC, trim, then counts code points (`[...s].length`, max 500, `CHAT_LIMITS.maxBodyCodePoints`). Empty is refused with `invalid_message`.
- Copy already exists in `src/ui/copy/api.ts`: `not_checked_in_here` ("Check in to this room to post a message."), `too_many_messages`, and `invalid_message` ("1 to 500 characters"). SIM-082.1 needs no new API error copy. It needs new `chatCopy` strings only for the composer: placeholder, label, counter, Send, disabled note, Check in, super-admin read-only note, Delete, Confirm delete, Cancel, and a delete error.
- `useRoomChat` already helps. `mergeMessages` keeps a deleted message deleted, dedupes by id, and sorts by id. A post or delete answer can therefore be merged with `mergeMessages(cur.messages, [m])`, and a poll that races it is harmless. `useRoomChat` has no write path yet. It has `commit`, the `epoch` and `mounted` refs, and `ref.current`, which a write needs.
- `canPost` is already in `RoomChatState` and refreshed by every poll. It is false for a super-admin, because the server computes it as `memberId !== null && checkedInHere`.
- `useChatPanel.view` is spread straight into `<RoomChat {...chatPanel.view}/>` in `CheckinPage.tsx`. `RoomChat.test.tsx` renders with `renderToStaticMarkup` and a full props list. Every new prop on `RoomChat` therefore breaks the existing tests unless it is optional or the helper `render` is updated.
- The check-in flow is `useCheckinFlow`. `flow.button` carries `action`: `checkin` (with `roomId` of the shown room), `openPopup`, `checkout`, `retry` or `hidden`. `press()` is the entry point. A `checkin` action means the shown room is one of my seat rooms and I am not checked in anywhere. `checkout` means I am checked in somewhere, which may be another room. `openPopup` means the shown room is not one of my seat rooms but I have other seat rooms.
- Existing tests are view tests with `renderToStaticMarkup`, which cannot fire events. Interaction logic therefore has to sit in pure helpers or in hooks tested with a fake `ChatApi`.

## Recommendations

1. **chat-api `post` and `remove`** (AC1, AC3)
   - Widen the failure type to `{ ok: false; code: string; retryAfterS?: number }`. Read `Retry-After` in `failure(res)` only when `res.status === 429`.
   - Put `parseRetryAfter(h: string | null): number | undefined` in `src/lib/chat/` as pure code. Accept only `/^\d+$/`, ignore an HTTP-date, clamp to 1..120, and fall back to a default (say 5 s) when the header is missing or garbage. The server always sends it, but a proxy might drop it.
   - `post(roomId, body)` sends the raw draft with `content-type: application/json` and the body `{ body }`. Do not trim or normalize it on the client, so server and client counts cannot drift. The parser requires `isObject(b.message)` with a string `id`, otherwise `internal`.
   - `remove(roomId, messageId)` sends DELETE and validates the same way. Use `encodeURIComponent` on both path parts.
   - No auto-retry anywhere. On a throw, `call` already returns `unavailable`, and `unavailable` on a POST is ambiguous (the message may have been stored). Show a neutral failure. The draft stays, and the user decides to press Send again. Add a one-line note in the plan that a duplicate is possible here.
   - R7: POST and DELETE are now non-idempotent, but `apiFetch` re-sends once on 401/403. This is safe only because auth codes come from the wrapper before any side effect, and chat route handlers return domain refusals as 404, 422 or 429. Update the doc comment to say so, and have a test assert that the post route never returns 401 or 403 after a write. The existing route tests may already cover this.

2. **Composer key helper** (AC1, AC4)
   - Add `src/lib/chat/composer.ts`, pure, with `composerKeyAction({ key, shiftKey, isComposing, keyCode, ctrl/meta/alt }): "send" | "newline" | "none"`.
   - Send only on `key === "Enter"` with no shift, alt, ctrl or meta, and not composing. The "composing" test is `isComposing || keyCode === 229`. Safari fires the keydown for the Enter that commits an IME after `compositionend`, so `isComposing` alone is not enough there. Also keep a ref set in `onCompositionStart` and cleared on a `setTimeout 0` after `onCompositionEnd`, or compare the keydown timestamp with the compositionend time.
   - On "send", call `preventDefault`. Shift+Enter returns "newline" and is left to the browser. The helper does not need to return "none" versus "newline" explicitly, but a distinct value makes the test table clearer.
   - Add `codePointCount(s)`, defined as the code points of the normalized text (the same `normalize` as the server, `[...s].length`). Show the counter as `n / 500`. Show it only past about 400 or after focus, to reduce clutter at 390 px. Over 500 disables Send and gives an `aria-describedby` message. The counter must not be live-announced on every key. Use a `role="status"` region that updates only on crossing 450 and 500, or only mark the over-limit state.
   - Disable Send when the trimmed draft is empty (an empty body is refused by the server anyway).
   - Do not set `maxLength` on the textarea. Its UTF-16 unit count disagrees with the server's code-point count, and it blocks pasting. The counter and Send disabling do the job.
   - The textarea has `aria-label`, `enterKeyHint="send"`, and autosize capped by CSS (`max-h`). Keep a font size of at least 16px to avoid iOS zoom.

3. **Composer state in a hook** (`useChatComposer`, new, with the hook tested through the pure parts)
   - Hold `draft`, `sending` (a ref plus state), `errorCode`, and `lockedUntil`.
   - The in-flight guard is a ref checked synchronously at the top of `send()`, so a double Enter posts once before React re-renders. Do not rely only on `disabled` state.
   - Keep the textarea enabled while sending (so focus is not lost and typing continues). Block only the second send. Clear the draft only when the call succeeds, and only if the draft equals the value that was sent. If the user kept typing during the call, keep the newer text (or compare and strip the sent prefix; the simpler rule is: clear when unchanged, otherwise keep).
   - On failure keep the draft and show `apiErrorMessage(code)` in `role="alert"` under the field. 422 `invalid_message` and 429 map to the existing copy.
   - On 429 set `lockedUntil = now + retryAfterS * 1000`. Disable Send until then and show "Try again in N s" using a coarse tick (every second via `setInterval`, cleared on unmount). Do not announce the countdown. Keep the error alert static.
   - Room change: reset draft per room. A draft for room A must not be posted to room B. Key the composer by `roomId` (`key={roomId}`) and drop any in-flight result by comparing room and epoch. Persisting a draft across a room switch is out of scope.
   - On `not_checked_in_here` (the member checked out in another tab) call `chat.refresh()` so `canPost` goes false. The composer then switches to the disabled state and the draft is kept.

4. **Plug into `useRoomChat`** (without breaking it)
   - Add two methods that reuse the existing guards (`mounted`, `epoch`, `roomId` equality):
     - `applyMessage(m)` does `commit({ ...ref.current, messages: mergeMessages(ref.current.messages, [m]) })`. It must not touch `arrival`, so the sender's own message is never announced as "N new" and never raises `newBelow`. It must not touch `deletedCursor`, because the next poll's `after` page re-sends the message and the id-dedupe handles it.
     - `post(body)` and `remove(id)` can live in `useChatPanel` instead. They call `api.post` or `api.remove`, then on ok call `chat.applyMessage`, so `useRoomChat` stays a data store. Drop a result if `mine !== epoch.current`, but keep returning the result to the caller so the draft logic still works.
   - After a successful post, call `scroll.jumpToNew()` (or add a `pinToBottom` option) so the sender sees their own message even when scrolled up. A message from another member must still not force the scroll. A post fires `useChatScroll`'s newest-id effect. `jumpToNew()` before the state commit has no effect, so call it in an effect on the posted id, or after the commit with `requestAnimationFrame`. Verify it manually.
   - Own message and `markRead`: `shouldMarkRead` can fire because a newer id exists and `atBottom` is true. That is fine and throttled. The optimistic update is harmless.
   - Poll: after a successful post or delete, call `poll.refreshNow()` once so the unread count, `deletedCursor` and other members' messages catch up. Do this only after `applyMessage`, so there is no visible flicker.
   - Add the new bits to `view` as optional props or as one `composer` object (`canPost`, `access`, draft state, handlers, `onCheckIn`) so `RoomChat` keeps working when it is absent. Do not widen the existing prop list in a way that breaks the current `RoomChat.test.tsx` `render` helper.
   - `ownMemberId` is null for a super-admin, so no row counts as own. A super-admin Admin can delete any message but cannot post.

5. **Disabled state and Check in button** (AC2)
   - Compute a pure `composerMode({ status, canPost, access, ownMemberId })` in `src/lib/chat/`: `"hidden"` while loading or on error, `"compose"` when `canPost`, `"readOnly"` for `access === "super_admin"` (read-only note, no Check in button), `"needsCheckin"` otherwise. While `me` is still unknown (`access === null`) show nothing or a neutral disabled field, not the check-in prompt, to avoid a flash.
   - The disabled composer renders the textarea with `disabled`, and also a visible text "Check in to this room to chat" (not just a placeholder), tied to the textarea with `aria-describedby`.
   - Check in button: pass `onCheckIn` and `checkInBusy` only when `flow.button.action.kind === "checkin"` (the flow offers a check-in for the shown room). Reuse `flow` itself and do not copy its logic. Expose a small `flow.checkInHere` (or reuse `flow.button.onPress`, which for that action calls `checkIn(roomId)`) so the in-panel button and the floating button share `busy` and `error`. Show `flow.button.errorCode` nearby (via `apiErrorMessage`) so a failed check-in does not fail silently. Today the floating button shows it.
   - Other action kinds: for `checkout` (checked in to another room) show the note plus "You are checked in to another room" without a button, or a plain text hint. For `openPopup`, a button that calls `onPress` (opens the popup) is acceptable. For `hidden` and `retry` show only the note. Settle this with Ming if unclear (see open questions).
   - After check-in succeeds: `myPresence.apply` runs, then `mySeatId` changes, which already triggers `poll.refreshNow()` for presence. Add the chat refresh there too: call `chatPanel.refreshNow()` in that same effect keyed on `mySeatId`, so `canPost` flips without waiting for the poll interval. Careful with the `firstRun` guard and the eslint-disable already there. Do not call it on check-out in a way that loops. A refresh on check-out is harmless and in fact wanted, because `canPost` goes false.
   - Focus: when the composer becomes enabled after the in-panel Check in press, the button disappears. Move focus to the textarea (a `focus()` in an effect when mode goes `needsCheckin` to `compose` and the button had focus). Otherwise focus falls to `body`.
   - 390 px: the composer sits under the list, outside the scroll region, with `shrink-0`. Mind the on-screen keyboard (`dvh`, not `vh`). The list's existing `max-h-[60dvh]` can leave too little room for both. Check manually.

6. **Delete with an inline two-step confirm** (AC3)
   - Pure `canDelete({ access, role, ownMemberId, message })` in `src/lib/chat/`: not already deleted, and either the author (`message.author.memberId === ownMemberId`) or Admin (including the D86 super-admin). A Manager sees no Delete on others' messages. The role must come from the existing identity source. `me()` currently returns only `memberId` and `access`, so find where the viewer's role lives (the auth/session context, which `AuthGate` provides). Do not re-derive it from token claims in UI code (R6). A UI check is only cosmetic, since the server decides with 422 `not_allowed`.
   - Row state lives in `RoomChat` or a small hook as `confirming: string | null` (one message at a time) and `deleting: string | null`. Step 1: a "Delete" button (text, not icon-only; if an icon is used give it an `aria-label` that includes context, such as "Delete message from {name}"). Step 2 replaces it inline with "Delete message?" plus "Delete" and "Cancel". Cancel and Escape return focus to that row's Delete button. Confirm focuses nothing special until the result.
   - Focus handling: on step 1 press, move focus to the Cancel button (the safe choice), not the confirm. After a successful delete the bubble turns into "Message deleted" and the Delete button is gone, so move focus to the message list region (it has `tabIndex=0`) or to the row's text. Do not let it drop to `body`. Announce through the existing polite status region ("Message deleted"). The `role="status"` `announce` region is currently fed only by arrivals, so pass a one-off text or add a second region.
   - A poll can re-render the list while confirming. Keep the confirm state keyed by message id (not index), and reset it if that message becomes deleted or leaves the list.
   - On failure keep the row, show an inline `role="alert"` with `apiErrorMessage(code)` (`not_allowed`, `not_found`: for `not_found` also drop the confirm and refresh, since the message may already be gone). Guard against a double click on the confirm with a ref, as for post.
   - Success: `applyMessage(res.message)`. If the returned message is already deleted, nothing flickers because the merge keeps the deleted copy.
   - Touch: ensure 44px hit targets (`min-h-control` is used elsewhere). The Delete button should be visible without hover (no hover-only affordance at 390 px).

7. **Tests in this repo's style** (R5)
   - Pure, Vitest, no DOM: `composerKeyAction` table (Enter, Shift+Enter, ctrl/meta/alt+Enter, `isComposing`, `keyCode 229`, other keys), `codePointCount` (emoji, combining marks, CRLF, trailing spaces that the server trims), `parseRetryAfter` (`"3"`, `"0"`, `"abc"`, a date, null, huge, negative), `composerMode`, `canDelete` (author, Admin, super-admin, Manager on another's message, already deleted, unknown `ownMemberId`).
   - `chat-api.test.ts` with the existing `fake()` fetcher: post sends POST with the JSON body and returns `message`; 429 returns `retryAfterS` from the header; 422 returns the code; a throw gives `unavailable`; a malformed 201 gives `internal`; remove uses DELETE and encodes both ids; neither retries (assert `calls.length === 1`).
   - View tests with `renderToStaticMarkup`: composer enabled (textarea, Send, counter), disabled with the "Check in to this room to chat" text plus the Check in button only when `onCheckIn` is given, super-admin read-only note without the button, Delete present for own and Admin but absent for a Manager on another's message, confirm state markup (Cancel, "Delete message?"), the deleted row shows "Message deleted" with no Delete. Extend the `render` helper with defaults so the existing tests stay valid.
   - Hook behaviour (double Enter posts once, draft kept on failure, 429 lock, draft cleared on success only when unchanged): if the repo has no hook-testing setup, put the decisions in pure reducers (`composerReducer` or a `sendGuard`) and test those. Keep the hook thin. Check what jsdom or `@testing-library` support exists before assuming it.
   - CheckinPage or CheckinView test: only if the existing `CheckinView.test.tsx` already composes the panel. Do not add heavy tests there.
   - Copy: add strings to `src/ui/copy/chat.ts` (D36) and assert on the copy objects in tests, not literals, as the existing tests do.

## Risks

- A late 401/403 on POST repeats a write (R7). This is safe only while the route handlers keep auth codes in the wrapper. Do not add `forbidden` style refusals inside `postMessage` or `deleteMessage`. Existing refusals are 404, 422 and 429, which is fine.
- An ambiguous network failure on POST (`unavailable`) may leave a stored message while the draft is kept, so a user retry can duplicate it. No client dedupe key exists and the server API cannot change (out of scope). Accept it and note it in the PR.
- Safari IME: Enter that commits a composition arrives after `compositionend` with `isComposing === false`. Rely on the `keyCode 229` check and the short post-`compositionend` flag, or an IME user will send half-typed text (AC4).
- `applyMessage` touching `arrival` or the scroll effect: this causes a "new messages" announcement for the sender's own post, or a jump while reading. Keep it out of `arrival`, and test `newBelow` does not flash.
- Counter and server disagreement: the client must count after the same normalization (CRLF, NFC, trim) as `normalizeChatBody`, otherwise Send is enabled and gets a 422, or is disabled when it would succeed. Better to import a shared helper from `src/lib/` than to duplicate. The server file lives in `src/lib/validate/chat.ts`, so the UI can import `normalizeChatBody` and `CHAT_LIMITS` directly (lib is allowed for ui under R1). The client then gets the same `empty`, `too_long` and `invalid_char` verdicts. Use it for the counter and Send enable, rather than a second implementation.
- Focus loss when the in-panel Check in button unmounts, and after delete confirm, are easy to miss and invisible in static-markup tests. They need the manual pass.
- Both panels stay mounted (hidden) in `CheckinSidePanel`. A composer in a hidden panel must not keep a timer running, and its lock countdown interval should stop when the panel is hidden or unmounted.
- Changing `ChatResult` to carry `retryAfterS` touches `useRoomChat` and `chat-api` callers that read `r.code`. This is additive, so it is safe, but type-check them.
- `useChatPanel` grows, and `RoomChat.tsx` is already about 185 lines. Put the composer and the delete confirm into their own components (`ChatComposer.tsx`, a `MessageActions` piece) and keep `RoomChat` as the layout, to stay readable and testable.

## Open questions

- Which role source should the UI use for "Admin" (the auth context, a field on `/api/me`)? `chat-api.me()` today returns only `memberId` and `access`. Is adding `role` there acceptable (client parse only, the API already returns it?), or should `useChatPanel` read the role from the existing auth context?
- For the disabled state when `flow.button.action.kind` is `checkout` (checked in to another room), `openPopup`, `hidden` or `retry`: show the Check in button only for `checkin`, or also open the popup for `openPopup`? The ticket says "when the check-in flow offers one", so the plan proposes `checkin` plus `openPopup`, and no button otherwise.
- Draft persistence when switching rooms: drop it (proposed) or keep it per room?
- Should a successful post scroll to the bottom unconditionally (proposed) or only when the reader was already near it?
- Counter visibility: always, or only from about 400 code points? At 390 px the proposal is the latter.
- Do you want a one-line plan note accepting the duplicate-post risk on an ambiguous network failure, given there is no idempotency key and no server change is allowed?

Files read: `/home/user/simap/src/ui/checkin/chat-api.ts`, `RoomChat.tsx`, `useRoomChat.ts`, `useChatPanel.ts`, `useChatScroll.ts`, `CheckinSidePanel.tsx`, `CheckinPage.tsx`, `useCheckinFlow.ts`, `/home/user/simap/src/lib/checkin-popup.ts`, `/home/user/simap/src/lib/chat/merge.ts`, `rate.ts`, `/home/user/simap/src/lib/validate/chat.ts`, `/home/user/simap/src/ui/copy/chat.ts`, `/home/user/simap/src/ui/copy/api.ts`, and the chat route files under `/home/user/simap/src/app/api/rooms/[id]/chat/`.
