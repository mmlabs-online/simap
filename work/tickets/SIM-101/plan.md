Status: READY

# Plan — SIM-101: Mention members in room chat with @name

> **This plan covers slice 1 (SIM-101.1) only**: storage, POST validation, DTO, unsend, rendering (AC2, AC3, AC4).
> The composer autocomplete (AC1) is slice 2 (SIM-101.2), see `## Split proposal`. Slice 1 holds the migration, so
> the plan-approval gate applies to it; slice 2 touches no High path.

## Scope summary
- `docs/spec-v1.md` PRE-08 *Mentions and push* (lines 927-930): "Typing @ in the composer suggests the org's active
  members; a member of any tier may mention any active member. Mentions are stored as member ids with the message (at
  most 5 distinct per message; unknown or deactivated ids are refused with 422) and render as a highlighted @display
  name, the one rendered token in the plain-text body. A mention of the viewer is highlighted for them. An unsent
  message drops its mentions."
- PRE-08 *Message body* (lines 918-921): "Plain text, 1–500 characters counted in code points after NFC normalisation
  and trimming … No markdown, no link rendering".
- PRE-08 *Channel and access* (lines 909-911): a deleted message "keeps its row and position but its body is cleared;
  everyone sees 'Message unsent' with no content (D94)".
- PRE-08 *History and retention* (line 938-940): 7-day window; "each successful POST also deletes that room's expired
  rows"; spec §4 line 147: chat message "Deleted with its room".
- `work/decisions.md` D106: "any member may @mention any active member of the org, at most 5 distinct mentions per
  message, stored as member ids (SIM-101)".
- Ticket technical notes: "Mentioning yourself is allowed but never notifies (SIM-102.1 excludes the author)";
  "Mentions feed the push in SIM-102.1". Out of scope: "@room / @everyone, mentions in other places, notifications
  (SIM-102)".
- "Active member" = `members.status = 'active'` (the same test as `src/server/devices/devices.ts:518`,
  `handoffs.ts:499`, `presence/read.ts:33`).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | (AC1, typing @ suggests active members; keyboard + touch) | **Not in this slice** — SIM-101.2. |
| 2 | On post the server validates mentioned ids are active members of the org (R6) and stores them; unknown, deactivated or more than 5 distinct mentions are refused with 422. | `src/lib/validate/chat.test.ts` › "checkChatMentions …" cases (6 distinct → `too_many_mentions`; bad ranges → `invalid_mention`); `route.test.ts` › "422 too_many_mentions / invalid_mention, service not called" and "passes the validated mentions to postMessage"; `chat.db.test.ts` › "stores mentions …", "unknown, deactivated or other-org mention -> 422 invalid_mention, nothing written" (no `chat_message` and no `chat_message_mention` row added). `pnpm test`, `pnpm test:db` (CI). |
| 3 | Messages render mentions as highlighted @names from current display names; a mention of the viewer is highlighted differently. | `chat.db.test.ts` › "a rename after posting shows the current name in mentions"; `src/lib/chat/mentions.test.ts` (segments); `RoomChat.test.tsx` › "renders mentions as highlighted @current names inside the plain-text body", "a mention of the viewer has the viewer style and a 'Mentions you' cue on the bubble", "no viewer marking for a super-admin (ownMemberId null)". Local run: post via `curl` (see Approach step 9) and look at the Chat tab in light and dark theme. |
| 4 | An unsent message (D94) drops its mentions. | `chat.db.test.ts` › "unsend deletes the mention rows in the same transaction; DTO and list show mentions []"; `merge.test.ts` › "a deletedIds hit clears mentions"; `RoomChat.test.tsx` › "a deleted message shows 'Message unsent' and no mention". |
| 5 | (R2/R6) Storage is org-scoped, cascades with the message (room delete, 7-day cleanup). | `pnpm schema:check` (new section 16b + catalogue checks 2), `chat.db.test.ts` › "7-day cleanup and room delete remove mention rows". |

