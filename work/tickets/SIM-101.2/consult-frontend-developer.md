## Findings (merged code, what is new for SIM-101.2)

1. Server contract already accepts what slice 2 sends.
   - `parseChatPost` takes an optional `mentions: {memberId,start,end}[]`, max 20, with exact keys. `checkChatMentions` runs against the NFC-normalised, trimmed body and checks only three things: more than 5 distinct ids gives `too_many_mentions`, and a range that is out of bounds, shorter than 2 or overlapping gives `invalid_mention`. A range whose first code point is not `@` also gives `invalid_mention`. It does NOT check that the text equals the member's name, so the client alone guarantees the range matches the name. `postMessage` then checks that the ids are active members of the org, with one `invalid_mention` code for unknown, other-org and deactivated.
   - The 422 codes already have copy in `src/ui/copy/api.ts:90-91`, and `src/lib/api/error.ts:80-81` already lists them. No new error copy is needed.
2. Client plumbing carries no mentions yet.
   - `chat-api.post(roomId, body)` sends only `{ body }`.
   - `useChatPanel.post(id, body)` forwards `(id, body)`.
   - `useChatComposer`'s `post` type is `(roomId, body)`, and `send` reads `draftRef.current`.
   - `useChatComposer` is the only place that can hold the picks. `ChatComposer` is controlled (`draft`, `setDraft`) and has no pick state.
3. `src/lib/chat/mentions.ts` already has `MentionRange`, `MENTION_LIMITS` and `mentionSegments`, but no `@query` extraction and no `buildMentionPost`. `prepareChatBody` (CRLF to LF, NFC, trim) in `src/lib/validate/chat.ts` is the normaliser to reuse. It is `lib`, so `lib/chat` may import it, as `composer.ts` already does.
4. `src/lib/search/fold.ts` (`foldText`, `foldSql`) is the fold to use on both sides. `escapeLike` is in `src/lib/members/search.ts` and the pattern is at `src/server/members/manage.ts:171-174`. The `members` columns are `display_name`, `pixel_look`, `photo_drive_file_id` (`has_photo` is `photo_drive_file_id is not null`), `photo_version` and `status`. `parsePixelLook` is in `src/server/chat/chat.ts`; reuse it for the DTO.
5. `ChatComposer` key handling is a single `composerKeyAction` call. `composing` is a ref, and its reset is delayed by `setTimeout 0` for Safari. The field is a `field-sizing-content` textarea inside a `<form>` whose `onSubmit` also sends. The Send button is `type=submit`. That matters for the pointer rules below.
6. Photos.
   - `CheckinPage.tsx:214-222` builds photo refs from `chatPhotoRefs(messages, extra)` and `useMemberPhotos`. `photoUrl(ref)` returns a blob URL, or null while it loads.
   - `ChatComposer` has no access to `photoUrl` or `atlas`. They must come in as props.
   - `RoomChat` already receives `photoUrl` and an atlas, so use the same source.

## Recommendations

**Endpoint `GET /api/chat/mentionable?q=`** (AC4)
- Route file `src/app/api/chat/mentionable/route.ts`, `withAuth(..., { tier: "user" })`, `Cache-Control: no-store`, `dynamic = "force-dynamic"`. It is read-only, so R7 is trivial.
- Validator in `src/lib/validate/` (for example `chat-query.ts`). `q` is optional and trimmed, NFC-normalised and capped at about 50 code points. A longer or non-string value gives 400 `invalid_request`, not a silent truncation. An empty `q` is valid and returns the first 8 alphabetically (shown right after typing a bare `@`).
- Server function in `src/server/chat/mentionable.ts` (`import "server-only"`), using `orgQuery` with `members.org_id = $1 and status = 'active'`. Select only `id, display_name, pixel_look, has_photo, photo_version`.
- Match only on `foldSql("display_name") like pattern`, with `escapeLike(foldText(q))`.
- Contains-match (`%q%`) is better than prefix-only, since people type a surname or a given name. Order by `(foldSql(display_name) like 'q%') desc, lower(display_name), id limit 8`.
- Use a different lowercase fold for sort and prefix tests than the raw `lower()`, so "Đ" and "D" behave consistently. Reuse `foldSql` for the prefix test too.
- Include the caller; spec allows self-mention. A super-admin with no member row still gets the list; it is harmless and the composer is read-only for them anyway.
- Response shape `{ members: [{ id, displayName, pixelLook, hasPhoto, photoVersion }] }`. Add the type to `src/lib/chat/types.ts`, since both route and client import it.
- Do not add or reuse a generic members mapper. `manage.ts` rows carry seat and device data, and a dedicated select keeps AC4 provable.
- DB test in `chat.db.test.ts` or a new one: another org's member, a deactivated member, no `email`, `seat`, `device` or `employeeCode` keys in the JSON, case/diacritic match ("do" finds "Đỗ"), prefix first, cap 8, `%` and `_` in `q` treated literally.
- Route test for 401 without a token and 400 for an oversized `q`.

