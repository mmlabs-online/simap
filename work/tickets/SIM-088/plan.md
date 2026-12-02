Status: READY

# Plan — SIM-088: Group room chat messages by author and show member photos as chat avatars

## Scope summary
Planned against `main` @ 08354a5a.

Spec `docs/spec-v1.md` §6 PRE-08, *Check-in view: side panel* (lines 950-955), the text this ticket amends:
> "Each message shows the sender's pixel avatar head (POR-06), display name and time (UTC+7). Own messages are
> right-aligned. A deactivated member keeps their name on old messages. Status is never shown by colour alone."
> "An "Unsend" action ("Unsend this message?" confirm) appears on hover, keyboard focus or tap of a message the viewer
> may delete: their own, or any message for an Admin (D94; rights as above)."

Ticket scope reference: D92 (3), D94 (2) (Unsend on hover/focus/tap, rights unchanged), D71 (profile photo vs pixel
character, `GET /api/members/[id]/photo` user tier), D44/LAY-06 + POR-05 (the room map never draws a photo).

Ming's instruction (ticket notes, 2026-12-02, with screenshot) is the decision: the recall button becomes a recall
icon; consecutive messages from one person with no other user in between are grouped, with no avatar on later
messages until another user interrupts; the time goes under the chat avatar and is the first message's time; the
chat avatar is the user's photo, and the current character image is used only when the user has not uploaded one.
The screenshot (described by the orchestrator) shows: the unsend control is a small recall/undo icon button beside the
bubble; grouped messages with the avatar and time under the avatar only on the first message; own messages
right-aligned with the avatar on the right.

**Decision number: D98, not D97.** The orchestrator said the next free number is D97, but main (08354a5a) already has
`| D97 |` in `work/decisions.md` line 104 and the spec change-log line "2026-12-02 | D97: sidebar fixes…"
(`docs/spec-v1.md` line 1230). This ticket records **D98**.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Unsend of a deletable message is an icon-only button (unsend/recall icon). It is still shown only on hover, keyboard focus or tap (D94), its accessible name is "Unsend message from <name> at <time>", and the inline "Unsend this message?" confirm, busy and error states are unchanged | `RoomChat.test.tsx` › "Unsend is an icon-only button with the per-message label inside the reveal wrapper" (no `>Unsend</button>`, `aria-label="Unsend message from Nguyễn An at 12:30"`, `undo` glyph, `opacity-0`/`group-hover/msg`/`group-focus-within/msg`/`group-data-[revealed]/msg` wrapper). The existing confirm, deleting and failed tests still pass. `icons.test.ts` passes with `undo` added. Local run: hover, Tab and tap on a 390 px viewport |
| 2 | Consecutive same-author messages, with no other author in between and in the same day group, form one group. Only the first shows the avatar and name; later bubbles stay aligned with the first. Another author or a day separator starts a new group. A deleted message stays in its author's group | `runs.test.ts` (all cases). `RoomChat.test.tsx` › "a same-author run shows one avatar and one name", "another author starts a new group", "a day separator starts a new group", "a deleted message stays in its author's group", "continuation rows keep an empty gutter of the same width" |
| 3 | The time sits below the avatar, once per group, and is the UTC+7 time of the group's first message. The name line has no per-message time. Own groups stay right-aligned | `RoomChat.test.tsx` › "one time per group, under the avatar, equal to the first message's time" (counts `<time` = number of groups; 2 messages at 12:30 and 12:34 render only `>12:30</time>`; `<time>` is in the gutter, not inside the name `<p>`); the "own rows are right-aligned and say You" test is kept |
| 4 | The chat avatar is the author's uploaded photo (`GET /api/members/[id]/photo`). With no photo, or when it fails to load, the pixel head shows. Photos are cached per member and version (via `useMemberPhotos`) and are not refetched on every poll | `ChatAvatar.test.tsx` (an img when the URL is set; PixelHead when null; `showsPhoto` returns false after that URL failed and true for a new URL). `author-photos.test.ts` (dedupe, version, a stable key). `RoomChat.test.tsx` › "photoUrl resolver drives the avatar". Code review: `CheckinPage` makes one merged `useMemberPhotos` call whose `items` is memoized on the string key. Local run: DevTools Network shows one `/api/members/<id>/photo` per author+version across several polls |
| 5 | Chat list/post/delete responses carry `author.hasPhoto` and `author.photoVersion`, read from existing `members` columns through the org-scoped join (R6); no migration. A deactivated author keeps name and avatar on old messages | `chat.db.test.ts` › post (`hasPhoto: false, photoVersion: 0`); "a deactivated author keeps name, pixel look and photo state" (extended: photo set, `hasPhoto: true, photoVersion: 3`); delete (`author` contains `hasPhoto`/`photoVersion`). CI `pnpm test:db`. `git diff --stat db/` is empty |
| 6 | The room map stays photo-free: `src/ui/no-photo-on-map.test.ts` passes unchanged | `pnpm test`. `git diff` shows no change to that file, `src/ui/roomlayout/**` or `src/lib/sprites/**` |
| 7 | Spec PRE-08 and `work/decisions.md` record the change | `docs/spec-v1.md` PRE-08 lines 950-955 amended plus a new top row in §12 Change log citing D98 and SIM-088. `work/decisions.md` has a new `| D98 | 2026-12-02 |` row |

