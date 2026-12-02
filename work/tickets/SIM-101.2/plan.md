Status: READY

# Plan — SIM-101.2: @ autocomplete in the room chat composer

> No High path in this plan (see the file table). Gate `none`. `src/server/chat/mentionable.ts` is under `src/server/`,
> so the `security-ai-generated-code-auditor` review trigger runs at REVIEW.

## Scope summary
- `docs/spec-v1.md` PRE-08 *Mentions and push* (lines 969-973): "Typing @ in the composer suggests the org's active
  members; a member of any tier may mention any active member. Mentions are stored as member ids with the message (at
  most 5 distinct per message; unknown or deactivated ids are refused with 422) and render as a highlighted @display
  name …"
- `work/decisions.md` D106: "any member may @mention any active member of the org, at most 5 distinct mentions per
  message, stored as member ids (SIM-101)". D36: UI copy in copy files; names keep Vietnamese diacritics (display,
  sort, search).
- `work/tickets/SIM-101/plan.md` → *Split proposal* (lines 254-273): the SIM-101.2 bullets (endpoint, pure helpers,
  combobox, plumbing, tests) and the default "alphabetical with prefix matches first" (no checked-in ranking).
- SIM-101 contract already merged (no change here): `parseChatPost` / `checkChatMentions` in
  `src/lib/validate/chat.ts:27-69` (ranges are code points of the NFC, trimmed body; each starts at "@", ≥ 2 code
  points, no overlap; > 5 distinct → `too_many_mentions`, else `invalid_mention`); `postMessage` refuses unknown,
  other-org or deactivated ids with 422 `invalid_mention`. Error copy exists in `src/ui/copy/api.ts:90-91`.
- "Active member" = `members.status = 'active'` (`db/migrations/20261120150000_init.sql:51`, values
  `active | deactivated`).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Typing @ plus letters lists matching active members of the org (any tier); keyboard (arrows, Enter, Tab, Esc) and touch work; Enter sends only when the list is closed. | `mentions.test.ts` › "activeMentionQuery …" cases; `mention-picker.test.ts` › "mentionKeyAction: ArrowDown/Up wrap", "Enter picks a fresh option and never sends", "Enter while pending is swallowed", "Enter with no options falls through to send", "Tab picks / falls through", "Esc closes and stops propagation", "IME composing → none"; `MentionList.test.tsx` › markup (listbox, options, `aria-selected`, `min-h-11`, no `<button>`); `ChatComposer.test.tsx` › "textarea is a combobox (closed: aria-expanded=false, no activedescendant)". Local run (`pnpm dev`, check-in view): type `@`, `@ng`, arrows, Enter, Tab, Esc; tap a row in devtools touch emulation — focus stays in the field. |
| 2 | Picking inserts `@Display name ` and the POST carries the mention with correct code-point ranges (emoji, NFC, trimmed text). | `mentions.test.ts` › "applyPick …", "buildMentionPost: emoji before the mention", "NFD draft vs NFC name", "leading whitespace trimmed", "ranges pass checkChatMentions" (round-trip through the real validator); `chat-api.test.ts` › "post sends { body, mentions } when mentions given; { body } otherwise". Local run: send `😀 @Name hi`, the message renders the highlight (SIM-101 rendering). |
| 3 | Editing over a picked mention drops it silently (sent as plain text). | `mentions.test.ts` › "buildMentionPost: edited name dropped", "`@Ann` pick does not claim `@Annabel`", "`x@Ann` not claimed", "deleted mention dropped", "duplicate pick claims two occurrences; extra pick dropped". |
| 4 | `mentionable` returns only active members of the caller's org, with no email, seat or device data. | `mentionable.db.test.ts` › "other org and deactivated excluded", "JSON keys are exactly id, displayName, pixelLook, hasPhoto, photoVersion", "diacritic/case fold (`do` finds `Đỗ`)", "prefix, then word-start, then contains; cap 8", "`%` and `_` literal"; `route.test.ts` › "401 without token", "400 on oversized / repeated q", "503 without pool", "200 shape + no-store". `pnpm test:db` in CI. |
| 5 | A refused send (422 `invalid_mention` / `too_many_mentions`) shows a clear message and keeps the draft. | `ChatComposer.test.tsx` › "422 mention codes show apiErrorMessage and keep the draft value"; `mentions.test.ts` › "picksAfterSend keeps picks on failure, clears only when the draft was cleared"; existing `sender.test.ts` (`draftAfterSend` keeps the draft on failure). Local run: pick a member, deactivate them on the Members page in another tab, Send → the `invalid_mention` message, draft and pick kept. |
| 6 | Works at 390 px; UI copy in `src/ui/copy/`. | Local run at 390 px (devtools): popup above the field, full width of the composer row, not clipped, rows ≥ 44 px, names truncate. Grep: no literal UI strings in `MentionList.tsx` / `ChatComposer.tsx` (all via `chatCopy`). |

