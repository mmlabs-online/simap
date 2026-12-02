**Findings** (from the merged code)
- `ChatComposer.tsx` is a controlled textarea (`field-sizing-content`, max 6 lines) in a `<form>`. Its row is `flex items-end` with the Send button. `onKeyDown` goes straight to `composerKeyAction`, and IME state is tracked by the `composing` ref plus `isComposing`, with a `setTimeout(0)` clear on compositionend for Safari. The error `<p role="alert">` sits below the row, and the counter is `aria-hidden`.
- `src/lib/chat/mentions.ts` has only the slice 1 pieces: `MENTION_LIMITS`, `MentionRange`, `mentionSegments` and `mentionsMember`. The server check (`validate/chat.ts:46-65`) wants the range to start at "@" and be at least 2 code points, with no overlap, at most 5 distinct members and at most 20 ranges.
- `apiErrorMessage` already maps `invalid_mention` ("not an active member of this organization") and `too_many_mentions` ("at most 5 members"). `chatCopy` has no autocomplete strings yet.
- The composer renders inside the check-in side panel. It is narrower than the viewport on desktop and full width at 390 px. The popup must not rely on `overflow: visible` ancestors (see Risks).

**Recommendations**

*Layout*
1. Render the listbox `absolute bottom-full inset-x-0 mb-1` inside a `relative` wrapper around the textarea row. It is as wide as the field row, never wider than the panel, and sits above the field. This matches the ticket and avoids the on-screen keyboard at 390 px.
2. Use `max-h` of about 4 rows (4 × 44 px = 176 px) with `overflow-y-auto`. The cap is 8 results, so there is never a long list. Use `z-` above the message list and give the popup `bg-surface`, `border-border`, `rounded-lg` and a shadow, like the existing field.
3. Each row is `min-h-11` (44 px) and holds `ChatAvatar` (small), the display name (`truncate`) and no secondary line. Do not show a tier, email or seat, since the endpoint returns none. Set `role="option"`, `id` and `aria-selected`. The active row gets a `bg-` tint plus a non-colour cue, such as a left bar, for contrast.
4. Because the textarea grows upward, the popup must follow its top edge. Anchoring to the row wrapper rather than to the caret achieves this. Do not try caret-following positioning, which is out of scope and fragile on mobile.

*Combobox semantics*
5. Put `role="combobox"`, `aria-expanded`, `aria-controls` (the listbox id), `aria-autocomplete="list"` and `aria-activedescendant` on the textarea. Keep DOM focus in the textarea. Add a polite `role="status"` sr-only line with the result count ("3 members, use up and down arrows") and use the same live region for the empty and error states. Do not use `role="alert"` for these.

*Keyboard*
6. Put the open-popup branch before `composerKeyAction`. While open:
   - ArrowUp/ArrowDown move the active row and wrap.
   - Enter and Tab pick the active row. If the list is loading or empty, Enter does nothing, and `preventDefault` is called so the message is never sent. Tab on an empty or loading list should close it and let focus move normally.
   - Esc closes and calls `stopPropagation`, so a surrounding panel does not close on the same keypress.
   - Skip every one of these when `composing.current`, `isComposing` or `keyCode === 229`. Typing "@" during a Telex composition then neither opens nor picks.
7. Recompute the query from `selectionStart` on `onChange`, `onSelect` and `onKeyUp` (for the arrow keys Left and Right), not only on typing. Close the popup when the caret leaves the `@query`, when it meets whitespace, or when the textarea blurs. Delay the blur close, or ignore blur while the pointer is down on a row, so tapping a row still works.
8. After a pick, insert `@Name ` with a trailing space, put the caret after it, and close the popup. Do not reopen it until the next "@" or character typed.
9. Do not let ArrowUp and ArrowDown in a closed popup change behaviour, so multi-line navigation is untouched.

*Touch*
10. Use `onPointerDown` + `preventDefault` on rows, as the ticket says. Pick on pointerdown, not click, and ignore a pointer whose movement shows a scroll. Otherwise the list cannot be scrolled by touch. Rows 44 px; no hover-only affordance.
11. Set `enterKeyHint` to "send" when closed and "enter" while open, if cheap. At minimum the mobile Enter key must pick while open.