**Pure helpers in `src/lib/chat/mentions.ts`**
- `activeMentionQuery(text, caret, composing?)` returns `{ start, query } | null`.
  - Scan back from the caret over characters that are not whitespace and not `@`, to an `@` that is at index 0 or preceded by whitespace.
  - Return null if there is whitespace in between, if the caret is at the position before the `@`, or if the query is longer than the cap.
  - Count in UTF-16 indices for the textarea's `selectionStart`, and convert to code points only inside `buildMentionPost`.
  - Do not allow `\n` in the query.
- `buildMentionPost(draft, picks)` with `picks: { memberId, text }[]` where `text` is `"@" + displayName.normalize("NFC")` as inserted (the stored form must equal what was inserted).
  - Compute `body = prepareChatBody(draft)` first, then find each pick in `body`. Never reuse offsets recorded at pick time. NFC, trim and any edit before the pick all move them.
  - An occurrence counts only when the character before it is start or whitespace and the character after it is end, whitespace or punctuation, not a letter/digit/mark (`\p{L}\p{N}\p{M}`). This is what drops "@Ann" inside "@Annabel" and "x@Anna". It is also what makes "editing over a mention" drop silently.
  - Assign occurrences greedily left to right, longest pick text first, so overlapping names like "Ann" and "Anna Le" cannot claim the same span. The same member picked twice must claim two distinct occurrences, and a pick with no free occurrence is dropped.
  - Emit `start`/`end` in code points: `[...body.slice(0, idx)].length`. Never use UTF-16 offsets (emoji before the mention is the AC2 case).
  - Cap output to 20 ranges and 5 distinct members. If more than 5 distinct remain, keep them all and let the server answer `too_many_mentions` (AC5 needs that message to appear). Better: block the pick UI side at the 6th distinct member with the same `apiErrorMessage("too_many_mentions")` hint, but still send what is there if the user insists.
  - Return `{ body?: no, mentions: MentionRange[] }`. The caller sends the raw draft (server normalises the same way) plus ranges, or sends the prepared body. Prefer sending `prepared` so client and server agree by construction. `normalizeChatBody` is idempotent, so a prepared body is safe.
- Insert helper `applyPick(text, caret, q, name)` returns `{ text, caret }`: replace `@query` with `@Name ` (trailing space), caret after the space. Keep it pure for tests.
- Tests: query extraction (start, after space, after newline, mid-word `a@b`, caret inside, IME flag), `buildMentionPost` (emoji before, NFD name versus NFC body, leading space trimmed, edited name dropped, `@Ann` vs `@Anna`, duplicate pick, two members with the same name, 6 distinct).

**`useChatComposer` / chat-api**
- `chat-api.post(roomId, body, mentions: MentionRange[] = [])`. Send `{ body, mentions }` only when `mentions.length > 0`, so the old shape is unchanged for plain messages. Add `chat-api.mentionable(q, signal?)` returning `ChatResult<MentionableMember[]>`, with the same `call`/`fail` pattern and a shape check in the reader.
- `useChatPanel.post(id, body, mentions)` forwards it. Update the `post` type in `useChatComposer`.
- Picks state lives in `useChatComposer`, in a ref plus a state value (like `draftRef`):
  - `picks`, `addPick`, reset to `[]` in the room-change effect.
  - Cleared on a successful send together with the draft (`draftAfterSend`). Keep on failure (AC5).
  - In `send`, compute `buildMentionPost(draftRef.current, picksRef.current)` and send those mentions. If `draftAfterSend` leaves non-empty text because the user typed during the send, the picks are filtered at the next send by the same drift logic, so no extra bookkeeping is needed. Clearing the picks on success is still right, because the leftover text belongs to a new message.
  - Mind R7 comment on `post`: a re-sent POST on 401/403 is safe, no change.
- Expose `addPick` and the picks-independent `mentionable` fetcher in the composer props. Keep `ChatComposer` pure and prop-driven so its test does not need the network: add props `mentionSearch?: (q: string, signal: AbortSignal) => Promise<ChatResult<MentionableMember[]>>`, `onPick?: (m) => void`, `photoUrl?`, `atlas?`.

**`ChatComposer` UI**
- Combobox semantics on the textarea:
  - `role="combobox"`, `aria-autocomplete="list"`, `aria-expanded`, `aria-controls={listId}` and `aria-activedescendant={optionId}` only while open. Focus stays in the textarea.
  - The listbox is `role="listbox"` with a label (copy), options `role="option"` with `aria-selected`. Place it above the field, absolutely positioned inside a `relative` wrapper, `max-h` with scroll, and ensure it is not clipped by the panel (`overflow-hidden` ancestors). Verify at 390 px.
  - A polite `role="status"` live region for "N matches" / "No members found". The existing `role="status"` sr-only paragraph is for the over-limit note, so use a separate element.