## Ming verification after merge
- Real phone (iOS Safari and Android Chrome with Gboard) at the check-in view: tapping a suggestion keeps the
  keyboard up, scrolling the list by touch does not pick, a tap on a row never also triggers Send or a message row.
- IME: Vietnamese Telex (macOS/iOS composition) typing does not open or pick during composition; after the
  composition commits the list opens for the token.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/app/api/chat/mentionable/route.ts` | new: `GET`, `withAuth(…, { tier: "user" })`, `dynamic = "force-dynamic"`, `Cache-Control: no-store`; 400 `invalid_request` on bad `q`; 503 `unavailable` without pool (pattern of `src/app/api/rooms/[id]/chat/route.ts:14-27`) | AC4 endpoint | No |
| `src/app/api/chat/mentionable/route.test.ts` | new: route tests (auth stub pattern of `src/app/api/rooms/[id]/chat/read/route.test.ts:1-49`, service mocked) | AC4, R5 | No |
| `src/server/chat/mentionable.ts` | new: `import "server-only"`; `listMentionable(db, scope, folded)` via `orgQuery`; dedicated select, DTO mapping with `parsePixelLook` | AC4, R6 | No |
| `src/server/chat/mentionable.db.test.ts` | new: DB tests with `@/test/db/fixtures` (`addMember`, `newOrg`), names/status set by SQL | AC4 | No |
| `src/lib/validate/chat-query.ts` | add `parseMentionableQuery(params)` + `MENTIONABLE_LIMITS` use | AC4 boundary validation | No |
| `src/lib/validate/chat-query.test.ts` | add `parseMentionableQuery` cases | R5 | No |
| `src/lib/chat/types.ts` | add `MentionableMember` (`id, displayName, pixelLook, hasPhoto, photoVersion` via `MemberPhotoDto`) and `MentionableResponse = { members: MentionableMember[] }` | shared by route, server and client | No |
| `src/lib/chat/mentions.ts` | add `MENTIONABLE_LIMITS`, `MentionPick`, `activeMentionQuery`, `applyPick`, `buildMentionPost`, `resolvedDistinct`, `canAddPick`, `picksAfterSend` | AC1-AC3, AC5 pure logic | No |
| `src/lib/chat/mentions.test.ts` | add tests for the helpers above | R5 | No |
| `src/lib/chat/mention-picker.ts` | new: pure picker state (`pickerReducer`) and `mentionKeyAction` | AC1 key handling testable without a DOM (Vitest env is `node`, `vitest.config.ts:16`) | No |
| `src/lib/chat/mention-picker.test.ts` | new | R5 | No |
| `src/ui/checkin/chat-api.ts` | `post(roomId, body, mentions = [])` (lines 119-128) sends `mentions` only when non-empty; add `mentionable(q, signal?)` with a shape-checking reader | AC2, AC4 client | No |
| `src/ui/checkin/chat-api.test.ts` | add post-body and `mentionable` reader tests | R5 | No |
| `src/ui/checkin/useChatComposer.ts` | `post` type gains `mentions` (line 18); picks ref+state, `addPick`, reset in the room effect (35-43); `send` (45-68) builds ranges with `buildMentionPost`, applies `picksAfterSend` | AC2, AC3, AC5 | No |
| `src/ui/checkin/useChatPanel.ts` | `post` (127-139) forwards `mentions`; `composer` (141-144) adds `searchMentions: api.mentionable` | plumbing | No |
| `src/ui/checkin/useMentionSuggest.ts` | new: debounce (150 ms), `AbortController` + sequence guard, empty-`q` cache, drives `pickerReducer` | AC1 data fetch | No |
| `src/ui/checkin/MentionList.tsx` | new: presentational popup (listbox / options / empty and limit hints), `ChatAvatar`, rows `min-h-11` | AC1, AC6 | No |
| `src/ui/checkin/MentionList.test.tsx` | new: static-markup tests | R5 | No |
| `src/ui/checkin/ChatComposer.tsx` | combobox attributes on the textarea, open-list key branch before `composerKeyAction` (88-102), `onSelect`/`onKeyUp`/`onClick`/`onBlur` recompute, `relative` wrapper around the row (120-153) holding `MentionList`, caret restore after a pick, a separate polite live region; new optional props `searchMentions`, `picks`, `onPick`, `mentionPhotoUrl`, `atlas` | AC1, AC2, AC6 | No |
| `src/ui/checkin/ChatComposer.test.tsx` | add combobox (closed) markup and 422 copy tests | R5 | No |
| `src/ui/checkin/CheckinPage.tsx` | pass `atlas` and `mentionPhotoUrl` (cached author photos only) to `ChatComposer` (lines 322-333) | avatars in rows | No |
| `src/ui/copy/chat.ts` | add `mentionListLabel`, `mentionEmpty`, `mentionLoading`, `mentionLimit`, `mentionCountSr(n)` | D36, AC6 | No |

## Data model / migration
None. No schema change; the query uses existing `members` columns (`id, org_id, status, display_name, pixel_look,
photo_drive_file_id, photo_version`).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/chat/mentionable` | query `q` optional: absent or `""` = all; NFC, trimmed, at most 50 code points; repeated `q`, or > 50 code points after trim → 400 | 200 `{ members: [{ id, displayName, pixelLook (PixelLook \| null), hasPhoto, photoVersion }] }`, at most 8, `Cache-Control: no-store` | 200; 400 `invalid_request`; 401/403 only from `withAuth` (R7); 503 `unavailable` | any tier (`tier: "user"`); rows scoped by the token's `org` (R6). A D86 super-admin also gets the list (harmless; its composer is read-only and never calls it). |