All checks green: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`
(`pnpm test:db` in CI).

## Ming verification after merge
- Visual match with the screenshot on the hosted app: the recall icon glyph (Material Symbols `undo`, loaded from
  the Google Fonts subset), the grouping density, and own groups with the avatar on the right. This is a taste check
  only; the behaviour is covered above.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/chat/types.ts` | `author` becomes `{ memberId; displayName; pixelLook } & MemberPhotoDto` (import from `@/lib/members/photo`) | AC5 | No |
| `src/server/chat/sql.ts` | Append `(a.photo_drive_file_id is not null) as has_photo, a.photo_version` to `MESSAGE_COLUMNS` (line 7-8). `MESSAGE_FROM` is unchanged (already joins `a.org_id = m.org_id`) | AC5, R6 | No (`.ts`, not `**/*.sql`) |
| `src/server/chat/chat.ts` | `MessageRow` (lines 49-57) gets `has_photo: boolean; photo_version: number`; `toDto` (59-69) maps `hasPhoto`, `photoVersion` | AC5 | No |
| `src/lib/chat/runs.ts` (new) | Pure `markRuns(messages)` → `{ message, first }[]` | AC2 | No |
| `src/lib/chat/runs.test.ts` (new) | Unit tests for `markRuns` | AC2, R5 | No |
| `src/lib/chat/author-photos.ts` (new) | Pure `chatPhotoRefs(messages, extra)` → `{ refs, key, byId }`: deduped `{id, hasPhoto, photoVersion}` | AC4 | No |
| `src/lib/chat/author-photos.test.ts` (new) | Unit tests | AC4, R5 | No |
| `src/lib/icons.ts` | Add `"undo"` between `"sync"` and `"upload"` | AC1 | No |
| `src/ui/checkin/ChatAvatar.tsx` (new) | `"use client"`: a 32 px photo circle, falling back to `PixelHead`. Exports a pure `showsPhoto(url, failedUrl)` | AC4 | No |
| `src/ui/checkin/ChatAvatar.test.tsx` (new) | SSR + pure-helper tests | AC4, R5 | No |
| `src/ui/checkin/MessageActions.tsx` | Idle branch: `IconButton icon="undo" label={deleteLabel}` instead of the text `Button` (lines 29-41). Confirm, busy and failed branches unchanged | AC1 | No |
| `src/ui/checkin/RoomChat.tsx` | Runs, a fixed gutter (avatar + time / spacer), name-only line, Unsend beside the bubble, optional `photoUrl` prop | AC1-4 | No |
| `src/ui/checkin/RoomChat.test.tsx` | Fixtures gain `hasPhoto`/`photoVersion`; rewrite the Unsend-text and per-message-time assertions; add grouping, time and photo tests | AC1-4 | No |
| `src/ui/checkin/CheckinPage.tsx` | Merge chat authors into the one `useMemberPhotos` call (lines 210-215); pass `photoUrl` to `<RoomChat>` (line 285) | AC4 | No |
| `src/lib/chat/bubbles.test.ts`, `days.test.ts`, `delete.test.ts`, `merge.test.ts` | Fixture authors gain `hasPhoto: false, photoVersion: 0` (line 14 / 7 / 7 / 7) | Typecheck after widening the DTO | No |
| `src/app/api/rooms/[id]/chat/route.test.ts` (line 51), `src/app/api/rooms/[id]/chat/[messageId]/route.test.ts` (line 40) | Same fixture fields | Typecheck | No |
| `src/server/chat/chat.db.test.ts` | Lines 81, 301-305, 398: add photo fields. Extend the deactivated-author test with a photo set | AC5 | No |
| `docs/spec-v1.md` | PRE-08 lines 950-951 and 954-955 amended; new top row in §12 Change log (above line 1230) | AC7 | No |
| `work/decisions.md` | New row `D98` after line 104 | AC7 | No |