- Key handling runs before `composerKeyAction`, and only when open: ArrowDown/Up wrap and `preventDefault`. Enter and Tab pick and `preventDefault`. Esc closes (and `stopPropagation` so a parent panel or dialog does not also close). Keep the existing IME guard: if `e.nativeEvent.isComposing || keyCode === 229 || composing.current`, do nothing and do not open the list. Also close on blur, caret move out of the token (`onSelect` or `onKeyUp` and `onClick` recompute), room change and send.
- Shift+Enter while open: let it close the list and insert a newline (the active query is then gone anyway).
- The open list with no results: show "No members found" and let Enter fall through to send? Safer rule: Enter picks only when there is an active option; with zero results the list shows the empty message and Enter sends as normal. State this rule in the AC test, since AC1 says "Enter sends only when the list is closed". Define "closed" as no rendered options. An empty-but-visible message should not trap Enter.
- Touch: option `onPointerDown={(e) => { e.preventDefault(); pick(m); }}`, which keeps the textarea focused so the mobile keyboard stays up. Do not rely on `onClick`. Rows `min-h-11` (44 px). The `ChatAvatar` is 32 px, so pass the existing avatar and keep the name text `truncate`.
- Do not make the options `<button>` elements inside the `<form>`. A default-type button submits the form. Use `div role="option"`.
- Debounce the fetch (about 120-150 ms), abort the previous request with `AbortController` or ignore results by sequence number. Drop results if the query changed or the list was closed. Keep the last successful list while a refetch runs to avoid flicker, but not across room change. Treat a failure as a closed list, no error banner (a mention is optional); never let it replace the send error shown by `shownError`.
- Disable all of it when `disabledMode` or `left !== null` is irrelevant, but do not open when `mode !== "compose"`.
- `needsCheckin` mode: textarea is disabled, so nothing opens.
- After a pick, set the draft via `setDraft` and restore the caret in a `requestAnimationFrame` or layout effect (`field.current.setSelectionRange`), or the caret jumps to the end for a mid-text pick.
- Copy in `src/ui/copy/chat.ts` (D36): listbox label, empty text, match count, and a "limit reached" hint if you block the 6th distinct member.

## Risks
- Offset drift is the main correctness risk. If any offset is stored at pick time instead of being searched at send time, trim, NFC or an edit before the mention produces `invalid_mention` or a wrong highlight, and the server will not notice a wrong but `@`-starting range.
- Same display names for two members. The list shows identical rows and the highlight resolves by id, so the user may mention the wrong person without noticing. Email cannot be shown (AC4). Mitigation options in Open questions.
- A mention range can land inside a longer typed word if the boundary check is skipped. The server will accept it.
- The Enter trap: if the list stays open with zero results, the user cannot send. Close on "no options" for key purposes.
- Stale async results re-opening a list after the user moved on, or after a room change. Use the sequence guard and abort.
- Pointer handling: `preventDefault` on `pointerdown` also stops the textarea blur but, on some mobile browsers, the follow-up click still fires on whatever is under the finger after the list closes. Verify that tapping a row does not also tap the Send button below.
- Per-keystroke requests: debounce and cap `q`. Check whether `withAuth` has any rate limit that a fast typist could hit.
- `getPool()` null returns 503. Handle `unavailable` as a closed list.
- Slice size: endpoint, helpers, composer, plumbing and tests is about M. If it grows, the endpoint plus helpers can ship first and the UI second, but that is not necessary.

## Open questions
1. Duplicate display names. Keep the list as is (default), or add a muted second line, for example the member's seat or room? That would break AC4's "no seat data" and the "name-only" scope, so default is no, and pick order resolves by id.
2. Match rule: contains-match (my recommendation) or prefix-only? The ticket says "name-only, prefix matches first", which fits contains with prefix ranking.
3. A bare `@` at the caret: show the 8 alphabetical members, or wait for one letter? I recommend show them (the ticket says typing @ suggests members).
4. When a 6th distinct member is picked: block at pick time with a hint (recommended), or let the server refuse with `too_many_mentions`? AC5 wants the server message to display, so keep the server path tested either way.
5. Should the composer show a mention-picked member who is deactivated between pick and send? The server answers `invalid_mention`; the draft is kept, but the stale pick will keep failing until the user edits the name away. Consider dropping the picks that the server names, or advise the user via the existing message only. Default: advise only, since the message already says which kind of problem it is.
6. Self-mention in the list: kept, per spec. Confirm that no "(you)" label is wanted.

Files looked at: /home/user/simap/src/lib/chat/mentions.ts, /home/user/simap/src/lib/validate/chat.ts, /home/user/simap/src/ui/checkin/ChatComposer.tsx, /home/user/simap/src/ui/checkin/useChatComposer.ts, /home/user/simap/src/ui/checkin/useChatPanel.ts, /home/user/simap/src/ui/checkin/chat-api.ts, /home/user/simap/src/ui/checkin/ChatAvatar.tsx, /home/user/simap/src/ui/checkin/CheckinPage.tsx, /home/user/simap/src/app/api/rooms/[id]/chat/route.ts, /home/user/simap/src/server/chat/chat.ts, /home/user/simap/src/server/chat/sql.ts, /home/user/simap/src/lib/search/fold.ts, /home/user/simap/src/lib/chat/composer.ts.