Match and order (server, one `orgQuery`, `m.org_id = $1 and m.status = 'active' and btrim(m.display_name) <> ''`):
`f = foldSql("m.display_name")`, `F = escapeLike(foldText(q))`; filter `f like '%F%' escape '\'`; order by
`case when f like 'F%' then 0 when (' ' || f) like '% F%' then 1 else 2 end, lower(m.display_name), m.id limit 8`.
Empty `q` → filter `'%'`, every row tier 0 → alphabetical. Select only the five fields; no join to seats, devices or
email.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/chat/mentions.test.ts` › "activeMentionQuery: `@` at start, after space, after newline → query; `a@b` → null; whitespace between `@` and caret → null; `@@x` → null; caret before `@` → null; composing → null; > 50 code points → null; non-collapsed selection → null" | AC1 |
| `mentions.test.ts` › "applyPick replaces `@query` up to the token end with `@Name ` and puts the caret after the space; no double space when the next char is whitespace; mid-text pick" | AC2 |
| `mentions.test.ts` › "buildMentionPost: emoji (incl. ZWJ) before the mention → code-point start; NFD draft vs NFC name; leading/trailing whitespace trimmed; CRLF; ranges pass `checkChatMentions(prepareChatBody(draft), ranges)`" | AC2 |
| `mentions.test.ts` › "buildMentionPost drops: edited name, deleted mention, `@Ann` inside `@Annabel`, `x@Ann`; `@Ann,` (punctuation after) kept; `@Ann Le` and `@Ann` picks do not overlap (longest first); same member picked twice claims two occurrences; extra pick with no free occurrence dropped; two members with the same name keep pick order; at most 20 ranges" | AC3 |
| `mentions.test.ts` › "canAddPick: 6th distinct refused, re-picking an existing member allowed, an edited-away pick frees a slot"; "picksAfterSend: kept on failure, cleared only when the draft was cleared" | AC5, limit default |
| `src/lib/chat/mention-picker.test.ts` › "mentionKeyAction" (ArrowDown/Up wrap; Enter picks a fresh option; Enter while pending → swallow; Enter with no options and not pending → none (send path); Shift+Enter → close without preventDefault; Tab picks fresh option, else none; Esc → close; modifiers → none; `isComposing` / keyCode 229 / composing ref → none) | AC1 |
| `mention-picker.test.ts` › "pickerReducer: query change → pending, stale results ignored (seq), result resets active to 0, Esc dismisses until the query text changes, blur/null query closes, failure closes" | AC1 |
| `src/lib/validate/chat-query.test.ts` › "parseMentionableQuery: absent/empty → ''; NFC + trim; 50 ok, 51 → field q; repeated q → field q" | AC4 |
| `src/server/chat/mentionable.db.test.ts` › "other org and deactivated excluded"; "exact JSON keys, no email/seat/device/employeeCode"; "`do` finds `Đỗ`, `AN` finds `an`"; "prefix, then word-start, then contains; alphabetical inside a tier; cap 8"; "`%` and `_` in q are literal"; "empty q → first 8 alphabetical"; "blank display name excluded" | AC4 |
| `src/app/api/chat/mentionable/route.test.ts` › "401 without token, service not called"; "400 on 51 code points and on repeated q"; "503 without pool"; "200 passes the folded q and returns `{ members }` with no-store" | AC4, R7 |
| `src/ui/checkin/chat-api.test.ts` › "post without mentions sends `{ body }`; with mentions `{ body, mentions }`"; "mentionable encodes q and rejects a bad shape as internal" | AC2, AC4 |
| `src/ui/checkin/MentionList.test.tsx` › "listbox with label, options with ids and aria-selected, rows min-h-11, no `<button>`, names truncate"; "empty hint and limit hint are not options"; "loading hint" | AC1, AC6 |
| `src/ui/checkin/ChatComposer.test.tsx` › "textarea has role=combobox, aria-autocomplete=list, aria-expanded=false, no aria-activedescendant when closed; enterKeyHint send"; "errorCode invalid_mention / too_many_mentions shows apiErrorMessage and the draft stays in the field" | AC1, AC5 |

## Approach
1. **Pure helpers** (`src/lib/chat/mentions.ts`; lib → lib only, R1):
   - `MENTIONABLE_LIMITS = { maxQuery: 50, maxResults: 8 }`.
   - `MentionPick = { memberId: string; text: string; at: number }`, where `text = "@" + displayName.normalize("NFC").trim()`
     and `at` = UTF-16 index of the inserted `@` in the draft at pick time (a tie-breaker only, never an offset).
   - `activeMentionQuery(text, selStart, selEnd, composing)`: returns `{ start, end, query } | null`, in UTF-16 indexes
     (textarea coordinates). It scans back from the caret over non-whitespace, non-`@` characters to an `@` at index 0
     or after `/\s/u`. `end` is the end of the token (next whitespace or text end), used by `applyPick`.
   - `applyPick(text, q, name)` → `{ text, caret }`: replaces `[q.start, q.end)` with `@Name` plus a trailing space,
     skipped when the next character is already whitespace. The caret goes after the space.
   - `buildMentionPost(draft, picks)` → `{ mentions: MentionRange[], kept: MentionPick[] }`. Steps:
     - `body = prepareChatBody(draft)` (`src/lib/validate/chat.ts:85`).
     - Valid occurrences of each pick text: the character before is start or whitespace, and the character after is
       end or not `[\p{L}\p{N}\p{M}]`.
     - Process texts longest first. Within a text, sort picks by `at` and give them the free, non-overlapping
       occurrences left to right. Unmatched picks are dropped.
     - Convert to code points (`[...body.slice(0, i)].length`), sort by start, cap at 20 ranges.
     - Offsets are never stored at pick time (consult-frontend Risk 1).
   - `resolvedDistinct`, `canAddPick(draft, picks, memberId)` (false when 5 distinct already resolve and the id is new).
     `picksAfterSend({ ok, draftCleared, picks })`.
2. **Picker state** (`src/lib/chat/mention-picker.ts`):
   - `pickerReducer` with state `{ query, seq, pending, options, forQuery, active, dismissed, empty, limit }` and
     actions `query`, `result`, `fail`, `move`, `dismiss`, `close`, `limit`.
   - `mentionKeyAction(key info, { hasFreshOptions, pending })` → `next | prev | pick | swallow | close | closeNewline | none`.
   - "Open" (for AC1 "Enter sends only when the list is closed") = at least one option for the current query.
   - While a fetch for the current query is pending, Enter is swallowed. This prevents both an accidental send and a
     pick of a stale row.
   - With zero results the list counts as closed: Enter sends, and only the empty hint shows.
3. **Server** (`src/server/chat/mentionable.ts`, `import "server-only"`):
   - One `orgQuery` as in *API contract*, using `foldSql` / `foldText` (`src/lib/search/fold.ts`) and `escapeLike`
     (`src/lib/members/search.ts:2`), the same pattern as `src/server/members/manage.ts:170-174`.
   - Maps rows with `parsePixelLook` (`src/lib/sprites/pixel-look.ts:27`).
   - R6: `m.org_id = $1` from `ctx.scope`; no role lookups are needed.
4. **Validator + route**:
   - `parseMentionableQuery` sits in `src/lib/validate/chat-query.ts`, on the `get()` pattern of `parseChatListQuery`.
   - The route is read-only. Auth codes come only from `withAuth` (R7). Errors use the one shape via `apiError`.
5. **Client API / plumbing**:
   - `chat-api.post(roomId, body, mentions = [])`.
   - `chat-api.mentionable(q, signal)` → `ChatResult<MentionableMember[]>`. The reader checks that `members` is an
     array of objects with string `id` and `displayName`.
   - `useChatPanel.post(id, body, mentions)`. `composer.searchMentions = api.mentionable`.
   - `useChatComposer`:
     - Holds `picksRef` and `picks` state, and `addPick(p)`. `addPick` keeps only the picks that still resolve
       against `draftRef.current`, plus `p`.
     - Resets picks to `[]` in the room effect.
     - `send` sends the raw `sent` draft (the server normalises it the same way) with
       `buildMentionPost(sent, picksRef.current).mentions`.
     - After the result, applies `picksAfterSend`. 422 codes flow through the existing `errorCode` and
       `apiErrorMessage`, and the draft is kept by `draftAfterSend`.
6. **UI**:
   - `useMentionSuggest(search, query)`:
     - 150 ms debounce. Aborts the previous request, and a sequence guard drops stale results.
     - Caches the empty-`q` result per mount, so a bare `@` opens at once.
     - A failure closes the list silently and never touches `errorCode`.
   - `ChatComposer`:
     - The textarea gets `role="combobox"`, `aria-autocomplete="list"`, `aria-expanded`, and `aria-controls` /
       `aria-activedescendant` only while open. `enterKeyHint` is "enter" while open, "send" otherwise.
     - Keydown runs `mentionKeyAction` first, then `composerKeyAction`. Esc calls `preventDefault` +
       `stopPropagation`.
     - The query is recomputed on `onChange`, `onSelect`, `onKeyUp` and `onClick`, and after the Safari
       `compositionend` timeout (line 138).
     - Blur closes the list.
     - Nothing opens unless `mode === "compose"`. The `needsCheckin` field is disabled anyway.
   - Pick flow:
     - `canAddPick` false → dispatch `limit`, which shows `mentionLimit` in the popup and the live region.
     - Otherwise: `applyPick` → `setDraft` → `onPick` → restore the caret with `setSelectionRange` in a layout effect.
   - `MentionList`:
     - `absolute bottom-full inset-x-0 mb-1` inside a `relative` wrapper around the field row.
     - `max-h-44 overflow-y-auto`, `bg-surface border border-border rounded-lg shadow`, `z-10`.
     - Options are `div role="option"` (no `<button>` inside the form), `min-h-11`, `ChatAvatar` plus a `truncate`
       name. The active row gets a tint and a left bar.
     - `onPointerDown={e => e.preventDefault()}` keeps focus and the keyboard up. The pick happens on `onClick`, so a
       touch scroll of the list does not pick, and the click lands on the still-mounted row.
   - A separate `role="status"` sr-only line gives the count, empty or limit text. The existing line 195 status stays
     for the over-limit note.
7. **Photos**: `CheckinPage` passes `mentionPhotoUrl = (id) => chatPhotos.byId.get(id) ? photoUrl(that ref) : null`
   and `atlas`. Only photos already cached for message authors or the occupant show. Other rows show the pixel head
   (`ChatAvatar` fallback), with `pixelLook ?? derivedChoice(id)` as in `RoomChat.tsx:108`. No new photo requests per
   keystroke.
8. Run the Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. Also run
   `pnpm test:db` locally if a DB is available (CI runs it).

Rules: R1 (route → server/lib; ui → lib only, server types not imported in ui; `check:layers`), R3 (no new env), R4,
R5 (tests above), R6 (org-scoped `orgQuery`), R7 (read-only route; no auth codes outside `withAuth`), D36 (copy).

## Specialist input used
- consult-frontend-developer:
  - Adopted:
    - The endpoint shape, `foldSql` + `escapeLike`, contains-match with prefix first, a dedicated select, and 400 for
      an oversized `q`.
    - Search-at-send-time with boundary checks and longest first; code-point conversion only in `buildMentionPost`.
    - `post` sends `mentions` only when non-empty. Picks live in `useChatComposer`.
    - No `<button>` options. Debounce, abort and a sequence guard. Failure = closed with no banner. Caret restore.
  - Adapted:
    - "Prefix first" became three tiers (whole-name prefix, word-start, contains). Vietnamese given names come last,
      so `@Anh` should rank "Nguyễn Văn Anh" above "Thanh".
    - Picks are cleared after success only when the draft was cleared, so text typed during the send keeps its picks.
  - Rejected:
    - Pick on `pointerdown`. Pick on `click` with a `pointerdown` `preventDefault` instead, because the UX consult
      notes that a list picked on pointerdown cannot be scrolled by touch.
    - Sending the prepared body. Send the raw draft; the server uses the same `prepareChatBody`, and `draftAfterSend`
      compares raw drafts.
- consult-ux-architect:
  - Adopted:
    - Popup anchored to the row, not the caret. About 4 rows visible, 44 px rows, no secondary line.
    - A polite live region for count, empty and limit text; no `role="alert"`.
    - Esc `stopPropagation`. Recompute on select and keyup. `@` only after start or whitespace. Trailing space.
    - `enterKeyHint` switch. Block the 6th distinct pick with an inline hint. Copy keys.
  - Rejected:
    - Enter doing nothing on an empty list (it would trap Enter, see Assumptions).
    - A visible error row (failure closes silently; a mention is optional).
    - The `mentionLoading` 300 ms timer. The loading hint shows only when pending with nothing previous to show.
- Clipping risk (both consults): checked. The composer renders after the message region inside a
  `flex min-h-0 flex-1 flex-col` column (`RoomChat.tsx:250-262`). The only clipping ancestor is the Card's
  `lg:overflow-hidden` (`CheckinSidePanel.tsx:33`), and the message region (`min-h-48`, 192 px) is taller than the
  popup (`max-h-44`, 176 px), so the popup stays inside the Card. The implementer confirms this in the 390 px and
  desktop local runs; a portal is not planned.

## Assumptions
- **Enter with an empty list**: the list counts as closed when there are zero options for the current query. Enter
  sends; only a non-option "No matching members" hint shows. While the current query's fetch is pending, Enter is
  swallowed (no send, no pick). Tab while pending or empty follows browser default.
- **6th distinct member**: the pick is refused client-side with `mentionLimit` ("You can mention up to 5 members per
  message."). Re-picking an already mentioned member is allowed. Picks whose text was edited away do not count. The
  server `too_many_mentions` path stays covered by the copy test (AC5).
- **Duplicate display names**: identical rows with no disambiguator. AC4 forbids seat and email, and the ticket says
  name-only. The id resolves the mention. Two same-name picks keep pick order through `at`.
- **Bare `@`**: shows the first 8 active members alphabetically (empty `q`), cached per mount.
- **Self-mention**: the caller is listed with no "(you)" label (D106 allows it; SIM-102.1 never notifies the author).
- **Esc**: dismisses the list until the query text changes (the next typed character reopens it).
- **Query**: no whitespace (the token ends at a space), at most 50 code points. Multi-word names are found by
  contains-match on any word ("@Anh", "@Nguyen").
- **Fetch failure / 503**: the list closes silently, and Send and `errorCode` are unaffected.
- **A name edited by its member, or a member deactivated between pick and send**: the server answers
  `invalid_mention`, and the draft and picks are kept. The user edits the name away or picks again (consult-frontend
  OQ5 default: advise only).
- **Row avatars**: photos show only when already cached for chat authors or the occupant; otherwise the pixel head.
  This avoids up to 8 photo requests per keystroke. A later ticket can widen it.
- **Key-handling tests**: the Vitest env is `node` and `ChatComposer.test.tsx` uses static markup only, so key
  handling is tested through the pure `mentionKeyAction` / `pickerReducer`. `ChatComposer.test.tsx` covers the
  markup (a deviation from the ticket's "ChatComposer.test.tsx key handling" wording; same behaviour covered).
- **A manually typed `@Name`** that equals a picked name may be claimed instead of the picked occurrence. It is the
  same name, so this is acceptable.
- **Hotspots**: no other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` (`work/backlog.md`). Later SIM-102.2 (push hint
  in the chat panel) and SIM-103 may touch `useChatPanel.ts` / `CheckinPage.tsx`, so expect a rebase if they run
  first.

## Blocking questions
None.

## Split proposal
None. Estimate: about 600 non-test lines and about 500 test lines, above the ~400 guide. This ticket is already the
approved second slice of SIM-101, and its parts only deliver value together. If the implementer's diff clearly
exceeds one cycle, the fallback cut is:
- (a) the endpoint, validator, `mentions.ts` helpers and the `chat-api` / `useChatComposer` / `useChatPanel` plumbing
  (no visible change);
- (b) `mention-picker.ts`, `useMentionSuggest`, `MentionList`, the `ChatComposer` and `CheckinPage` wiring and copy.

Record the cut in impl-log if used.