## Ming verification after merge
None for this slice (nothing hosted-only; the UI has no way to create a mention until SIM-101.2). Touch behaviour on a
real phone is verified after SIM-101.2.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261202150000_chat_mentions.sql` | new: `chat_message_org_id_key`, table `chat_message_mention` | AC2 storage (R2, R6) | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | schema entry "Chat mentions (SIM-101 …)" after the Room chat entry (line 88-94) | README documents every migration | No |
| `scripts/schema-check.mjs` | section "16b chat mentions" after line 1466 | scripted schema check of the new constraints | No |
| `src/lib/chat/mentions.ts` | new: `ChatMention`, `MentionRange`, `MENTION_LIMITS`, `mentionSegments`, `mentionsMember` | pure render logic (AC3), shared limits | No |
| `src/lib/chat/mentions.test.ts` | new | unit tests | No |
| `src/lib/validate/chat.ts` | `parseChatPost` accepts optional `mentions`; new `checkChatMentions` | AC2 validation at the boundary | No |
| `src/lib/validate/chat.test.ts` | new cases | unit tests | No |
| `src/lib/chat/types.ts` | `ChatMessageDto.mentions?: ChatMention[]` | AC3 DTO | No |
| `src/lib/chat/merge.ts` (+ `merge.test.ts`) | deletedIds branch sets `mentions: []` | AC4 on poll | No |
| `src/lib/api/error.ts` | add `"invalid_mention"`, `"too_many_mentions"` to `API_ERROR_CODES` (after line 79) | new 422 codes | No |
| `src/ui/copy/api.ts` | messages for the two codes (after line 89) | `satisfies Record<ApiErrorCode,string>` | No |
| `src/server/chat/sql.ts` | `MESSAGE_COLUMNS` adds the `mentions` aggregate | AC3 current names, no N+1 | No |
| `src/server/chat/chat.ts` | `postMessage` validates + inserts mentions; `deleteMessage` deletes them; `toDto` maps; `Refusal.code` adds `invalid_mention` | AC2, AC4 | No |
| `src/server/chat/chat.db.test.ts` | new `describe("mentions")` | DB tests | No |
| `src/app/api/rooms/[id]/chat/route.ts` | POST: mentions parse/check, pass to `postMessage`; `readJson` cap 4096 → 8192 | AC2 | No |
| `src/app/api/rooms/[id]/chat/route.test.ts` | new/updated POST cases | route tests | No |
| `src/ui/checkin/RoomChat.tsx` | body rendered from segments; viewer mark | AC3, AC4 | No |
| `src/ui/checkin/RoomChat.test.tsx` | new cases | component tests | No |
| `src/ui/copy/chat.ts` | `mentionsYou: "Mentions you"` | D36 | No |

No other file. `src/server/http/org-scope.ts` and `respond.ts` (High) are only imported, not changed.

## Data model / migration
`db/migrations/20261202150000_chat_mentions.sql` (forward-only, expand-only; no `begin`/`commit`):

```sql
-- SIM-101 (PRE-08, D106): chat mentions. Expand-only; the previous image ignores the table.
alter table chat_message add constraint chat_message_org_id_key unique (org_id, id);   -- FK target (R6)