`useChatPanel.ts` is **not** changed. Its view already exposes `messages`, and `merge.ts` and `bubbles.ts` read only
`id`, `body`, `deleted` and `author.memberId`, so the widened DTO is additive (checked:
`src/ui/checkin/chat-api.test.ts:94` builds a partial `stored` object and needs no change unless typecheck says so).
`src/ui/Avatar.tsx` is **not** changed: its fallback is initials.

## Data model / migration
None. The existing columns `members.photo_drive_file_id text null` and `members.photo_version integer not null
default 0` come from `db/migrations/20261126130000_members_photo.sql`, lines 6-7.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/rooms/[id]/chat` | unchanged | each `messages[].author` gains `hasPhoto: boolean, photoVersion: number` | unchanged | unchanged |
| POST | `/api/rooms/[id]/chat` | unchanged | `message.author` gains the same two fields | unchanged | unchanged |
| DELETE | `/api/rooms/[id]/chat/[messageId]` | unchanged | `message.author` gains the same two fields | unchanged | unchanged |

The change is additive, so the previous image's clients ignore the new fields. The photo bytes come from the existing
`GET /api/members/[id]/photo` (user tier, `src/app/api/members/[id]/photo/route.ts:18-41`). It serves a deactivated
member's photo too: `selectRow` in `src/server/members/photo.ts:50-57` does not filter on status.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/chat/runs.test.ts` › empty list gives `[]` | AC2 |
| › one author's three messages: first only on the first | AC2 |
| › A, A, B, A gives first = true, false, true, true | AC2 (interruption) |
| › a deleted message inside a run keeps `first: false` and does not break the run | AC2 |
| › runs are computed per day group: the same author across `groupByDay` groups starts again (call per group; test with two `groupByDay` groups) | AC2 (day boundary) |
| `src/lib/chat/author-photos.test.ts` › unique by member id; for a member seen with two versions the higher `photoVersion` wins | AC4 |
| › `extra` refs (the seat occupant) are merged and deduped with the same rule | AC4 |
| › `key` is identical for the same authors in another order or with repeated messages, and changes when `hasPhoto`/`photoVersion` changes | AC4 (no refetch on poll) |
| `src/ui/checkin/ChatAvatar.test.tsx` › URL set: `<img src alt="" width="32" height="32">` with `rounded-full object-cover`, aria-hidden, no canvas span | AC4 |
| › URL null: the PixelHead span (`bg-tile`, aria-hidden), no `<img` | AC4 |
| › `showsPhoto`: (null, null) false; ("blob:a", null) true; ("blob:a", "blob:a") false; ("blob:b", "blob:a") true | AC4 (onError fallback; the project tests SSR only, `environment: "node"`) |
| `src/ui/checkin/RoomChat.test.tsx` › a same-author run shows one avatar and one name (two `m2` messages: one `<bdi`, one PixelHead span) | AC2 |
| › another author starts a new group; a day separator starts a new group | AC2 |
| › a deleted message stays in its author's group (A, A-deleted, A: one `<bdi`) | AC2 |
| › continuation rows keep an empty `aria-hidden` gutter spacer with the same width class as the avatar gutter | AC2 (alignment) |
| › one time per group under the avatar, equal to the first message's time (12:30 and 12:34: only `>12:30</time>`, and the `<time>` comes before the bubble's `<p>`, outside the name `<p>`) | AC3 |
| › continuation rows carry an `sr-only` name and their own time | a11y (UX consult 5) |
| › own rows are right-aligned and say You (existing, kept) | AC3 |
| › Unsend is an icon-only button with the per-message label inside the reveal wrapper (rewrite of the existing "Unsend only where canDelete…" test; count `aria-label="Unsend message from` occurrences, not `>Unsend</button>`). For a continuation message the label uses **that message's own time** (12:34), not the group time | AC1 |
| › existing tests "no Unsend without actions", "own row and Admin-style canDelete…", "a deleted row shows Message unsent and no Unsend", "after cancel the idle button has autofocus…" switch from `>Unsend</button>` to the aria-label count / `<button[^>]*autofocus` | AC1 |
| › photoUrl resolver drives the avatar (resolver returning "blob:x" for m2 gives `<img src="blob:x"`; no resolver gives PixelHead) | AC4 |
| `src/server/chat/chat.db.test.ts` › post: `author` matches `{ …, hasPhoto: false, photoVersion: 0 }` | AC5 |
| › "a deactivated author keeps name, pixel look and photo state": also `set photo_drive_file_id = 'abcdefghij12', photo_version = 3` (passes `members_photo_check`); expect `hasPhoto: true, photoVersion: 3` | AC5 |
| › delete: `author: { memberId: w.y, hasPhoto: false, photoVersion: 0 }` | AC5 |

