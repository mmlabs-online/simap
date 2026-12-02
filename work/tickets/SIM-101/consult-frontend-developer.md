## SIM-101 consult (frontend/UX, read-only)

### Findings
- Composer: `src/ui/checkin/ChatComposer.tsx` is a plain `<textarea>` with a controlled `draft` string; Enter-sends via `composerKeyAction` (`src/lib/chat/composer.ts`), IME composition tracked with a `composing` ref. `useChatComposer.ts` holds `draft`/`send`; `post(roomId, body)` takes only a string. Draft resets on room change.
- Rendering: `RoomChat.tsx:124` renders `<p className={BODY_CLASS}>{message.body}</p>` — single text child, height-capped, no markdown/links (PRE-08).
- `ChatMessageDto` (`src/lib/chat/types.ts`) has no `mentions` field; SQL select in `src/server/chat/sql.ts`; validator in `src/lib/validate/chat.ts`; routes `src/app/api/rooms/[id]/chat/route.ts`.
- Spec PRE-08 *Mentions and push* (spec lines 926-930): ids stored, max 5 distinct, 422 for unknown/deactivated, render from current display names, viewer mention highlighted differently, unsend drops mentions. Mentions are the one rendered token in plain-text body.
- No active-member list exists in chat DTOs; the Online list / members API are the likely sources (not verified).

### Recommendations
1. **Wire format (AC2):** POST body becomes `{ body, mentions: [{ memberId, start, end }] }` with offsets in code points of the NFC-normalised, trimmed body (same unit as the 500-cp limit). Alternative (embed `@[uuid]` token in body) — I recommend against: it eats into the 500 limit, breaks "plain text", and complicates the counter. Validator (`src/lib/validate/chat.ts`): ranges in bounds, non-overlapping, ids uuid, ≤5 distinct ids → else 422. Must re-map ranges if the server trims/normalises — add a unit test for that. Simpler option: store only distinct ids, no ranges, render by matching literal `@<current display name>` text — breaks on rename/duplicate names, which D106 explicitly wants to avoid. Keep ranges.
2. **Storage (R2, R6):** table `chat_message_mention(org_id, message_id, member_id, start_cp, end_cp)`, expand-only (previous image ignores it), FK on message (org-scoped) with cascade/same-tx delete on room delete; unsend (D94) deletes mention rows in the same transaction that clears body (AC4); 7-day purge must cascade. Migration README entry per SIM-081 pattern. Validate on POST inside the tx: `select id from members where org_id = $1 and id = any($2) and active` — count compare, 422 on mismatch (domain refusal, e.g. `invalid_mention`; R7: before any write, never 401/403).
3. **DTO/list:** add `mentions: { memberId, displayName, start, end }[]` to `ChatMessageDto`, joined from `members` for *current* display name at read time; `[]` for deleted messages. Deactivated member: still render with their name as mention (decide with Ming). Avoid N+1 — aggregate in the same query (`jsonb_agg`). `lib/chat/merge.ts` / poll merge must carry the new field.
4. **Rendering (AC3):** pure helper `src/lib/chat/mentions.ts` that splits body by code-point ranges into text/mention segments; `RoomChat` maps segments to `<span>`s. Viewer-mention gets a distinct style not by colour alone (bold weight + background + `sr-only` "mentions you" prefix or `aria-label`). Also mark the whole bubble for the viewer (e.g. left accent) — AC3 says "visibly marked" and Scope says the message is marked. Still no links, no `dangerouslySetInnerHTML`. Viewer's member id must reach `RoomChat` (check existing props).
5. **Autocomplete (AC1):** ARIA combobox-with-listbox pattern preferred: textarea `role="combobox"`, `aria-expanded`, `aria-controls`, `aria-activedescendant`; popup `role="listbox"` with `role="option"` rows (avatar via existing `ChatAvatar` + name). Trigger on `@` at start or after whitespace; filter prefix + substring on display name, case- and diacritic-insensitive (Vietnamese names); cap ~6-8. Keys: ArrowUp/Down, Enter/Tab pick, Esc close — **while open, Enter must pick and NOT send**: change `onKeyDown` so the popup handler runs before `composerKeyAction`; honour the IME `composing` guard. Touch: `onPointerDown` + `preventDefault` on options so the textarea keeps focus; ≥44px tap targets. Selecting inserts `@Name ` and records a pending mention. Draft state: composer currently only a string — keep `mentions` alongside as ranges and shift/drop on edit; simplest robust approach: recompute validity at send time (keep only mentions whose text at the range still equals `@<name>`; silently drop others), so typing over a mention degrades to plain text. `useChatComposer`'s `post` signature, `draftAfterSend`, and room-change reset all need to carry mentions. Plain-text highlighting inside a textarea isn't possible — don't overlay a mirror div; highlight only in the sent message. Member list: one org-scoped fetch, cached per session, filtered client-side; check whether an existing endpoint (members directory) already returns active members with photos; if not, a small one (api route is the only entry into server, R1).
6. **Copy/tests:** strings in `src/ui/copy/chat.ts` (listbox label, "mentions you", 422 message via `apiErrorMessage`). Unit: segment splitter, validator bounds/distinct-count, offset re-map after trim/NFC, composer key handling with popup open. DB tests: unknown/deactivated/cross-org id refused with no write, mention rows dropped on unsend, purge. Existing `ChatComposer.test.tsx` and `RoomChat.test.tsx` need updates.

### Risks
- High path (migration) → plan approval required.
- Offset drift between client and server (trim, NFC, CRLF, emoji/ZWJ) — use code points consistently and test.
- Enter-handling regression (popup must not send; IME composition).
- Mobile virtual keyboard covering the popup; open the popup upward (composer is at the bottom).
- Leaking member data: autocomplete list must be org-scoped, active only, no email.
- SIM-102.1 depends on this storage shape — keep mention ids queryable by `message_id`.
- Merge/poll paths (`merge.ts`, `useChatPoll`) dropping the new field if not updated.
- Rename makes stored ranges refer to the text the author typed; rendering uses current display name, so the rendered text differs in length from the range — render the segment as the replaced token (`@` + current name), not slice the original text.

### Open questions
1. Mention of a member deactivated after posting: render normally or as plain text?
2. Should viewer-mention marking apply to already-read messages too, or only unread?
3. Is a self-mention highlighted as "viewer"? (D106 allows it; proposed: yes.)
4. Should the suggestion list rank the room's checked-in members first? (Optional UX; ticket silent.)
5. Is there already a members endpoint usable for autocomplete, or does the plan include a new one? (I didn't verify.)

Files: /home/user/simap/src/ui/checkin/ChatComposer.tsx, /home/user/simap/src/ui/checkin/useChatComposer.ts, /home/user/simap/src/ui/checkin/RoomChat.tsx, /home/user/simap/src/lib/chat/types.ts, /home/user/simap/src/server/chat/sql.ts, /home/user/simap/src/lib/validate/chat.ts, /home/user/simap/docs/spec-v1.md (lines 926-935).