create table chat_message_mention (
  org_id uuid not null,
  message_id bigint not null,
  member_id uuid not null,
  start_cp integer not null,          -- code-point range [start_cp, end_cp) in the stored body
  end_cp integer not null,
  constraint chat_message_mention_pkey primary key (org_id, message_id, start_cp),
  constraint chat_message_mention_message_fkey foreign key (org_id, message_id)
    references chat_message (org_id, id) on delete cascade,
  constraint chat_message_mention_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint chat_message_mention_range_check check (start_cp >= 0 and end_cp >= start_cp + 2 and end_cp <= 500)
);
```
- Cascade from `chat_message` covers: room delete (`src/server/rooms/disable.ts:164` deletes `chat_message`, and the
  room FK cascades), the bounded 7-day cleanup in `postMessage` (`chat.ts:141-149`). No code change there.
- Member FK without cascade (members are never deleted, README line 83/91).
- No extra index: the PK serves the per-message lookup (DTO aggregate, SIM-102.1). A `(org_id, member_id)` index is
  left to a later ticket if it needs per-member reads.
- `unique (org_id, id)` on `chat_message` is new; the table is small (7-day retention), so the brief lock is fine.
- Rollback: previous image ignores the table and the constraint. While it runs, its unsend does not delete mention
  rows; harmless, because the new `toDto` returns `[]` for any deleted message, and the 7-day cleanup cascades them.
- README entry (after line 94): table, constraint names, cascade rules, range unit (code points of the stored body),
  rollback note above.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/rooms/[id]/chat` | `{ body: string, mentions?: { memberId: uuid, start: int, end: int }[] }` (max 20 entries; `mentions` optional, absent = `[]`, so the current client keeps working) | 201 `{ message: ChatMessageDto }` with `mentions` | 400 `invalid_request` (shape: unknown key, non-array, entry keys ≠ `memberId,start,end`, non-canonical uuid, non-integer / negative offset, > 20 entries); 422 `invalid_message` (body, unchanged); 422 `too_many_mentions` (> 5 distinct ids); 422 `invalid_mention` (range semantic error, or any id not an active member of the token's org, including unknown and other-org ids: one code, no leak); existing 404/422/429 unchanged | any member (unchanged; super-admin 422 `not_allowed`) |
| GET | `/api/rooms/[id]/chat` | unchanged | each message gains `mentions: { memberId, displayName, start, end }[]` sorted by `start`; `[]` for deleted messages | unchanged | unchanged |
| DELETE | `/api/rooms/[id]/chat/[messageId]` | unchanged | returned DTO has `mentions: []` | unchanged | unchanged |

Range contract (shared with SIM-101.2): `start`/`end` index **code points of the body after server normalisation**
(`prepareChatBody`: CRLF→LF, NFC, trim). The client should send the already prepared body (normalisation is then the
identity). Semantic rules (`checkChatMentions`, 422 `invalid_mention` unless noted):
1. distinct `memberId` count > 5 → `too_many_mentions` (checked first);
2. `0 <= start`, `end <= codePointLength(body)`, `end - start >= 2`;
3. after sorting by `start`, ranges do not overlap (`prev.end <= next.start`);
4. the code point at `start` is `@`.
The same member may appear in several ranges (counts once toward 5). Mentioning yourself is allowed.
The text inside the range is **not** compared with the member's name (the body keeps what the author typed; render
uses the current name).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/chat.test.ts` › "parseChatPost: { body } alone gives mentions []" | back-compat |
| … › "parseChatPost: accepts { body, mentions } with valid entries" | shape |
| … › "parseChatPost: refuses unknown keys, non-array mentions, extra/missing entry keys, non-canonical uuid, float/negative/string offsets, 21 entries" | 400 shape |
| … › "checkChatMentions: 6 distinct ids -> too_many_mentions; 5 distinct with repeats -> ok" | AC2 cap |
| … › "checkChatMentions: out of bounds, end-start < 2, overlap, not starting at '@' -> invalid_mention" | AC2 |
| … › "checkChatMentions: ranges are code points of the normalised body (leading spaces trimmed, CRLF, emoji/ZWJ before the mention)" | offset drift |
| … › "checkChatMentions: NFD 'Nguyễn' raw body — ranges on the NFC body accepted; NFD-based ranges refused" | Vietnamese diacritics (Domain focus) |
| … › "checkChatMentions: returns ranges sorted by start; self id allowed" | |
| `src/lib/chat/mentions.test.ts` › "mentionSegments: text/mention/text split by code points with emoji and newlines" | AC3 |
| … › "mentionSegments: mention replaced by '@' + current name even when the name length differs from the range" | rename |
| … › "mentionSegments: invalid or overlapping ranges from a bad payload fall back to plain text, never throw" | defensive |
| … › "mentionSegments: no mentions / undefined -> one text segment; blank current name -> unnamed copy supplied by caller" | empty fields |
| … › "mentionsMember: true only for a listed id; false for null viewer and for deleted messages" | AC3 |
| `src/lib/chat/merge.test.ts` › "a deletedIds hit clears body and mentions" | AC4 |
| `src/app/api/rooms/[id]/chat/route.test.ts` › "bad mentions shape -> 400 invalid_request, service not called" | |
| … › "6 distinct mentions -> 422 too_many_mentions; bad range -> 422 invalid_mention; service not called" | AC2, R7 |
| … › "passes the validated, sorted mentions to postMessage" (update the existing 201 test's expected call) | |
| … › "maps the service's 422 invalid_mention" (extend "maps refusals") | |
| `src/server/chat/chat.db.test.ts` › describe "mentions" › "stores mentions with org_id; DTO lists them sorted with current names; self-mention allowed" | AC2, AC3 |
| … › "unknown, deactivated or other-org mention -> 422 invalid_mention, no chat_message or mention row written" | AC2, R6, R7 |
| … › "a rename after posting shows the current name; a member deactivated after posting still shows" | AC3 |
| … › "unsend deletes the mention rows in the same transaction; DTO and list show mentions []" | AC4 |
| … › "7-day cleanup and deleteRoom(force) remove mention rows" | retention / cascade |
| `src/ui/checkin/RoomChat.test.tsx` › "renders mentions as highlighted @current names inside the plain-text body (no links, text nodes only)" | AC3 |
| … › "a mention of the viewer has the viewer style and a 'Mentions you' cue on the bubble; others' mentions do not" | AC3 |
| … › "no viewer marking for a super-admin (ownMemberId null)" | |
| … › "a deleted message shows 'Message unsent' and no mention" | AC4 |
| `scripts/schema-check.mjs` › "16b cross-org mention member refused (23503 chat_message_mention_member_fkey)", "16b bad range refused (23514 chat_message_mention_range_check)", "16b message delete cascades mentions" | R2/R6 |

## Approach
1. **Migration + README + schema-check** (R2, R6): as in `## Data model`. Run `pnpm migrate` on the local compose DB,
   then `pnpm schema:check` and `pnpm migrate:smoke`.