## Approach
1. **DTO and server (AC5).** Widen `ChatMessageDto.author` with `MemberPhotoDto`. Add the two columns to
   `MESSAGE_COLUMNS`, the same expression as `src/server/members/manage.ts:126` and `src/server/seats/seats.ts:136`.
   Map them in `toDto`. All three read sites (`chat.ts` lines 168, 223, 321/350) use `MESSAGE_COLUMNS`/`MESSAGE_FROM`,
   so list, post and delete all carry the fields. R6 holds: the join already repeats `a.org_id = m.org_id` and every
   query filters `m.org_id = $1`. Fix the typed fixtures listed above.
2. **Pure helpers.**
   - `markRuns(messages: readonly ChatMessageDto[]): { message: ChatMessageDto; first: boolean }[]` sets
     `first = i === 0 || prev.author.memberId !== cur.author.memberId`. Call it per `DayGroup.messages`, so the day
     separator resets the run. Deleted messages are not special.
   - `chatPhotoRefs(messages, extra = [])` returns `{ refs: ({id} & MemberPhotoDto)[]; key: string; byId: Map<string, {id} & MemberPhotoDto> }`.
     It is deduped by id (higher `photoVersion` wins), and `key` is the sorted `id:hasPhoto:version` join. lib must not
     import ui (R1), so it uses the structural type from `@/lib/members/photo`, not `PhotoRef`.
3. **Icon (AC1).** Add `"undo"` to `ICON_NAMES` in sorted order. In `MessageActions`, replace the idle `Button` with
   `IconButton` (`src/ui/Button.tsx:77`): `icon="undo"`, `label={chatCopy.deleteLabel(name, time)}` (it sets
   `aria-label` and `title`, the desktop tooltip), plus `autoFocus` and `onClick` as now. Keep the `REVEAL` `<span>`.
   `IconButton` is 44 px (`size-control`), the touch target the UX consult recommends at 390 px. `chatCopy.delete`
   stays for the confirm button. No copy change.
4. **ChatAvatar (AC4).** Props `{ photoUrl: string | null; atlas; look }`. Use the `Avatar.tsx` pattern:
   `const [failed, setFailed] = useState<string|null>(null)`, then `showsPhoto(photoUrl, failed)`. When true, render
   a `<span aria-hidden className="flex size-8 shrink-0 overflow-hidden rounded-full bg-tile">` holding
   `<img src alt="" width={32} height={32} draggable={false} className="size-full object-cover" onError={() => setFailed(photoUrl)}>`.
   Otherwise render `<PixelHead atlas look />`. The failure is keyed on the URL, so a new version retries. Do not
   import `Avatar` (its fallback is initials). A cache load failure already yields `null` (`photoLoader`), which
   also falls back.