*Data fetch*
12. Debounce about 150 ms and use an AbortController or a sequence counter so a slow response for an old query never replaces a newer one. Cache the empty-`q` result per panel so a bare "@" opens instantly. For a bare "@" show the first 8 alphabetically. After the pick the popup closes. Send the request only after the "@" sits at the start of the text or after whitespace.

*States and copy* (add to `src/ui/copy/chat.ts`)
- `mentionListLabel: "Suggested members"` (listbox `aria-label`).
- `mentionLoading: "Searching members"`. Show it only after about 300 ms, and keep the previous results until then to avoid flicker.
- `mentionEmpty: "No matching members"`. Show it as a non-option row, `role="presentation"`, inside the popup so users see why nothing is listed. It closes on the next non-matching character after two or more characters.
- `mentionError: "Members could not be loaded."`, with no retry button. Typing again retries. The popup is a status row only, and the composer and Send stay fully usable.
- `mentionCountSr: (n) => `${n} ${n === 1 ? "member" : "members"} found`` plus the hint "Use up and down arrows, Enter to choose".
- The `mentionsYou` string already exists, so no change.
- Keep the 5-distinct limit as an inline hint only if the user picks a sixth. Do not block the pick, because `too_many_mentions` is the server refusal. Better: after the fifth distinct pick, show `mentionLimit: "You can mention up to 5 members per message."` in the polite status and in the popup, and refuse to insert a sixth. That avoids the 422 in normal use.

*Send path*
13. `buildMentionPost` should: NFC and trim the draft the way the server does, then for each pick find its inserted `@Name` in the normalised body by code points. Prefer an exact match at the recorded position, then fall back to the next unconsumed occurrence. It must drop a pick whose `@Name` is gone or whose trailing character changed, and it must emit no range after the 20th.
14. A name that is a prefix of another ("@Ann" and "@Anna") must not mis-attach. Match the full "@Name" followed by whitespace or the end of the body, and require non-overlap.
15. Keep `picks` in `useChatComposer` as state alongside the draft. Clear it on room change and on a successful send, and keep it on failure, including 422, which shows `apiErrorMessage` through the existing `errorCode` slot.
16. Display names containing "@" or leading and trailing spaces need tests. Names with emoji need code-point range tests.

**Risks**
- An ancestor with `overflow-hidden` in `RoomChat.tsx` or the panel shell would clip an `absolute bottom-full` popup. Check this before building. If clipped, render the popup inside the composer container with the list column given a bottom padding, or use a portal.
- Android Gboard reports `keyCode` 229 and fires composition events for every plain-text word, which can swallow ArrowUp/ArrowDown and Enter. Test on a real Android device and not only on the Telex layout. Do not close the popup on compositionend.
- Focus and blur ordering on iOS Safari: blur can fire before pointerdown unless `preventDefault` is on the row's pointerdown. Check this explicitly.
- The typed query is sent to the server, so debounce and abort matter for rate. `GET /api/chat/mentionable` should be covered by the existing auth wrapper and R7 ordering. It writes nothing, so a 401/403 is safe.
- Screen readers may announce results twice if both `aria-activedescendant` and a live region speak. Keep the live region to the count only.
- A name change between pick and send is fine, because the server stores ids and renders current names. The posted body still has the old typed `@Name`, though, which is the same as plain text drift. Mention this once in the test plan.

**Open questions**
1. Should "@" inside a word (an email like "a@b") never open the popup? I recommend no popup: the "@" must follow the start of the text or whitespace, as the ticket states.
2. When two members have identical display names, should rows add a disambiguator? The endpoint returns no secondary field. I recommend accepting it for v1. The member id is what is stored, so correctness is unaffected, but the user cannot tell the two rows apart. Raise it with Ming if duplicates are likely.
3. Should the pick cap at 5 distinct members be enforced in the UI (my recommendation) or left to the server 422?
4. Should the viewer's own name appear in the list? D106 allows it and it never notifies. I recommend leaving it in, since filtering would need an extra query parameter.