2. **Limits and render helper** `src/lib/chat/mentions.ts` (pure, R1 lib → lib):
   `MENTION_LIMITS = { maxDistinct: 5, maxRanges: 20 }`; `type MentionRange = { memberId; start; end }`;
   `type ChatMention = MentionRange & { displayName: string }`;
   `mentionSegments(body, mentions | undefined): ({kind:"text",text} | {kind:"mention",memberId,displayName})[]`
   operating on `[...body]` code points; skips (renders as text) any range that is out of bounds or overlaps the
   previous one. `mentionsMember(m: ChatMessageDto, memberId: string | null): boolean` (false if deleted or null).
3. **Validator** `src/lib/validate/chat.ts`: `parseChatPost` (line 10) now allows keys ⊆ {`body`,`mentions`} with
   `body` required; returns `{ ok: true, raw, mentions: MentionRange[] }`. Entry shape check uses `isCanonicalUuid`
   (`@/lib/validate/uuid`) and `Number.isSafeInteger(x) && x >= 0`. New
   `checkChatMentions(body: string /* normalised */, ranges): { ok: true; value: MentionRange[] /* sorted */ } |
   { ok: false; code: "too_many_mentions" | "invalid_mention" }` implementing rules 1-4 of the range contract.
4. **Error codes**: add both codes to `src/lib/api/error.ts` and copy to `src/ui/copy/api.ts`:
   `invalid_mention: "A mentioned member is not an active member of this organization."`,
   `too_many_mentions: "A message can mention at most 5 members."`.
5. **Route** `src/app/api/rooms/[id]/chat/route.ts` POST: `readJson(req, 8192)` (a 500-code-point body of 4-byte
   characters plus 20 entries must fit); after `normalizeChatBody` (line 37-38) call `checkChatMentions(body.value,
   p.mentions)` → `apiError(422, code)` before `getPool()`; then
   `postMessage(pool, ctx.scope, ctx.sub, ctx.access, id, body.value, new Date(), m.value)`.
   R7: all refusals are 400/422 domain codes before any write; auth codes stay in `withAuth`.
6. **Server** `src/server/chat/chat.ts`:
   - `postMessage` gets a trailing `mentions: readonly MentionRange[] = []` after `now` (keeps the 25 existing calls
     in db tests, `notify.db.test.ts`, `disable.db.test.ts` unchanged). After the `memberId === null` check (line 117)
     and before `lockRoom`: if `mentions.length > 0`, `select count(*)::int from members where org_id = $1 and
     id = any($2::uuid[]) and status = 'active'` with the distinct ids; if count ≠ distinct count →
     `throw new Abort(refusal(422, "invalid_mention"))` (rollback, nothing written; one code for unknown, other-org
     and deactivated). No row lock on the mentioned members (a deactivation racing the post is harmless and avoids a
     lock-order change).
   - After the message insert (line 132-139): one `insert into chat_message_mention (org_id, message_id, member_id,
     start_cp, end_cp) select $1::uuid, $2::bigint, x.member_id, x.s, x.e from unnest($3::uuid[], $4::int[],
     $5::int[]) as x(member_id, s, e)` via `orgQuery` (skip when empty).
   - `Refusal["code"]` adds `"invalid_mention"`; `MessageRow` adds `mentions: ChatMention[]`;
     `toDto` sets `mentions: r.deleted ? [] : r.mentions`.
   - `deleteMessage`: after the `update chat_message …` (line 316-323), `delete from chat_message_mention where
     org_id = $1 and message_id = $2::bigint` in the same transaction (AC4). Already-deleted path unchanged.