5. **RoomChat layout (AC1-3).** Keep **one `<li>` per message** (per-message `group/msg` hover/reveal scope and
   `data-revealed`). In the day loop, map `markRuns(g.messages)` to `MessageRow` with `first`. `MessageRow`:
   - `<li className="group/msg flex items-start gap-2 {own ? 'flex-row-reverse' : ''} {first ? 'mt-3' : 'mt-1'}">`.
     Drop `gap-3` from the `<ol>` and give the day separator `<li>` `mt-3` (the first child has no top margin, e.g.
     `first:mt-0`), so in-group spacing is tight and between groups it stays as today.
   - Gutter: a fixed `w-11 shrink-0` column. When `first`: `flex flex-col items-center gap-0.5` holding the `ChatAvatar`
     and `<time dateTime={createdAt} className="whitespace-nowrap text-center text-caption text-text-secondary">{checkinTime(createdAt)}</time>`.
     When not `first`: an empty `<span aria-hidden className="w-11 shrink-0" />` (same width), so bubbles align.
   - Content column `flex min-w-0 max-w-[85%] flex-col gap-1 {own ? 'items-end' : 'items-start'}`. When `first`, a
     name line `<p>` with only `<bdi className="truncate font-semibold text-text-primary">{name}</bdi>` (no time, no
     actions). When not `first`, `<span className="sr-only">{name}, {checkinTime(createdAt)}</span>` (plain text, not
     `<time>`, so `<time>` counts stay one per group).
   - Bubble row `flex flex-wrap items-center gap-1 {own ? 'flex-row-reverse' : ''}`: the existing bubble `div`
     (unchanged classes, `onClick` reveal, `BODY_CLASS`), then `MessageActions` when deletable. The icon sits beside
     the bubble on the side away from the gutter. Its reserved width (opacity, not display) stops the bubble jumping on
     hover. Give the confirm-branch group span of `MessageActions` `basis-full` (with `justify-end` when own, via a
     prop or the parent), so the confirm and the error alert wrap below the bubble. The existing failed alert is
     already `w-full`.
   - `MessageActions` still gets `time={checkinTime(message.createdAt)}`, the **message's own** time. Add a one-line
     comment that the visible group time is the first message's while the label time is per message.
   - New optional prop `photoUrl?: (author: ChatMessageDto["author"]) => string | null`. When absent, use the pixel
     head everywhere.
6. **CheckinPage wiring (AC4).** Before line 210, compute
   `const chatPhotos = chatPhotoRefs(chatPanel.view.messages, occupant ? [occupant] : [])`. Replace `occupantItems`
   with a `useMemo(() => chatPhotos.refs, [chatPhotos.key])`, keyed by value so 3-5 s polls and SSE refetches do not
   change identity and `cache.sync` does not reload. Keep **one** `useMemberPhotos(membersApi, photoItems)`:
   `image-url-cache.ts:57-60` `sync` drops ids not in the list, so a second call or a separate list would evict the
   occupant. Pass `photoUrl={(a) => { const r = chatPhotos.byId.get(a.memberId); return r ? photoUrl(r) : null; }}`
   to `<RoomChat>`. `occupantPhoto={occupant ? photoUrl(occupant) : null}` (line 341) stays as is. Keep the existing
   `eslint-disable` comment style for the value-keyed memo.
7. **Spec and decision (AC7).** Edit PRE-08 line 950-951 to read along these lines: "Messages are grouped by author: consecutive messages
   from one member, with no other member's message between them and within one day, form a group. The group's first
   message shows the sender's avatar, display name, and under the avatar the UTC+7 time of the group's first
   message. The avatar is the member's profile photo (D71), or their pixel avatar head (POR-06) when they have no photo
   or it fails to load. The room map stays photo-free (POR-05). Own messages are right-aligned with the avatar on the
   right. A deactivated member keeps their name and avatar on old messages. Status is never shown by colour alone
   (D98)." Edit lines 954-955 to read along these lines: "An icon-only Unsend action (a recall icon beside the message, labelled
   'Unsend message from <name> at <time>'; 'Unsend this message?' confirm) appears on hover…". Add a change-log row
   `| 2026-12-02 | D98: room chat grouping and photo avatars (SIM-088). PRE-08 amended: … |` above the D97 row. Add
   `| D98 | 2026-12-02 | … | Ming, SIM-088 chat-panel screenshot |` to `work/decisions.md`.
8. Run all checks. `src/ui/no-photo-on-map.test.ts` scans only `src/ui/roomlayout` and `src/lib/sprites`. The new
   `ChatAvatar.tsx` is in `src/ui/checkin` and is not scanned. Nothing under those two folders changes.

Rules: R1 (new lib files import only lib; ChatAvatar is ui → ui/lib; `pnpm check:layers`), R2 (no schema change),
R6 (join and filter already org-scoped; new columns come from the same scoped row), R7 (no route handler change),
R3 (no config), R4 (file list above), R5 (tests listed). The UI copy rule (D36) holds: no new copy strings.

## Specialist input used
- UX 1 (fixed gutter, empty spacer for continuations, tight in-group spacing, one `<li>` per message): adopted.
- UX 2 (Unsend beside the bubble on the side away from the gutter, reserved width, confirm wraps below): adopted. It
  matches Ming's screenshot.
- UX 3 / FE 4 (undo glyph, aria-label kept, 44 px target, title tooltip): adopted via the existing `IconButton`. The
  title comes free and answers the UX tooltip question.
- UX 5 (sr-only author + time on continuation rows; label time per message, not group time): adopted, and called out
  in tests.
- UX 6 / FE 5 (32 px circle, `alt=""`, aria-hidden, width/height, onError → PixelHead, reset on URL change; don't
  reuse Avatar): adopted. `loading="lazy"` is not adopted (blob URLs, already loaded).
- UX 8 / FE 2 (helper runs per day group): adopted, but it returns a flat `{message, first}` list (per-`<li>`), not
  nested runs, because FE's nested-run `<li>` was rejected for the hover-scope reason both consults raise.
- FE 1 (widen `author` with `MemberPhotoDto`; fixture list): adopted. `chat-api.test.ts` needs no change (it builds
  a partial object).
- FE 6 (single merged `useMemberPhotos`, value-keyed memo): adopted, with the dedupe/key moved into a tested pure
  helper. A `byId` lookup means older messages with a stale version still resolve to the cached newest photo.
- FE (screen-tokens allowlist): not needed. The allowlist is opt-in, and RoomChat is not in it today.
- FE (onError needs jsdom): resolved with the pure `showsPhoto` helper. No new test dependency.

## Assumptions
- The next free decision number is **D98** (D97 is already the sidebar-fixes decision on main). The orchestrator
  should use D98 in reports.
- Own groups show the avatar and time gutter on the right (screenshot; current code shows the own avatar).
- Continuation messages have no visible per-message time. Their time is in the sr-only text and in the Unsend label.
  A hover title on the bubble is not added (not asked); it can be a follow-up if Ming wants it.
- An occupant and a chat author with different `photoVersion`s (rare, stale seat detail) collapse to the higher
  version. The seat panel may briefly show initials until its detail reloads. This is acceptable and needs no extra
  handling.
- Hotspots: no other ticket is `IN_PROGRESS`/`REVIEW`/`DONE` on the board (only SIM-088 is open). `CheckinPage.tsx`
  and `docs/spec-v1.md` changed in recent merges, so rebase on `main` @ 08354a5a or later.
- No High path is touched (`src/server/chat/sql.ts` is `.ts`, not `**/*.sql`). Gate `none` holds. The security
  review trigger fires on `src/server/` changes; that is expected.
- Size: about 350-450 changed lines including tests and fixtures. That is one cycle.

## Blocking questions
None.

## Split proposal
None.