7. **SQL** `src/server/chat/sql.ts` `MESSAGE_COLUMNS` (line 8-12) adds:
   `coalesce((select json_agg(json_build_object('memberId', x.member_id, 'displayName', xm.display_name,
   'start', x.start_cp, 'end', x.end_cp) order by x.start_cp) from chat_message_mention x join members xm
   on xm.org_id = x.org_id and xm.id = x.member_id where x.org_id = m.org_id and x.message_id = m.id), '[]'::json)
   as mentions` — every join repeats `org_id` (R6); current `display_name` at read time (rename-safe).
8. **DTO + merge**: `types.ts` adds `mentions?: ChatMention[]` ("missing = none", like `hasSeat`, so existing test
   fixtures need no change). `merge.ts:21` → `{ ...m, body: null, deleted: true, mentions: [] }`.
9. **Render** `src/ui/checkin/RoomChat.tsx`:
   - pass `ownMemberId` to `MessageRow` (line 252-262); compute `forViewer = mentionsMember(message, ownMemberId)`.
   - line 124: keep the `<p className={BODY_CLASS}>` and render `mentionSegments(message.body ?? "", message.mentions)`
     as React text nodes and `<span>`s (no `dangerouslySetInnerHTML`, no links). Name = `displayName.trim()` or
     `presenceCopy.unnamed`, rendered as `@` + name inside `<bdi>`.
   - token styles (tokens only, `src/styles/tokens.css`): others' mention `rounded px-0.5 font-semibold text-info
     bg-info-tint`; viewer's mention `rounded px-0.5 font-semibold bg-info text-surface` (filled vs tinted: not colour
     alone; contrast passes in both themes per consult-ux §7 — implementer confirms the `text-surface` utility exists,
     else uses the nearest surface token).
   - bubble (line 115-118): when `forViewer` and not deleted, add `border-info` (replacing the border colour) and a
     leading `<span className="sr-only">{chatCopy.mentionsYou}</span>`. Add `data-mentions-viewer` for the test.
   - Copy `mentionsYou: "Mentions you"` in `src/ui/copy/chat.ts` (D36).
10. **Local check**: `pnpm dev`, then post with the dev token
    (`curl -X POST …/api/rooms/<id>/chat -H "authorization: Bearer $(cat <dev token>)" -d
    '{"body":"@An hi","mentions":[{"memberId":"<id>","start":0,"end":3}]}'`), view the Chat tab in both themes,
    rename the member, unsend. Record in impl-log.
11. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; locally
    `pnpm test:db` and `pnpm schema:check`.

Rules: R1 (helpers in `src/lib`, `RoomChat` imports lib/ui only), R2 (expand-only migration, README), R4 (no
composer/push code), R5 (tests above), R6 (org_id column, org-scoped FKs, `orgQuery` with `$1` org on every query),
R7 (422 domain codes, before any write, rolled back on refusal), R3 n/a.

## Specialist input used
- consult-frontend-developer §1 (ranges in code points of the normalised body; against embedding `@[uuid]`) —
  **adopted**; plus the explicit contract that ranges index the server-normalised body.
- consult-frontend-developer §2 / consult-ux-architect §3 (side table, cascade from message, unsend deletes rows in
  the same tx, count compare, one 422 code) — **adopted**. FK needs `unique (org_id, id)` on `chat_message`, added.
- consult-ux-architect §1 `mentions: string[]` (ids only, no ranges) — **rejected**: rendering would need text
  matching, which breaks on rename/duplicate names (ticket Scope).
- consult-ux-architect §2(a) "server validates the slice is `@` plus text" — **adopted** (rule 4); fallback to plain
  text for bad ranges on the client — **adopted** in `mentionSegments`.
- consult-frontend-developer §3 / consult-ux §4 (server-joined current `displayName`, aggregate in the same query,
  `[]` for deleted, merge carries the field) — **adopted**.
- Both §4/§7 (viewer style not by colour alone, sr-only cue, bubble mark, tokens only, no `dangerouslySetInnerHTML`)
  — **adopted**.
- consult-ux §10 (postMessage returns stored mentions for SIM-102.1) — **adopted** (DTO carries them).
- Autocomplete, combobox ARIA, key handling, IME, touch, mentionable endpoint (FE §5, UX §5/§6/§8) — **deferred to
  SIM-101.2** (split).
- Index on `(org_id, member_id)` — **not added** (no reader yet; SIM-102.1 may add it).

## Assumptions
Defaults for the consultants' open questions (spec silent; for Ming to confirm at plan approval):
1. **Body keeps the literal typed `@Name`** (UX OQ2): the 500-code-point limit counts it; map bubbles
   (`bubbles.ts`) and the SIM-102.1 push preview show the typed text; only the chat list renders the current name.
2. **Member deactivated after posting** (FE OQ1, UX OQ4): still rendered as a highlighted mention with their current
   name (the mention was valid when sent; author names of deactivated members already show, `chat.db.test.ts:302`).
3. **Viewer marking applies to every message, read or unread** (FE OQ2, UX OQ7); no "jump to mention", no unread change.
4. **Self-mention is marked for the viewer** (FE OQ3): it is a mention of the viewer; D106 allows it (no push, SIM-102.1).
5. **Super-admin** (UX OQ6): no member id → no viewer marking; composer stays read-only, no work.
6. **Codes**: 422 `too_many_mentions` (> 5 distinct) and 422 `invalid_mention` (everything else, one code so other
   orgs' ids are not distinguishable) (UX OQ5). Pure shape errors are 400 `invalid_request`, as today for the body.
7. Max 20 range entries per message (shape cap, 400) — the spec caps distinct ids only; 20 bounds payload and work.
8. `readJson` cap raised 4096 → 8192 bytes for the new field.
9. "Active" = `status = 'active'`; a member with `left_org_at` set but still `active` stays mentionable (same as device
   assignment).
10. No hotspot: no other ticket is IN_PROGRESS/REVIEW/DONE on the board. SIM-102.1 will read `chat_message_mention`.
11. Size: slice 1 is ~550-650 changed lines, about 60% tests; production code ~250 lines. Accepted as one cycle.

## Blocking questions
None.

## Split proposal
Whole ticket ≈ 1,200+ changed lines, above one cycle. Proposed slices:
- **SIM-101.1 (this plan)** — storage, POST validation, DTO, unsend, rendering (AC2, AC3, AC4). High path
  (migration) → plan approval.
- **SIM-101.2 (follow-up ticket, no High path)** — AC1 and the client side of sending:
  - `GET /api/chat/mentionable?q=` (any member; org-scoped active members, `id, displayName, pixelLook, hasPhoto,
    photoVersion`, name-only diacritic-insensitive match via `foldSql`/`foldText`, prefix first, cap 8; no email).
    The existing `GET /api/members` was considered and not reused: it matches email/employee code, has no pixel look
    and carries seat/device data.
  - pure helpers in `src/lib/chat/mentions.ts`: active `@query` at the caret (after start/whitespace, not during IME
    composition); `buildMentionPost(draft, picks)` that prepares the body and finds each picked `@Name` in it at send
    time (drops picks whose text was edited away), producing ranges under this plan's contract.
  - `ChatComposer`: WAI-ARIA combobox/listbox above the field, ArrowUp/Down, Enter/Tab pick, Esc close; while open
    Enter picks and never sends (runs before `composerKeyAction`); `onPointerDown` + `preventDefault`, ≥44 px rows,
    `ChatAvatar` (photos via the `chatPhotoRefs` extra refs in `CheckinPage.tsx:214`).
  - `useChatComposer`/`chat-api.post`/`useChatPanel.post` carry `mentions`; reset on room change; kept on failure;
    `invalid_mention` / `too_many_mentions` shown via `apiErrorMessage`.
  - Tests: query extraction, ranking, `buildMentionPost` drift (NFC/trim/emoji), `ChatComposer.test.tsx` key handling.
  Open for SIM-101.2 (default proposed): rank the room's checked-in members first? Default: no, alphabetical
  with prefix matches first.
